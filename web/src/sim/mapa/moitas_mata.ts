/**
 * AS MOITAS DE ESCONDER LONGE DA ÁGUA, POR ÁREA — LÓGICA PURA.
 *
 * Fora de `relevo.ts` de propósito: a clareira e o monte de grama alta leem o
 * relevo, e o relevo importá-los fecha um ciclo que impede o Worker de abrir
 * (`tests/worker_carrega.test.ts`).
 */
import { CHAO_MATA } from '../chao_mata';
import { moitasDaMata, type PlantaBeira } from './beira_plantas';
import { SEMENTE_MUNDO, TAMANHO_CHUNK } from './campo';
import { clareirasPerto } from './clareiras';
import { beiraNoAlto } from './flora_montanha';
import { miolosDosMontes } from './grama_alta';
import { MATA_ZONAS, moitasNaZona, semMoita } from './mata_zonas';
import { moitasDoRecanto, recantoLimpa } from './recanto';
import { aguaComBordaEm, guardarPorLadrilho } from './relevo';

/**
 * FL1c: as moitas de esconder longe da água (`beira_plantas.moitasDaMata`)
 * com o ponto no retângulo, guardadas por ladrilho de chunk como as da beira
 * (a grama, o abrigo e a sombra pedem o mesmo chunk). Nada no 1×.
 */
const guardadas = (): ReturnType<typeof guardarPorLadrilho> => guardarPorLadrilho((tx, tz, semente) => {
  const L = TAMANHO_CHUNK;
  const x0 = tx * L, z0 = tz * L;
  const clareiras = clareirasPerto(x0, z0, x0 + L, z0 + L, semente), noMonte = miolosDosMontes(semente);
  // E6h, ensaio: o anel de moitas do recanto, no lugar das que cairiam no miolo dele.
  const doRecanto: PlantaBeira[] = moitasDoRecanto(semente, (x, z, longe) => -aguaComBordaEm(x, z, semente).borda >= longe)
    .filter((p) => p.x >= x0 && p.x < x0 + L && p.z >= z0 && p.z < z0 + L)
    .map((p) => ({ tipo: 'arbusto', ...p, naAgua: false, nivel: Number.NaN, fl1: true, mata: true }));
  return beiraNoAlto([...doRecanto, ...moitasDaMata(x0, z0, x0 + L, z0 + L, semente, (x, z) => aguaComBordaEm(x, z, semente).borda, undefined,
    (x, z) => clareiras.some((c) => Math.hypot(x - c.x, z - c.z) < c.raio + 1) || noMonte(x, z) || semMoita(x, z, semente),
    MATA_ZONAS.ligada ? (x, z) => moitasNaZona(x, z, semente) : undefined).filter((p) => !recantoLimpa(p.x, p.z, semente))], semente);
});
/** LC5: uma memória para cada mata, a de sempre e a em zonas. */
const DE_SEMPRE = guardadas(), EM_ZONAS = guardadas();
export function moitasDaMataDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): PlantaBeira[] {
  if (CHAO_MATA.fator <= 1) return [];
  const L = TAMANHO_CHUNK, moitasMataDoLadrilho = MATA_ZONAS.ligada ? EM_ZONAS : DE_SEMPRE;
  const out: PlantaBeira[] = [];
  for (let tx = Math.floor(x0 / L); tx * L < x1; tx++) {
    for (let tz = Math.floor(z0 / L); tz * L < z1; tz++) {
      for (const p of moitasMataDoLadrilho(tx, tz, semente)) {
        if (p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1) out.push(p);
      }
    }
  }
  return out;
}
