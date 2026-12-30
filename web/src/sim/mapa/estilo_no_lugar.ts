/** O TOM DO LUGAR na grama (alto da montanha, monte alto, mata, serra) e a passada que põe o estilo no lote. Puro; roda no Worker e na vista. */
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { estilizarLoteAosPoucos, FIOS_POR_PASSO, PASSO_ESTILO, type ParamsEstiloGrama } from '../grama_estilo';
import type { LoteGrama } from '../grama_lote';
import { tomDoAlto } from './cobertura_montanha';
import { tomDosMontes } from './grama_alta';
import { MATA_ZONAS, tomNaMata } from './mata_zonas';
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
    }
  }
  return lote;
}
