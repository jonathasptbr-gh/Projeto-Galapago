/**
 * FOLHAS NO CHÃO (R32): no outono, a folha das árvores que a perdem cobre o
 * chão e a grama sob a copa e em volta dela, com a cor da espécie. Puro: cada
 * célula de mundo sorteia os seus cartões pelas árvores em volta, então a
 * mesma célula dá as mesmas folhas em qualquer chunk ou janela. Só desenho: a
 * grama continua inteira embaixo.
 *
 * O lote de um chunk viaja dentro do lote da grama (`LoteGrama.folhas`). Os
 * cartões estão na ordem em que caem: a vista desenha só os que já caíram, e
 * fora da época não desenha nenhum.
 */
import type { CampoNiveis } from '../niveis';
import { FOLHAGENS, caiNoChao, folhagemDaArvore, type FolhagemDaEspecie } from '../folhas_especie';
import { QUEDA_DO_ANO } from '../folhagem';
import { alturaChao } from './altura_jogo';
import { TAMANHO_CHUNK } from './campo';
import { matrizDeitada } from './cartao_deitado';
import { fundoDeCratera, type EdicaoRelevo } from './edicao_relevo';
import { COPA_NO_AR } from './estatico_janela';
import { campoGramaAlta } from './grama_alta';
import { aguaComBordaEm, aguaPodeTocarArea } from './relevo';
import { hash2, smoothstep } from './ruido';
import type { ArvoreMapa } from './vegetacao';

/** O desenho das folhas, para comparar em ⚙: o lote é gerado de qualquer forma e a vista o esconde. */
export const FOLHAS_CHAO = { ligado: true };

/** Trechos do chunk (faixas de 8 u em x): a câmera descarta os que estão fora da tela. */
export const TRECHOS_FOLHAS = 2;
export const LADO_TRECHO_FOLHAS = TAMANHO_CHUNK / TRECHOS_FOLHAS;

/** As folhas de um chunk. */
export interface LoteFolhas {
  /** Matriz 4×4 por cartão, deitada na encosta. */
  matrizes: Float32Array;
  /** Por cartão: a espécie (`FOLHAGENS`), quando cai (fração do ano) e a altura sobre o chão (u). */
  dados: Float32Array;
  /** Onde começa cada trecho (`TRECHOS_FOLHAS` + 1); dentro dele, na ordem da queda. */
  cortes: Uint32Array;
  /** Menor e maior altura do chão com folha, por trecho. */
  alturas: Float32Array;
}

/** Cartões por célula onde a folha cobre tudo, em `COLUNAS` × 2 vagas. */
const POR_CELULA = 6;
const COLUNAS = 3;
/** Lado (u) do cartão, cada um com um punhado de folhas. */
const LADO: readonly [number, number] = [0.62, 1.0];
/** Quanto (u) o cartão fica sobre o chão: do meio da grama à ponta dela. */
const SOBRE: readonly [number, number] = [0.05, 0.3];
/** Na grama alta (R27) ele para mais em cima: × (1 + isto por vez que ela cresce). */
const SOBRE_ALTA = 1.2;
/** A folha cai cheia até a borda da copa (em raios dela) e some nesta distância. */
const ALCANCE: readonly [number, number] = [0.9, 1.75];
/** O maior alcance (u): as árvores até aqui fora do chunk entram na conta. */
export const ALCANCE_FOLHAS = 9;
/** Quanto (gradiente) o cartão se inclina ao acaso. */
const TOMBA = 0.32;
/** Encosta (gradiente) em que a folha já não para. */
const ESCORRE: readonly [number, number] = [0.8, 1.4];
const S_FOLHA = 73019;

/** O inverso da rampa suave de `desfolhaGradual`: em que parte da janela a fração `u` já caiu. */
const inversaDaRampa = (u: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * u) / 3);

/** Quando (fração do ano) cai a parte `u` (0..1) das folhas desta espécie. */
export function quandoCai(f: FolhagemDaEspecie, u: number): number {
  const [de, ate] = f.janela ?? QUEDA_DO_ANO;
  return de + (ate - de) * inversaDaRampa(u);
}

/** O raio (u) da copa da árvore, o mesmo da chuva e da neve no ar. */
const raioDaCopa = (a: ArvoreMapa): number => a.raio * COPA_NO_AR * (a.largura ?? 1);

/**
 * As folhas do chunk `(cx, cz)`; `null` onde nenhuma árvore perto as perde.
 * `arvores`: as do chunk e as de até `ALCANCE_FOLHAS` u em volta. `semGrama`:
 * a cova da árvore caída, onde o cartão ficaria no ar.
 */
