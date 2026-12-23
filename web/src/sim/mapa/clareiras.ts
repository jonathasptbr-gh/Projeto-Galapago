/**
 * AS CLAREIRAS SORTEADAS (POIs) — LÓGICA PURA.
 *
 * Uma grade grande de mundo sorteia a clareira de cada célula. `vegetacao`
 * decide quais existem na janela e de que tipo são; a moita de esconder
 * (`moitas_mata`) só precisa do círculo, para não nascer dentro dele.
 */
import { inicioDoMundo } from './inicio';
import { hash2 } from './ruido';

/** Lado da célula da grade das clareiras (u). */
export const POI_GRADE = 128;
const POI_PROBABILIDADE = 0.35;
const POI_RAIO_MIN = 2.5;
const POI_RAIO_FAIXA = 1.5;
/** O raio da clareira em que o jogo começa (u). */
export const POI_INICIO_RAIO = 3.5;
const JITTER_MIN = 0.15;
const JITTER_FAIXA = 0.7;
const SAL_POI = 25013;
const SAL_POI_X = 27011;
const SAL_POI_Z = 28001;
const SAL_POI_RAIO = 29009;

/** Onde a planta ou a clareira cai na célula de 1 u: sorteado, longe das bordas. */
export function jitter(x: number, z: number, salt: number): number {
  return JITTER_MIN + hash2(x, z, salt) * JITTER_FAIXA;
}

export interface Clareira { x: number; z: number; raio: number }

/** A clareira que a célula `(gx, gz)` da grade sorteia, ou `null`. */
export function clareiraDaGrade(gx: number, gz: number): Clareira | null {
  if (hash2(gx, gz, SAL_POI) >= POI_PROBABILIDADE) return null;
  return {
    x: gx * POI_GRADE + jitter(gx, gz, SAL_POI_X),
    z: gz * POI_GRADE + jitter(gx, gz, SAL_POI_Z),
    raio: POI_RAIO_MIN + hash2(gx, gz, SAL_POI_RAIO) * POI_RAIO_FAIXA,
  };
}

/** As clareiras sorteadas, com a do início, que chegam a `folga` u do retângulo. */
export function clareirasPerto(x0: number, z0: number, x1: number, z1: number, semente: number, folga = 2): Clareira[] {
  const [ix, iz] = inicioDoMundo(semente);
  const cand: Clareira[] = [{ x: ix + 0.5, z: iz + 0.5, raio: POI_INICIO_RAIO }];
  const alcance = POI_RAIO_MIN + POI_RAIO_FAIXA + folga + 1;
  for (let gz = Math.floor((z0 - alcance) / POI_GRADE); gz * POI_GRADE < z1 + alcance; gz++) {
    for (let gx = Math.floor((x0 - alcance) / POI_GRADE); gx * POI_GRADE < x1 + alcance; gx++) {
      const c = clareiraDaGrade(gx, gz);
      if (c) cand.push(c);
    }
  }
  return cand.filter((c) => c.x + c.raio + folga > x0 && c.x - c.raio - folga < x1 && c.z + c.raio + folga > z0 && c.z - c.raio - folga < z1);
}
