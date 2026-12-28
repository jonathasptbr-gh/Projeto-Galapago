/**
 * Os lugares do RELEVO NOVO: o pé de uma colina e o fundo de uma ravina, a que
 * o TELEPORTE leva, e a frente de um barranco, dos testes e do bench. A procura vai em anéis de
 * células em volta dela e confere no chão pronto que a forma está mesmo ali.
 * Puro em `(semente, de onde)`.
 */
import { alturaJogoEm, inclinacaoJogoEm } from './altura_jogo';
import { SERRA_DO_CLIMA, altitudeDoClima, elevacao } from './campo';
import { pesoDaMontanha } from './montanha';
import { BASE_DAS_FORMAS, aguaFixaEm } from './relevo';
import { COLINA_PASSO, RAVINA_PASSO, colinaDaCelula, ravinaDaCelula } from './relevo_formas';

export type FormaDoRelevo = 'colina' | 'barranco' | 'ravina';
export interface LugarDoRelevo {
  x: number;
  z: number;
  /** Para onde ela e a câmera olham (unitário, no plano). */
  olhar: readonly [number, number];
  /** A altura (u) da forma: o topo da colina sobre ela, a parede do barranco ou o menor lado da ravina. */
  alto: number;
}

/** Anéis de células que a procura olha antes de desistir, e a distância (u) de um lugar já visto. */
const ANEIS = 14;
export const OUTRO = 12;
/** A menor altura (u) que vale mostrar de cada forma. */
export const ALTO_MIN: Record<FormaDoRelevo, number> = { colina: 3, barranco: 1.5, ravina: 1.5 };
/** O chão (graus) em que ela fica de pé à vontade e o da parede do barranco. */
const MANSO = 25;
const PAREDE = 52;
/** Abaixo disto (graus) a parede acabou. */
const FIM_DA_PAREDE = 38;
/** Rumos em volta da colina; passo (u) da procura do pé; quanto (u) o barranco e a ravina se conferem. */
const RUMOS = 16;
const PASSO_DO_PE = 0.5;
const PERTO = 5;

/** De pé no seco, fora da montanha e da serra (onde a parede é de pedra, não de terra). */
const serve = (x: number, z: number, semente: number): boolean => altitudeDoClima(x, z, elevacao(x, z, semente), semente) < SERRA_DO_CLIMA[0] - 0.03
  && inclinacaoJogoEm(x, z, semente) < MANSO && pesoDaMontanha(x, z, semente) <= 0 && !aguaFixaEm(x, z, semente);

/** O pé da colina no rumo mais baixo que serve, olhando o topo. */
function daColina(i: number, j: number, semente: number): LugarDoRelevo | null {
  const c = colinaDaCelula(i, j, semente, BASE_DAS_FORMAS);
  if (!c) return null;
  const topo = alturaJogoEm(c.x, c.z, semente);
  let melhor: LugarDoRelevo | null = null;
  for (let k = 0; k < RUMOS; k++) {
    const a = (k * Math.PI * 2) / RUMOS, dx = Math.cos(a), dz = Math.sin(a), d = c.raio * c.comprida + 3;
    const x = c.x + dx * d, z = c.z + dz * d, alto = topo - alturaJogoEm(x, z, semente);
    if (alto > (melhor?.alto ?? ALTO_MIN.colina) && serve(x, z, semente)) melhor = { x, z, olhar: [-dx, -dz], alto };
  }
  return melhor;
}

/** A frente do barranco da encosta: do pé da parede, `PERTO / 2` u para fora. */
function doBarranco(i: number, j: number, semente: number): LugarDoRelevo | null {
  const c = colinaDaCelula(i, j, semente, BASE_DAS_FORMAS);
  if (!c || c.corte <= 0) return null;
  const dx = Math.cos(c.rumo), dz = Math.sin(c.rumo);
  let pe = -1;
  for (let d = 2; d < c.raio * c.comprida * 1.3; d += PASSO_DO_PE) if (inclinacaoJogoEm(c.x + dx * d, c.z + dz * d, semente) > PAREDE) pe = d;
  if (pe < 0) return null;
  for (let d = pe + PERTO / 2; d < pe + PERTO * 1.5; d += PASSO_DO_PE) {
    const x = c.x + dx * d, z = c.z + dz * d;
    if (!serve(x, z, semente)) continue;
    let topo = pe;
    while (topo > 0 && inclinacaoJogoEm(c.x + dx * topo, c.z + dz * topo, semente) > FIM_DA_PAREDE) topo -= PASSO_DO_PE;
    const alto = alturaJogoEm(c.x + dx * topo, c.z + dz * topo, semente) - alturaJogoEm(c.x + dx * (pe + PASSO_DO_PE), c.z + dz * (pe + PASSO_DO_PE), semente);
    return alto >= ALTO_MIN.barranco ? { x, z, olhar: [-dx, -dz], alto } : null;
  }
  return null;
}

/** O fundo da ravina onde as duas paredes são mais altas, olhando para a cabeça. */
function daRavina(i: number, j: number, semente: number): LugarDoRelevo | null {
  const r = ravinaDaCelula(i, j, semente, BASE_DAS_FORMAS);
  if (!r) return null;
  let melhor: LugarDoRelevo | null = null;
  for (let k = 3; k + 3 < r.fundo.length; k++) {
    const x = r.pontos[k * 2], z = r.pontos[k * 2 + 1], ox = r.pontos[(k - 3) * 2] - x, oz = r.pontos[(k - 3) * 2 + 1] - z;
    const l = Math.hypot(ox, oz) || 1, y = alturaJogoEm(x, z, semente);
    const lado = (e: number): number => alturaJogoEm(x - (oz / l) * e * PERTO, z + (ox / l) * e * PERTO, semente) - y;
    const alto = Math.min(lado(1), lado(-1));
    if (alto > (melhor?.alto ?? ALTO_MIN.ravina) && serve(x, z, semente)) melhor = { x, z, olhar: [ox / l, oz / l], alto };
  }
  return melhor;
}

const DA_CELULA = { colina: daColina, barranco: doBarranco, ravina: daRavina } as const;

/** O lugar da `forma` mais perto de `de`, fora dos `vistos`; `null` se não há nenhum nos anéis. */
export function lugarDoRelevo(
  forma: FormaDoRelevo, semente: number, de: { x: number; z: number }, vistos: readonly { x: number; z: number }[] = [], longe = OUTRO,
): LugarDoRelevo | null {
  const passo = forma === 'ravina' ? RAVINA_PASSO : COLINA_PASSO, ci = Math.floor(de.x / passo), cj = Math.floor(de.z / passo);
  let melhor: LugarDoRelevo | null = null, perto = Infinity;
  for (let anel = 0; anel <= ANEIS; anel++) {
    // Um anel mais longe ainda pode ter um lugar mais perto que o do canto deste: só um a mais.
    if (melhor && perto < (anel - 1) * passo) break;
    for (let j = -anel; j <= anel; j++) for (let i = -anel; i <= anel; i += Math.abs(j) === anel ? 1 : 2 * anel) {
      const p = DA_CELULA[forma](ci + i, cj + j, semente);
      const d = p ? Math.hypot(p.x - de.x, p.z - de.z) : Infinity;
      if (!p || d >= perto || vistos.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < longe)) continue;
      melhor = p;
      perto = d;
    }
  }
  return melhor;
}