export function folhasDoChunk(
  cx: number, cz: number, semente: number, campo: CampoNiveis | null | undefined,
  arvores: readonly ArvoreMapa[], crateras: readonly EdicaoRelevo[] = [],
  semGrama?: (x: number, z: number, folga: number) => boolean,
): LoteFolhas | null {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  const fontes = arvores
    .map((a) => {
      const f = folhagemDaArvore(a);
      return { x: a.x, z: a.z, r: raioDaCopa(a), f, cai: caiNoChao(f, a.porte) };
    })
    .filter((a) => a.cai > 0 && Math.hypot(Math.max(x0 - a.x, 0, a.x - x0 - TAMANHO_CHUNK), Math.max(z0 - a.z, 0, a.z - z0 - TAMANHO_CHUNK)) < a.r * ALCANCE[1]);
  if (!fontes.length) return null;
  const temAgua = aguaPodeTocarArea(x0, z0, TAMANHO_CHUNK, TAMANHO_CHUNK, semente);
  const chao = (x: number, z: number): number => alturaChao(campo, x, z, semente);
  const alta = campoGramaAlta(semente);
  const matrizes: number[] = [], dados: number[] = [];
  const cortes = new Uint32Array(TRECHOS_FOLHAS + 1), alturas = new Float32Array(TRECHOS_FOLHAS * 2);
  for (let t = 0; t < TRECHOS_FOLHAS; t++) {
    const tx = x0 + t * LADO_TRECHO_FOLHAS;
    const daqui: { quando: number; matriz: number[]; especie: number; sobre: number }[] = [];
    let baixo = Infinity, alto = -Infinity;
    for (let z = z0; z < z0 + TAMANHO_CHUNK; z++) for (let x = tx; x < tx + LADO_TRECHO_FOLHAS; x++) {
      const perto = fontes.filter((a) => Math.hypot(a.x - x - 0.5, a.z - z - 0.5) < a.r * ALCANCE[1] + 1);
      if (!perto.length) continue;
      for (let q = 0; q < POR_CELULA; q++) {
        const h = (s: number): number => hash2(x, z, S_FOLHA + q * 17 + s);
        const px = x + (q % COLUNAS + h(0)) / COLUNAS, pz = z + (Math.floor(q / COLUNAS) + h(1)) / 2;
        const dona = arvoreDaFolha(perto, px, pz, h(2), h(3));
        if (!dona) continue;
        if (temAgua && aguaComBordaEm(px, pz, semente).borda > -0.15) continue;
        if (crateras.length && fundoDeCratera(crateras, px, pz)) continue;
        const e = 0.3, y = chao(px, pz);
        const gx = (chao(px + e, pz) - chao(px - e, pz)) / (2 * e), gz = (chao(px, pz + e) - chao(px, pz - e)) / (2 * e);
        if (h(4) < smoothstep(ESCORRE[0], ESCORRE[1], Math.hypot(gx, gz))) continue;
        const lado = LADO[0] + (LADO[1] - LADO[0]) * h(5), sobre = (SOBRE[0] + (SOBRE[1] - SOBRE[0]) * h(6)) * (1 + SOBRE_ALTA * (alta(px, pz) - 1));
        if (semGrama?.(px, pz, lado / 2)) continue;
        const matriz: number[] = [];
        matrizDeitada(matriz, px, y + sobre, pz, h(7) * Math.PI * 2, lado, 1, lado, gx + (h(8) - 0.5) * 2 * TOMBA, gz + (h(9) - 0.5) * 2 * TOMBA);
        daqui.push({ quando: quandoCai(dona, h(10)), matriz, especie: dona.indice, sobre });
        baixo = Math.min(baixo, y);
        alto = Math.max(alto, y);
      }
    }
    daqui.sort((a, b) => a.quando - b.quando);
    for (const c of daqui) {
      matrizes.push(...c.matriz);
      dados.push(c.especie, c.quando, c.sobre);
    }
    cortes[t + 1] = dados.length / 3;
    alturas[t * 2] = baixo;
    alturas[t * 2 + 1] = alto;
  }
  return dados.length ? { matrizes: Float32Array.from(matrizes), dados: Float32Array.from(dados), cortes, alturas } : null;
}

/** De que árvore é a folha neste ponto (a mais perto e mais farta tem mais chance); `null` onde ela não cobre. */
function arvoreDaFolha(perto: readonly { x: number; z: number; r: number; f: FolhagemDaEspecie; cai: number }[], x: number, z: number, cobre: number, qual: number): FolhagemDaEspecie | null {
  let soma = 0, livre = 1;
  const pesos = perto.map((a) => {
    const p = a.cai * (1 - smoothstep(ALCANCE[0], ALCANCE[1], Math.hypot(a.x - x, a.z - z) / a.r));
    soma += p;
    livre *= 1 - p;
    return p;
  });
  if (cobre >= 1 - livre) return null;
  let v = qual * soma;
  for (let i = 0; i < perto.length; i++) if ((v -= pesos[i]) < 0) return perto[i].f;
  return perto[perto.length - 1].f;
}

/** Começo e fim (fração do ano; o fim já no ano seguinte) em que a folha apodrece e some do chão. */
const SOME: readonly [number, number] = [0.88, 1.1];
/** Começo e fim em que ela escurece e encharca. */
const APODRECE: readonly [number, number] = [0.7, 0.98];

/**
 * A folha no chão na fração do ano `f`: `ate` = já caíram (e ainda estão ali)
 * as de `quando` menor que isto, 0 sem nenhuma; `podre` = quanto escureceram.
 */
export function folhasNoChao(f: number): { ate: number; podre: number } {
  const [de] = QUEDA_DO_ANO;
  const x = f - Math.floor(f);
  if (x > SOME[1] - 1 && x < de) return { ate: 0, podre: 0 };
  const ano = x < de ? x + 1 : x;
  const ate = ano < SOME[0] ? ano : de + (SOME[0] - de) * (1 - (ano - SOME[0]) / (SOME[1] - SOME[0]));
  return { ate, podre: smoothstep(APODRECE[0], APODRECE[1], ano) };
}

/** As duas cores (linear) da folha seca de cada espécie, na ordem de `FOLHAGENS` (a perene não tem). */
export function coresDasFolhas(): number[] {
  return FOLHAGENS.flatMap((f) => [...(f.seca[0] ?? [0, 0, 0]), ...(f.seca[1] ?? f.seca[0] ?? [0, 0, 0])]);
}

/** Os buffers que atravessam o Worker sem cópia. */
export function buffersDasFolhas(l: LoteFolhas): ArrayBuffer[] {
  return [l.matrizes, l.dados, l.cortes, l.alturas].map((a) => a.buffer as ArrayBuffer);
}
