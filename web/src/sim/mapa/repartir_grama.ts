/** A REPARTIÇÃO do lote de uma região entre os chunks: a ordem das instâncias, os trechos, as alturas e as caixas. Puro; roda no Worker. */
import superficieJson from '../../../../dados/superficie.json';
import type { AosPoucos } from '../aos_poucos';
import { CAMADAS_EXTENSAO, EXTENSAO_POR_BALDE, extensaoDaBeira, extensaoDaCamada, pontosCartao, pontosCerdas, pontosFlor } from '../grama_caixas';
import { FIOS_POR_PASSO } from '../grama_estilo';
import type { LoteGrama } from '../grama_lote';
import { lerGrama } from '../vegetacao';
import { TAMANHO_CHUNK } from './campo';
import type { EdicaoRelevo } from './edicao_relevo';
import type { Laje } from './lajes_montanha';
import { tiraDoLote } from './tiradas_grama';

/**
 * L2.1 (2026-12-15, corrigido): a grama de cada chunk é desenhada em TRECHOS,
 * cada um uma malha com a sua caixa (a câmera ortográfica vê uma faixa
 * estreita; a caixa do chunk inteiro aceitava instâncias que não tocam a tela).
 *
 * O trecho é um pedaço CONTÍGUO da ordem de antes (a do lote: balde de 16 u da
 * região, depois a ordem do semeio, linha a linha). Desenhados em sequência e
 * com a esfera do chunk (a mesma ordem dos opacos de antes), as instâncias
 * chegam à GPU na MESMA ordem — os empates de profundidade (cerda e beira em
 * `DoubleSide` cruzadas) dão o mesmo pixel. A 1ª versão (2×2 sub-baldes de
 * 8 u, reordenados) trocava essa ordem: 13-17 px de até 7 níveis.
 *
 * Trecho `t = peca * 2 + faixa`: `peca` (0..3) é o pedaço do chunk em cada
 * balde do lote (a região começa `MARGEM_GRAMA_CHUNK` antes do chunk, então
 * cada chunk cai em até 2×2 baldes); `faixa` (0..1) corta a peça na linha
 * `FAIXA_TRECHO_GRAMA` do chunk — a 1ª instância que passa dela (z local) abre
 * a faixa 1 e o resto da peça fica nela (monótono: continua contíguo).
 */
export const FAIXA_TRECHO_GRAMA = 8;
/** Trechos por chunk (4 peças × 2 faixas; os vazios não viram malha). */
export const TRECHOS_GRAMA = 8;

/** Um chunk e o seu lote. */
export interface GramaChunk {
  cx: number;
  cz: number;
  lote: LoteGrama;
}

/** Os pontos da forma de cada camada fixa (a largura da cerda vem do mesmo JSON da vista). */
let formas: { cartao: number[]; cerda: number[]; flor: number[] } | null = null;
function formasDaGrama(): { cartao: number[]; cerda: number[]; flor: number[] } {
  formas ??= { cartao: pontosCartao(), cerda: pontosCerdas(lerGrama(superficieJson).largura), flor: pontosFlor() };
  return formas;
}

/** R5b: os tons da beira (3 por cartão) com o nível da água como 4º número. */
function tonsComAgua(lote: LoteGrama): Float32Array {
  const n = lote.beira;
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    out.set(lote.tonsBeira.subarray(i * 3, i * 3 + 3), i * 4);
    out[i * 4 + 3] = lote.aguaBeira ? lote.aguaBeira[i] : Number.NaN;
  }
  return out;
}

/** R5b: o inverso de `tonsComAgua`. */
function separarTonsAgua(e: Float32Array): { tons: Float32Array; agua: Float32Array } {
  const n = e.length / 4;
  const tons = new Float32Array(n * 3);
  const agua = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    tons.set(e.subarray(i * 4, i * 4 + 3), i * 3);
    agua[i] = e[i * 4 + 3];
  }
  return { tons, agua };
}

