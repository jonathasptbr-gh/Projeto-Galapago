/** O TOM DO LUGAR na grama (alto da montanha, monte alto, mata, serra) e a passada que põe o estilo no lote. Puro; roda no Worker e na vista. */
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { estiloQuente, estilizarLoteAosPoucos, FIOS_POR_PASSO, PASSO_ESTILO, type ParamsEstiloGrama } from '../grama_estilo';
import type { LoteGrama } from '../grama_lote';
import { smoothstep } from '../rng';
import { CARTAO_CIPERACEA } from './beira_plantas';
import { tomDoAlto } from './cobertura_montanha';
import { tomDosMontes } from './grama_alta';
import { MATA_ZONAS, terraDaTrilha, tomNaMata } from './mata_zonas';
import { MONTANHA } from './montanha';
import { serraPorCima } from './serra';
import { douradoDaSerra } from './zonas_serra';

/** O tom do capim dourado da serra, e a serra do clima a partir da qual ela não tem clareira de terra. */
const TOM_DOURADO = 1.9;
const SEM_CLAREIRA = 0.3;
/** O tom quente da grama no cume (1 é o da mancha mais quente do campo). */
const TOM_DO_ALTO = 1.25;
/** Quanto a grama do miolo do monte alto é mais quente que a do lugar dela. */
const TOM_DO_MONTE = 0.12;

/**
 * B87 e MA3: a mancha quente do estilo no lugar: a grama do alto da
 * montanha puxa para ela, e a do monte alto só um pouco, a partir do verde em volta.
 */
export function quenteNoLugar(semente: number): (quente: number, x: number, z: number) => number {
  const doMonte = tomDosMontes(semente);
  return (quente, x, z) => {
    const q = quente + doMonte(x, z) * TOM_DO_MONTE + (MATA_ZONAS.ligada ? tomNaMata(x, z, semente) : 0);
    const alto = MONTANHA.ligada ? q + tomDoAlto(x, z, semente) * (TOM_DO_ALTO - q) : q;
    return alto + douradoDaSerra(x, z, semente) * (TOM_DOURADO - alto);
  };
}

/** O maior tom que o vértice do chão leva: o byte com sinal vai de −isto a +isto. */
export const TOM_MAXIMO = 2;
/**
 * O tom do lugar nos vértices do chão do chunk de canto `(x0, z0)`, para o piso ter a cor da grama de cima.
 * `quenteNoLugar` é uma reta em `quente`: vão a inclinação menos 1 e a soma (÷ `TOM_MAXIMO`), 2 bytes com sinal
 * por vértice, ou `null` onde o lugar não muda nada. Lido a cada 1 u, com os vértices do meio na média.
 */
export function tomDoChunk(x0: number, z0: number, tamanho: number, resolucao: number, semente: number): Int8Array | null {
  if (!Number.isFinite(semente)) return null;
  const tom = quenteNoLugar(semente), m = tamanho + 1, n = tamanho * resolucao + 1, nos = new Float64Array(m * m * 2), out = new Int8Array(n * n * 2);
  let algum = false;
  for (let k = 0, o = 0; k < m; k++) for (let i = 0; i < m; i++, o += 2) {
    const soma = tom(0, x0 + i, z0 + k), menos = tom(1, x0 + i, z0 + k) - soma - 1;
    nos[o] = menos;
    nos[o + 1] = soma / TOM_MAXIMO;
    if (Math.abs(menos) > 0.004 || Math.abs(nos[o + 1]) > 0.004) algum = true;
  }
  if (!algum) return null;
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) {
    const u = i / resolucao, v = k / resolucao, a = Math.min(tamanho - 1, Math.floor(u)), b = Math.min(tamanho - 1, Math.floor(v));
    const no = (p: number, q: number): number => nos[((b + q) * m + a + p) * 2 + c], fu = u - a, fv = v - b;
    const t = (no(0, 0) * (1 - fu) + no(1, 0) * fu) * (1 - fv) + (no(0, 1) * (1 - fu) + no(1, 1) * fu) * fv;
    out[(k * n + i) * 2 + c] = Math.round(127 * Math.max(-1, Math.min(1, t)));
  }
  return out;
}

/**
 * Quanto (0 a 0,5) o pé do fio na beira da trilha de bicho leva a cor da terra. Vai no canal da clareira com o
 * sinal trocado: a cor lê o módulo, e só a clareira, positiva, encurta o fio.
 */
const peNaTrilha = (x: number, z: number, semente: number): number =>
  (MATA_ZONAS.ligada ? 0.5 * smoothstep(0.1, 0.45, terraDaTrilha(x, z, semente)) : 0);

/** O estilo do lote (`estilizarLoteAosPoucos`) com o tom do lugar dele: no preparo do chunk e na vista, que o refaz quando os números mudam. */
export function estilizarNoLugar(lote: LoteGrama, p: ParamsEstiloGrama): LoteGrama {
  return deUmaVez(estilizarNoLugarAosPoucos(lote, p));
}

/** O estilo em pedaços: o tom do lugar soma sobre o estilo recém-escrito, e por isso os dois andam juntos. */
export function* estilizarNoLugarAosPoucos(lote: LoteGrama, p: ParamsEstiloGrama): AosPoucos<LoteGrama> {
  const semente = lote.semente;
  yield* estilizarLoteAosPoucos(lote, p, semente !== undefined ? (x, z) => serraPorCima(x, z, semente) > SEM_CLAREIRA : undefined);
  if (lote.semente === undefined) return lote;
  const tom = quenteNoLugar(lote.semente);
  for (const [m, e] of [[lote.matrizesCartoes, lote.estiloCartoes!], [lote.matrizesTufos, lote.estiloTufos!]] as const) {
    for (let i = 0, j = 0; i < e.length; i += PASSO_ESTILO, j += 16) {
      if (i % (FIOS_POR_PASSO * PASSO_ESTILO) === 0) yield;
      e[i] = tom(e[i], m[j + 12], m[j + 14]);
      const naTrilha = peNaTrilha(m[j + 12], m[j + 14], lote.semente);
      if (naTrilha > e[i + 1]) e[i + 1] = -naTrilha;
    }
  }
  // A ciperácea leva a mancha do gramado dela no canal livre do tom: o pé sai da cor da grama em volta.
  for (let i = 0; i < lote.beira; i++) if (lote.tonsBeira[i * 3] === CARTAO_CIPERACEA) {
    const x = lote.matrizesBeira[i * 16 + 12], z = lote.matrizesBeira[i * 16 + 14];
    lote.tonsBeira[i * 3 + 2] = tom(estiloQuente(x, z, p), x, z);
  }
  return lote;
}
