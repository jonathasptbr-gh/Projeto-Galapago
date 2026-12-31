import { clamp01 } from './rng';
import { type Vec2, distance } from './vec';

/**
 * TOQUE (docs/guias/criatura.md#toque-tiro-e-bote). Regra pura: o que um
 * toque simples faz.
 *
 * - O toque atira para o destino do traço em curso (R42); sem traço, nada
 *   acontece. Andar é só pelo traço.
 * - O toque no próprio animal não atira.
 */

/** Folga do dedo para acertar um tocável (px da sim; 32 px = 1 m). */
export const FOLGA_TOQUE_PX = 26;

/** O que o dedo pode acertar: um corpo no mundo. */
export interface Tocavel {
  /** Posição na sim (px). */
  pos: Vec2;
  /** Raio do corpo (px). */
  raio: number;
  /** Onde o MEIO do corpo aparece no plano em que o dedo é lido (`pontoVisto`); sem ele, só o pé conta. */
  visto?: Vec2;
}

/**
 * O dedo é lido no plano do chão DELA. Um ponto `alturaM` acima desse plano (o
 * corpo do bicho, ou ele inteiro num barranco) aparece deslocado para longe da
 * câmera: `olhar` é o rumo da câmera (y para baixo é negativo). O deslocamento
 * é em px da sim.
 */
export function pontoVisto(pos: Vec2, alturaM: number, olhar: { x: number; y: number; z: number }, px: number): Vec2 {
  if (!(olhar.y < -1e-3) || !Number.isFinite(alturaM)) return { ...pos };
  const k = (alturaM / -olhar.y) * px;
  return { x: pos.x + olhar.x * k, y: pos.y + olhar.z * k };
}

/** Distância do ponto ao que se vê do tocável: do pé ao meio do corpo. */
function distanciaVista(p: Vec2, t: Tocavel): number {
  if (!t.visto) return distance(p, t.pos);
  const dx = t.visto.x - t.pos.x, dy = t.visto.y - t.pos.y;
  const l2 = dx * dx + dy * dy;
  const k = l2 > 0 ? clamp01(((p.x - t.pos.x) * dx + (p.y - t.pos.y) * dy) / l2) : 0;
  return distance(p, { x: t.pos.x + dx * k, y: t.pos.y + dy * k });
}

/**
 * O toque atira? `ponto` é o chão sob o dedo (px da sim) ou `null` quando o
 * dedo não projeta no chão; `animal`, o corpo dela, que o dedo acerta a até o
 * raio e a `folgaPx` (ela anda e o dedo é grosso); `destino`, o fim do caminho
 * que o jogador fez (`Corpo.destinoDoTraco`).
 */
export function toqueAtira(ponto: Vec2 | null, animal: Tocavel | null, folgaPx: number, destino: Vec2 | null): destino is Vec2 {
  if (ponto && animal && distanciaVista(ponto, animal) - animal.raio <= folgaPx) return false;
  return destino !== null;
}

// ------------------------------------------------------------- poderes

/** O que a água faz na corrida e o vento no bote. Sem gatilho no jogo: esperam as habilidades de cada animal (E6e). */
export type Poderes = Readonly<Record<'agua' | 'vento', boolean>>;
export const PODERES: Poderes = { agua: false, vento: false };

// ------------------------------------------------------------- bote

/**
 * Para onde o BOTE vai: andando pela rota (B36), cai em `naRota` — o ponto do
 * caminho no fim do alcance, contado pela rota; senão pula reto na direção
 * `dir`, no comprimento do bote. O comprimento não finito vira 0 (B37: o bote
 * nunca devolve um destino inválido).
 */
export function destinoDoBote(de: Vec2, dir: Vec2, comprimento: number, naRota: Vec2 | null = null): Vec2 {
  // B36: andando pela rota, o ponto do caminho no fim do alcance (atalho).
  if (naRota && Number.isFinite(naRota.x) && Number.isFinite(naRota.y)) return { ...naRota };
  const l = Math.hypot(dir.x, dir.y);
  const u = l > 1e-6 && Number.isFinite(l) ? { x: dir.x / l, y: dir.y / l } : { x: 1, y: 0 };
  const c = Number.isFinite(comprimento) ? Math.max(comprimento, 0) : 0;
  return { x: de.x + u.x * c, y: de.y + u.y * c };
}
