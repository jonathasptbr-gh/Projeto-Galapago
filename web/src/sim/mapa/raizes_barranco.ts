/**
 * RT8: a raiz à mostra. Na quina dos barrancos e das ravinas do RELEVO NOVO
 * pendem as raízes pequenas da beira do rio (`sim/raiz_malha`), mais na mata
 * que no campo. A parede de terra é menos a prumo que a do rio: a raiz tomba
 * para fora até seguir a face. Puro em `(x, z, semente)`.
 */
import { SERRA_DO_CLIMA, altitudeDoClima, elevacao } from './campo';
import { hash2, smoothstep } from './ruido';
import { pesoDaMontanha } from './montanha';
import { RELEVO_NOVO } from './relevo_opcao';

/** Uma tentativa por célula deste lado (u). */
const PASSO = 0.8;
/** O chão desce ao menos isto (u por u) logo abaixo da quina e no máximo isto logo acima dela. */
const PAREDE = 0.95;
const TOPO = 0.9;
/** Quanto (u) a parede desce em `ALCANCE` u para ter raiz à mostra. */
const DESCE = 1;
const ALCANCE = 1.4;
/** A malha já sai isto (rad) do prumo; com a folga (rad) que a deixa por fora da terra. */
const SAI_DO_PRUMO = 0.3;
const FOLGA = 0.12;
/** Altura (u) da malha de escala 1. */
const ALTURA = 0.4;
/** Chance por célula da quina: no aberto e na mata. */
const CHANCE: readonly [number, number] = [0.45, 0.85];
const SAL = 70841;

/** `dx`/`dz`: morro abaixo; `tomba`: quanto (rad) a ponta dela vai para lá. */
export interface RaizDoBarranco { x: number; z: number; giro: number; escala: number; dx: number; dz: number; tomba: number }

/** As raízes da área `[x0, x1) × [z0, z1)`; `mata` diz se o ponto é de mata. Vazio com a opção desligada. */
export function raizesDosBarrancos(
  x0: number, z0: number, x1: number, z1: number, semente: number,
  chao: (x: number, z: number) => number, mata: (x: number, z: number) => boolean,
): RaizDoBarranco[] {
  const out: RaizDoBarranco[] = [];
  if (!RELEVO_NOVO.ligada) return out;
  const s = SAL + semente * 13;
  for (let j = Math.floor(z0 / PASSO); j * PASSO < z1; j++) for (let i = Math.floor(x0 / PASSO); i * PASSO < x1; i++) {
    const x = (i + hash2(i, j, s)) * PASSO, z = (j + hash2(i, j, s + 1)) * PASSO;
    if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
    const gx = (chao(x + 0.4, z) - chao(x - 0.4, z)) / 0.8, gz = (chao(x, z + 0.4) - chao(x, z - 0.4)) / 0.8, g = Math.hypot(gx, gz);
    if (g < PAREDE * 0.5 || pesoDaMontanha(x, z, semente) > 0) continue;
    // Para baixo da encosta: (dx, dz). A quina fica entre o topo manso e a parede.
    const dx = -gx / g, dz = -gz / g, y = chao(x, z);
    if ((chao(x - dx * 0.8, z - dz * 0.8) - y) / 0.8 > TOPO || (y - chao(x + dx * 0.6, z + dz * 0.6)) / 0.6 < PAREDE) continue;
    const desce = y - chao(x + dx * ALCANCE, z + dz * ALCANCE);
    // Na serra a parede é de rocha.
    if (desce < DESCE || altitudeDoClima(x, z, elevacao(x, z, semente), semente) > SERRA_DO_CLIMA[0] || hash2(i, j, s + 2) > CHANCE[mata(x, z) ? 1 : 0]) continue;
    const escala = 1.2 + 0.9 * hash2(i, j, s + 4) + 0.9 * smoothstep(DESCE, 2.4, desce);
    // O trecho mais deitado da face que ela cobre manda no quanto tomba: ela fica por fora da terra.
    let declive = Infinity;
    for (const d of [0.3, 0.6, 1]) declive = Math.min(declive, (y - chao(x + dx * d * ALTURA * escala, z + dz * d * ALTURA * escala)) / (d * ALTURA * escala));
    if (declive < PAREDE * 0.8) continue;
    out.push({ x, z, dx, dz, escala, giro: Math.atan2(dx, dz) + (hash2(i, j, s + 3) - 0.5) * 0.5,
      tomba: Math.max(0, Math.PI / 2 - Math.atan(declive) - SAI_DO_PRUMO + FOLGA) });
  }
  return out;
}
