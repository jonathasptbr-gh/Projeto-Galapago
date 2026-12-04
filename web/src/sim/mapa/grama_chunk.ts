/**
 * GRAMA DE UM CHUNK (2026-12-03, etapa 2 da revisão do carregamento).
 *
 * A grama era semeada para a janela 80×80 inteira a cada troca — 25 chunks
 * refeitos para andar 16 células. Agora cada chunk tem o seu lote, calculado
 * uma vez e guardado pela cena enquanto ele estiver por perto.
 *
 * Os campos da grama (borda, orla, água, altura) leem a vizinhança: a orla de
 * um gramado depende de onde a areia está até ~3 células adiante. Então o
 * chunk é calculado com `MARGEM_GRAMA_CHUNK` células de cada lado, vindas dos
 * chunks vizinhos (puros), e só as instâncias que caem DENTRO do chunk ficam.
 * Com o sorteio por célula de mundo (etapa 1), o resultado é o mesmo que a
 * janela daria nessas células — e o mesmo venha o chunk de que janela vier.
 *
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */

import superficieJson from '../../data/superficie.json';
import {
  LADO_BALDE_GRAMA,
  instanciarGrama,
  prepararCamposGrama,
  type LoteGrama,
} from '../grama_lote';
import { ALTURA_NIVEL, NIVEL_CHAO } from '../natureza';
import type { CampoNiveis } from '../niveis';
import { alturaChaoGrampeada, campoDoJogo } from './altura_jogo';
import { TAMANHO_CHUNK } from './campo';
import { gerarRegiao, type MemoChunks } from './regiao';
import { fundoDeCratera, seloTocaArea, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';

/** Células de vizinhança dos campos da grama (os campos alcançam ~3). */
export const MARGEM_GRAMA_CHUNK = 4;

/** Altura do plantio do jogo (a mesma de `preparo.Y_NIVEL_1_JOGO`). */
const Y_NIVEL_1 = NIVEL_CHAO * ALTURA_NIVEL;

/** Um chunk e o seu lote. */
export interface GramaChunk {
  cx: number;
  cz: number;
  lote: LoteGrama;
}

/**
 * Os lotes de vários chunks de uma vez: UMA região cobre todos (o retângulo
 * envolvente mais a margem dos campos) e cada chunk fica com as instâncias que
 * caem nele. Mesma saída que `gramaDoChunk` um a um — a margem é a mesma —, mas
 * a vizinhança comum é calculada uma vez só (a faixa de 5 chunks de uma troca
 * custa ~27% menos; a janela inteira do boot, ~46%).
 */
export function gramaDosChunks(
  chunks: ReadonlyArray<readonly [number, number]>,
  semente: number,
  memo?: MemoChunks,
  relevo?: CampoNiveis
): GramaChunk[] {
  if (!chunks.length) return [];
  let cx0 = Infinity;
  let cz0 = Infinity;
  let cx1 = -Infinity;
  let cz1 = -Infinity;
  for (const [cx, cz] of chunks) {
    cx0 = Math.min(cx0, cx);
    cz0 = Math.min(cz0, cz);
    cx1 = Math.max(cx1, cx);
    cz1 = Math.max(cz1, cz);
  }
  const m = MARGEM_GRAMA_CHUNK;
  const regiao = gerarRegiao(
    cx0 * TAMANHO_CHUNK - m,
    cz0 * TAMANHO_CHUNK - m,
    (cx1 - cx0 + 1) * TAMANHO_CHUNK + 2 * m,
    (cz1 - cz0 + 1) * TAMANHO_CHUNK + 2 * m,
    semente,
    memo
  );
  const campos = prepararCamposGrama(regiao.celulas, {
    origem: regiao.origem,
    yNivel1: Y_NIVEL_1,
    niveis: regiao.alturas,
  });
  // Altura do plantio (T2): a do relevo contínuo. O campo da janela cobre todos
  // os chunks pedidos; o que cai na MARGEM fora dele é descartado por
  // `repartir`, então grampear ali não muda nada que fica. Sem campo dado
  // (testes, ferramenta), um campo do retângulo dos chunks.
  const campoRelevo =
    relevo ??
    campoDoJogo(
      cx0 * TAMANHO_CHUNK,
      cz0 * TAMANHO_CHUNK,
      (cx1 - cx0 + 1) * TAMANHO_CHUNK,
      (cz1 - cz0 + 1) * TAMANHO_CHUNK,
      semente
    );
  const lote = instanciarGrama(campos, superficieJson, {
    semTeto: true,
    alturaChao: (x, z) => alturaChaoGrampeada(campoRelevo, x, z),
  });
  // Fundo de cratera não tem grama: o campo editado carrega as crateras.
  // Só as que tocam os chunks pedidos (o teste roda por instância).
  const crs = ((relevo as CampoEditavel | undefined)?.crateras ?? []).filter((e) =>
    seloTocaArea(
      e,
      cx0 * TAMANHO_CHUNK,
      cz0 * TAMANHO_CHUNK,
      (cx1 - cx0 + 1) * TAMANHO_CHUNK,
      (cz1 - cz0 + 1) * TAMANHO_CHUNK,
    ),
  );
  return repartir(lote, chunks, crs);
}

/**
 * Reparte as instâncias de `lote` entre os chunks pedidos numa passada só por
 * camada (a instância vai para o chunk onde a POSIÇÃO cai; fora de todos, sai).
 */
function repartir(
  lote: LoteGrama,
  chunks: ReadonlyArray<readonly [number, number]>,
  crateras: readonly EdicaoRelevo[] = [],
): GramaChunk[] {
  const indice = new Map<string, number>();
  chunks.forEach(([cx, cz], i) => indice.set(`${cx},${cz}`, i));
  const n = chunks.length;
  const yMin = new Float32Array(n).fill(Infinity);
  const yMax = new Float32Array(n).fill(-Infinity);
  const camada = (matrizes: Float32Array, total: number): { m: Float32Array[]; n: number[] } => {
    const dono = new Int32Array(total);
    const conta = new Array<number>(n).fill(0);
    for (let i = 0; i < total; i++) {
      const cx = Math.floor(Math.floor(matrizes[i * 16 + 12]) / TAMANHO_CHUNK);
      const cz = Math.floor(Math.floor(matrizes[i * 16 + 14]) / TAMANHO_CHUNK);
      let k = indice.get(`${cx},${cz}`);
      if (k !== undefined && crateras.length && fundoDeCratera(crateras, matrizes[i * 16 + 12], matrizes[i * 16 + 14])) k = undefined;
      dono[i] = k ?? -1;
      if (k === undefined) continue;
      conta[k]++;
      const y = matrizes[i * 16 + 13];
      if (y < yMin[k]) yMin[k] = y;
      if (y > yMax[k]) yMax[k] = y;
    }
    const m = conta.map((c) => new Float32Array(c * 16));
    const cursor = new Array<number>(n).fill(0);
    for (let i = 0; i < total; i++) {
      const k = dono[i];
      if (k < 0) continue;
      m[k].set(matrizes.subarray(i * 16, i * 16 + 16), cursor[k]++ * 16);
    }
    return { m, n: conta };
  };
  const c = camada(lote.matrizesCartoes, lote.cartoes);
  const t = camada(lote.matrizesTufos, lote.tufos);
  const f = camada(lote.matrizesFlores, lote.flores);
  return chunks.map(([cx, cz], k) => {
    const vazio = yMin[k] > yMax[k];
    return {
      cx,
      cz,
      lote: {
        matrizesCartoes: c.m[k],
        cartoes: c.n[k],
        matrizesTufos: t.m[k],
        tufos: t.n[k],
        matrizesFlores: f.m[k],
        flores: f.n[k],
        baldes: {
          colunas: 1,
          linhas: 1,
          lado: LADO_BALDE_GRAMA,
          cortesCartoes: Uint32Array.of(0, c.n[k]),
          cortesTufos: Uint32Array.of(0, t.n[k]),
          cortesFlores: Uint32Array.of(0, f.n[k]),
          yMin: Float32Array.of(vazio ? 0 : yMin[k]),
          yMax: Float32Array.of(vazio ? 0 : yMax[k]),
        },
      },
    };
  });
}

/** O lote de grama de um chunk só (`gramaDosChunks` com um elemento). */
export function gramaDoChunk(
  cx: number,
  cz: number,
  semente: number,
  memo?: MemoChunks,
  relevo?: CampoNiveis
): LoteGrama {
  return gramaDosChunks([[cx, cz]], semente, memo, relevo)[0].lote;
}

/** Os buffers de um lote que atravessam o Worker sem cópia. */
export function buffersDoLote(lote: LoteGrama): ArrayBuffer[] {
  return [
    lote.matrizesCartoes.buffer as ArrayBuffer,
    lote.matrizesTufos.buffer as ArrayBuffer,
    lote.matrizesFlores.buffer as ArrayBuffer,
    lote.baldes.cortesCartoes.buffer as ArrayBuffer,
    lote.baldes.cortesTufos.buffer as ArrayBuffer,
    lote.baldes.cortesFlores.buffer as ArrayBuffer,
    lote.baldes.yMin.buffer as ArrayBuffer,
    lote.baldes.yMax.buffer as ArrayBuffer,
  ];
}
