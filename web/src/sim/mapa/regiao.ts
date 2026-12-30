/**
 * REGIÃO ARBITRÁRIA DO MAPA (2026-12-03) — o mesmo conteúdo da janela, para
 * qualquer retângulo de células de mundo.
 *
 * A janela 80×80 só existe porque a simulação (`Mundo`, superfície, água) vive
 * num retângulo. A CENA em chunks precisa de outros recortes: o chunk com uma
 * célula de vizinhança (paredes do terreno na divisa, sub-bosque) e o chunk com
 * a margem dos campos da grama. Como cada chunk do mapa é puro em
 * `(cx, cz, semente)`, qualquer recorte sai dos chunks que ele toca, com o
 * MESMO nível, bioma e material que a janela teria nessas células — o que
 * deixa o conteúdo de um chunk igual, venha de que janela vier.
 */

import { TAMANHO_CHUNK, chaveChunk, materialDeBioma, rotuloDoIndice } from './campo';
import type { AosPoucos } from '../aos_poucos';
import { gerarChunk, gerarChunkAosPoucos, type ChunkMapa } from './chunk';
import type { MapaGerado } from './janela';

/** Memória de chunks gerados, por `cx,cz` (opcional; só evita refazer). */
export type MemoChunks = Map<string, ChunkMapa>;

function chunkDe(cx: number, cz: number, semente: number, memo: MemoChunks): ChunkMapa {
  const chave = chaveChunk(cx, cz);
  const salvo = memo.get(chave);
  if (salvo) return salvo;
  const novo = gerarChunk(cx, cz, semente);
  memo.set(chave, novo);
  return novo;
}

/** Células de vizinhança dos campos da grama (os campos alcançam ~3). */
export const MARGEM_GRAMA_CHUNK = 4;

/** B115: gera o chunk em pedaços e o põe na memória, se ainda não está. */
export function* adiantarChunk(cx: number, cz: number, semente: number, memo: MemoChunks): AosPoucos<void> {
  const chave = chaveChunk(cx, cz);
  if (!memo.get(chave)) memo.set(chave, yield* gerarChunkAosPoucos(cx, cz, semente));
}

/**
 * O recorte `[x0, x0+largura) × [z0, z0+altura)` de células de mundo no formato
 * de `MapaGerado` (o que vegetação, grama, flora e `Mundo` já leem). `inicio`
 * fica no centro e `objetos` vazio: não são usados nos recortes da cena.
 */
export function gerarRegiao(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
  memoDado?: MemoChunks
): MapaGerado {
  // Sem memória dada, uma local: cada chunk tocado é gerado UMA vez (sem ela
  // cada CÉLULA regerava o chunk inteiro).
  const memo: MemoChunks = memoDado ?? new Map();
  if (![x0, z0, largura, altura].every(Number.isInteger) || largura <= 0 || altura <= 0) {
    throw new Error(`região inválida ${x0},${z0} ${largura}×${altura}`);
  }
  const celulas: string[] = [];
  const alturas: number[][] = [];
  const biomas: string[][] = [];
  const n = largura * altura;
  const pesos = new Float32Array(n * 4);
  const area = TAMANHO_CHUNK * TAMANHO_CHUNK;
  for (let lz = 0; lz < altura; lz++) {
    const wz = z0 + lz;
    const cz = Math.floor(wz / TAMANHO_CHUNK);
    const iz = wz - cz * TAMANHO_CHUNK;
    const linha: string[] = new Array(largura);
    const linhaAlt: number[] = new Array(largura);
    const linhaBio: string[] = new Array(largura);
    for (let lx = 0; lx < largura; lx++) {
      const wx = x0 + lx;
      const cx = Math.floor(wx / TAMANHO_CHUNK);
      const ix = wx - cx * TAMANHO_CHUNK;
      const chunk = chunkDe(cx, cz, semente, memo);
      const i = iz * TAMANHO_CHUNK + ix;
      const rotulo = rotuloDoIndice(chunk.bioma[i]);
      linha[lx] = materialDeBioma(rotulo);
      linhaAlt[lx] = chunk.nivel[i];
      linhaBio[lx] = rotulo;
      for (let k = 0; k < 4; k++) pesos[k * n + lz * largura + lx] = chunk.pesos[k * area + i];
    }
    celulas.push(linha.join(''));
    alturas.push(linhaAlt);
    biomas.push(linhaBio);
  }
  return {
    semente,
    origem: [x0, z0],
    largura,
    altura,
    celula_px: 32,
    celulas,
    alturas,
    biomas,
    pesos,
    objetos: [],
    inicio: [Math.floor(largura / 2), Math.floor(altura / 2)],
  };
}

/** A região de que a grama dos chunks de `(cx0, cz0)` a `(cx1, cz1)` depende: eles e a margem dos campos. */
export function regiaoDaGrama(cx0: number, cz0: number, cx1: number, cz1: number, semente: number, memo?: MemoChunks): MapaGerado {
  const m = MARGEM_GRAMA_CHUNK;
  return gerarRegiao(cx0 * TAMANHO_CHUNK - m, cz0 * TAMANHO_CHUNK - m, (cx1 - cx0 + 1) * TAMANHO_CHUNK + 2 * m, (cz1 - cz0 + 1) * TAMANHO_CHUNK + 2 * m, semente, memo);
}