/**
 * Reparte as instâncias de `lote` entre os chunks pedidos numa passada só por
 * camada (a instância vai para o chunk onde a POSIÇÃO cai; fora de todos, sai).
 * Dentro do chunk a ordem é a do lote (a de antes do L2.1), em
 * `TRECHOS_GRAMA` trechos contíguos (ver `FAIXA_TRECHO_GRAMA`); `yMin`/`yMax`,
 * o retângulo das posições e a extensão real (C7) por trecho.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* repartirAosPoucos(
  lote: LoteGrama, chunks: ReadonlyArray<readonly [number, number]>, crateras: readonly EdicaoRelevo[] = [], lajes: ReadonlyArray<readonly Laje[]> = [],
): AosPoucos<GramaChunk[]> {
  const n = chunks.length;
  // O índice de cada chunk pedido no retângulo que envolve todos (-1: não pedido).
  let cx0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cz1 = -Infinity;
  for (const [cx, cz] of chunks) {
    cx0 = Math.min(cx0, cx);
    cz0 = Math.min(cz0, cz);
    cx1 = Math.max(cx1, cx);
    cz1 = Math.max(cz1, cz);
  }
  const nx = n ? cx1 - cx0 + 1 : 0;
  const indice = new Int32Array(n ? nx * (cz1 - cz0 + 1) : 0).fill(-1);
  chunks.forEach(([cx, cz], i) => { indice[(cz - cz0) * nx + cx - cx0] = i; });
  const NT = TRECHOS_GRAMA;
  const { colunas, lado } = lote.baldes;
  if (lado < TAMANHO_CHUNK) throw new Error(`repartir: balde do lote (${lado}) menor que o chunk`);
  type Camada = { matrizes: Float32Array; total: number; cortes: Uint32Array; extra?: Float32Array };
  const camadas: Camada[] = [
    { matrizes: lote.matrizesCartoes, total: lote.cartoes, cortes: lote.baldes.cortesCartoes },
    { matrizes: lote.matrizesTufos, total: lote.tufos, cortes: lote.baldes.cortesTufos },
    { matrizes: lote.matrizesFlores, total: lote.flores, cortes: lote.baldes.cortesFlores },
    { matrizes: lote.matrizesBeira, total: lote.beira, cortes: lote.baldes.cortesBeira, extra: tonsComAgua(lote) },
  ];
  // 1ª passada: o chunk e o balde do lote de cada instância; o menor balde
  // (coluna, linha) de cada chunk em todas as camadas numera as peças igual
  // nas quatro.
  const dono = camadas.map((cm) => new Int32Array(cm.total));
  const baldeLote = camadas.map((cm) => new Int32Array(cm.total));
  const minCol = new Int32Array(n).fill(2 ** 30);
  const minLin = new Int32Array(n).fill(2 ** 30);
  for (const [li, cm] of camadas.entries()) {
    let b = 0;
    for (let i = 0; i < cm.total; i++) {
      if (i % FIOS_POR_PASSO === 0) yield;
      while (b + 1 < cm.cortes.length && cm.cortes[b + 1] <= i) b++;
      const x = cm.matrizes[i * 16 + 12];
      const z = cm.matrizes[i * 16 + 14];
      const cx = Math.floor(Math.floor(x) / TAMANHO_CHUNK);
      const cz = Math.floor(Math.floor(z) / TAMANHO_CHUNK);
      let k = cx >= cx0 && cx <= cx1 && cz >= cz0 && cz <= cz1 ? indice[(cz - cz0) * nx + cx - cx0] : -1;
      if (k >= 0 && tiraDoLote(crateras, lajes[k], x, z)) k = -1;
      dono[li][i] = k;
      baldeLote[li][i] = b;
      if (k < 0) continue;
      minCol[k] = Math.min(minCol[k], b % colunas);
      minLin[k] = Math.min(minLin[k], Math.floor(b / colunas));
    }
  }
  // Por trecho (chunk × trecho): a altura de plantio e o retângulo das
  // posições (piso das células) das quatro camadas.
  const yMin = new Float32Array(n * NT).fill(Infinity);
  const yMax = new Float32Array(n * NT).fill(-Infinity);
  const ret = new Float32Array(n * NT * 4);
  for (let v = 0; v < n * NT; v++) ret.set([Infinity, Infinity, -Infinity, -Infinity], v * 4);
  const reparte = function* (cm: Camada, li: number): AosPoucos<{ m: Float32Array[]; n: number[]; e: Float32Array[]; cortes: Uint32Array[] }> {
    const vaga = new Int32Array(cm.total);
    const conta = new Uint32Array(n * NT);
    // A faixa corrente de cada peça de cada chunk (monótona na ordem do lote).
    const faixa = new Uint8Array(n * 4);
    for (let i = 0; i < cm.total; i++) {
      const k = dono[li][i];
      if (k < 0) {
        vaga[i] = -1;
        continue;
      }
      const b = baldeLote[li][i];
      const dx = (b % colunas) - minCol[k];
      const dz = Math.floor(b / colunas) - minLin[k];
      if (dx > 1 || dz > 1) throw new Error('repartir: chunk em mais de 2×2 baldes do lote');
      const peca = dz * 2 + dx;
      const fx = Math.floor(cm.matrizes[i * 16 + 12]);
      const fz = Math.floor(cm.matrizes[i * 16 + 14]);
      if (fz - chunks[k][1] * TAMANHO_CHUNK >= FAIXA_TRECHO_GRAMA) faixa[k * 4 + peca] = 1;
      const v = k * NT + peca * 2 + faixa[k * 4 + peca];
      vaga[i] = v;
      conta[v]++;
      const y = cm.matrizes[i * 16 + 13];
      if (y < yMin[v]) yMin[v] = y;
      if (y > yMax[v]) yMax[v] = y;
      const r = v * 4;
      if (fx < ret[r]) ret[r] = fx;
      if (fz < ret[r + 1]) ret[r + 1] = fz;
      if (fx + 1 > ret[r + 2]) ret[r + 2] = fx + 1;
      if (fz + 1 > ret[r + 3]) ret[r + 3] = fz + 1;
    }
    yield;
    // Cortes de cada chunk (NT + 1) e o cursor de cada trecho. O trecho cresce
    // ao longo da ordem do lote dentro do chunk: a cópia pelos cursores
    // devolve a MESMA sequência de antes, só com os cortes.
    const cortes: Uint32Array[] = [];
    const cursor = new Uint32Array(n * NT);
    for (let k = 0; k < n; k++) {
      const cs = new Uint32Array(NT + 1);
      for (let s = 0; s < NT; s++) {
        cursor[k * NT + s] = cs[s];
        cs[s + 1] = cs[s] + conta[k * NT + s];
      }
      cortes.push(cs);
    }
    const totais = cortes.map((cs) => cs[NT]);
    const m = totais.map((c) => new Float32Array(c * 16));
    const e = totais.map((c) => new Float32Array(cm.extra ? c * 4 : 0));
    for (let i = 0; i < cm.total; i++) {
      const v = vaga[i];
      if (v < 0) continue;
      const k = (v / NT) | 0;
      const destino = cursor[v]++;
      if (cm.extra) for (let q = 0; q < 4; q++) e[k][destino * 4 + q] = cm.extra[i * 4 + q];
      const mk = m[k];
      for (let q = 0; q < 16; q++) mk[destino * 16 + q] = cm.matrizes[i * 16 + q];
    }
    return { m, n: totais, e, cortes };
  };
  const c = yield* reparte(camadas[0], 0);
  yield;
  const t = yield* reparte(camadas[1], 1);
  yield;
  const f = yield* reparte(camadas[2], 2), be = yield* reparte(camadas[3], 3);
  yield;
  const forma = formasDaGrama();
  const passo = NT * EXTENSAO_POR_BALDE;
  return chunks.map(([cx, cz], k) => {
    const ym = yMin.slice(k * NT, (k + 1) * NT);
    const yM = yMax.slice(k * NT, (k + 1) * NT);
    const trechos = ret.slice(k * NT * 4, (k + 1) * NT * 4);
    for (let s = 0; s < NT; s++) {
      if (ym[s] > yM[s]) {
        ym[s] = 0;
        yM[s] = 0;
        trechos.fill(0, s * 4, s * 4 + 4);
      }
    }
    // C7: o alcance real de cada camada em cada trecho (antes de qualquer
    // descarte de instância por cima).
    const extensao = new Float32Array(CAMADAS_EXTENSAO * passo);
    extensaoDaCamada(extensao, 0, c.m[k], c.cortes[k], forma.cartao);
    extensaoDaCamada(extensao, passo, t.m[k], t.cortes[k], forma.cerda);
    extensaoDaCamada(extensao, 2 * passo, f.m[k], f.cortes[k], forma.flor);
    const { tons: tonsBeira, agua: aguaBeira } = separarTonsAgua(be.e[k]);
    extensaoDaBeira(extensao, 3 * passo, be.m[k], tonsBeira, be.cortes[k]);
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
        matrizesBeira: be.m[k],
        tonsBeira,
        aguaBeira,
        beira: be.n[k],
        baldes: {
          // O chunk é UM balde de 16 u (como antes); os cortes, os y e a
          // extensão são por trecho.
          colunas: 1,
          linhas: 1,
          lado: TAMANHO_CHUNK,
          cortesCartoes: c.cortes[k],
          cortesTufos: t.cortes[k],
          cortesFlores: f.cortes[k],
          cortesBeira: be.cortes[k],
          yMin: ym,
          yMax: yM,
          trechos,
          extensao,
        },
      },
    };
  });
}
