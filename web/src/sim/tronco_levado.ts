/**
 * O TRONCO CAÍDO QUE SE ARRASTA (docs/guias/golpes.md): quanto pesa, como segue a boca de quem o puxa, onde não passa e como se
 * deita no chão em que fica. Só o antigo sai do lugar: a recente tem raízes e copa, e pesa demais. Metros de mundo.
 */
import type { ObstaculoAgua } from './agua_fluidez';
import { FORMA_CORTADA, PREFIXO_RECENTE } from './caidos_malha';
import { eixoDaCaida, pertoDoEixo, type FormaCaida, type ItemCaida } from './caidas';
import type { ColisorMundo } from './contato';
import { distAoSegmento } from './rng';

/** Quilos por metro cúbico do tronco que já secou no chão. */
const KG_M3 = 500;
/** A recente sai do chão com raízes e copa, e a cortada, com a copa: não são tronco que se arraste. */
export function pesoDoTronco(it: Pick<ItemCaida, 'malha' | 'x' | 'z' | 'giro' | 'escala' | 'inclina'>): number {
  if (it.malha.startsWith(PREFIXO_RECENTE) || it.malha.startsWith(FORMA_CORTADA)) return Infinity;
  const { L, raio } = eixoDaCaida(it);
  return Math.PI * raio * raio * L * KG_M3;
}

/** A vara vista de cima: a ponta da raiz, o rumo (unitário) e o comprimento. */
export interface Vara { x: number; z: number; dx: number; dz: number; L: number }
export const varaDe = (it: Parameters<typeof eixoDaCaida>[0]): Vara => {
  const e = eixoDaCaida(it);
  return { x: it.x, z: it.z, dx: e.dx, dz: e.dz, L: e.L };
};

/** Quem puxa não leva o tronco dentro do corpo: ele vai pelo menos isto (rad) ao lado de trás dela. */
const AO_LADO = 0.42;
/**
 * A boca foi a `boca`, segurando a vara em `t` (0, a raiz, a 1): a ponta mais comprida fica para trás e só segue, como a de uma
 * vara arrastada. `rumo`: para onde olha quem puxa. `vira`: quanto (rad), no máximo, ela gira agora.
 */
export function seguirABoca(v: Vara, t: number, boca: { x: number; z: number }, rumo: { x: number; z: number }, vira = Infinity): Vara {
  const praPonta = t < 0.5 ? 1 : -1, fim = praPonta > 0 ? v.L : 0;
  let ang = Math.atan2(v.z + v.dz * fim - boca.z, v.x + v.dx * fim - boca.x);
  const atras = Math.atan2(-rumo.z, -rumo.x), lado = Math.atan2(Math.sin(ang - atras), Math.cos(ang - atras));
  if (Math.abs(lado) < AO_LADO) ang = atras + (lado < 0 ? -AO_LADO : AO_LADO);
  const era = Math.atan2(v.dz * praPonta, v.dx * praPonta), gira = Math.atan2(Math.sin(ang - era), Math.cos(ang - era));
  ang = era + Math.max(-vira, Math.min(vira, gira));
  const dx = Math.cos(ang) * praPonta, dz = Math.sin(ang) * praPonta;
  return { x: boca.x - dx * v.L * t, z: boca.z - dz * v.L * t, dx, dz, L: v.L };
}

/** O que barra o tronco: uma cápsula no chão (árvore, pedra, outro tronco). */
export type Barreira = Pick<ColisorMundo, 'ax' | 'az' | 'bx' | 'bz' | 'raio'>;
function entre(v: Vara, b: Barreira): number {
  const x1 = v.x + v.dx * v.L, z1 = v.z + v.dz * v.L, ux = b.bx - b.ax, uz = b.bz - b.az;
  const d = v.dx * uz - v.dz * ux;
  if (Math.abs(d) > 1e-9) {
    const s = ((b.ax - v.x) * uz - (b.az - v.z) * ux) / d, u = ((b.ax - v.x) * v.dz - (b.az - v.z) * v.dx) / d;
    if (s >= 0 && s <= v.L && u >= 0 && u <= 1) return 0;
  }
  return Math.min(distAoSegmento(v.x, v.z, b.ax, b.az, b.bx, b.bz), distAoSegmento(x1, z1, b.ax, b.az, b.bx, b.bz),
    distAoSegmento(b.ax, b.az, v.x, v.z, x1, z1), distAoSegmento(b.bx, b.bz, v.x, v.z, x1, z1));
}
/** De `de` a `para` o tronco entra em alguma barreira? Da que já tocava, ele pode sair; da que já o cruzava, por onde for. */
export const bateEm = (de: Vara, para: Vara, raio: number, barreiras: readonly Barreira[]): boolean =>
  barreiras.some((b) => {
    const d = entre(para, b), era = entre(de, b);
    return d < raio + b.raio && d <= era && era > 0;
  });

/** Os pontos em que o chão se lê, da raiz à ponta; nenhum no meio. */
const LIDOS = 10, hs = new Float64Array(LIDOS);
/** Mais inclinado que isto (tangente) ele não se deita: é parede. */
const INGREME = 0.75;
/**
 * Como a vara se apoia: a altura da raiz e a subida por metro, na linha que passa por cima de todo o chão (`alto`) e mais baixa no
 * meio. Com o meio sobre um vão, são as duas beiras que a seguram. `null`: íngreme demais.
 */
export function apoiar(v: Vara, alto: (x: number, z: number) => number): { y: number; sobe: number } | null {
  for (let k = 0; k < LIDOS; k++) hs[k] = alto(v.x + (v.dx * v.L * k) / (LIDOS - 1), v.z + (v.dz * v.L * k) / (LIDOS - 1));
  const meio = (LIDOS - 1) / 2;
  let y = -Infinity, sobe = 0;
  for (let i = 0; i < meio; i++) for (let j = Math.ceil(meio); j < LIDOS; j++) {
    const s = (hs[j] - hs[i]) / (j - i), m = hs[i] + s * (meio - i);
    if (m > y) { y = m; sobe = s; }
  }
  const passo = v.L / (LIDOS - 1);
  return Math.abs(sobe / passo) > INGREME || !Number.isFinite(y) ? null : { y: y - sobe * meio, sobe: sobe / passo };
}

/** O item do plano, no lugar novo: a raiz fica onde a vara diz. */
export function itemEm<T extends ItemCaida>(it: T, v: Vara, apoio: { y: number; sobe: number }): T {
  const desce = -Math.atan(apoio.sobe);
  return { ...it, x: v.x, y: apoio.y - 0.02, z: v.z, giro: Math.atan2(-v.dz, v.dx), inclina: [desce, v.dx, v.dz], assenta: undefined };
}

/** O lugar de onde um tronco do mapa saiu: dois não nascem no mesmo. */
export const chaveDoTronco = (x: number, z: number): string => `${x.toFixed(3)},${z.toFixed(3)}`;
/** As listas da janela sem os que saíram do lugar. `fora`: as chaves deles. */
export const FICAM = {
  itens: (it: { x: number; z: number }, fora: ReadonlySet<string>): boolean => !fora.has(chaveDoTronco(it.x, it.z)),
  formas: (f: FormaCaida, fora: ReadonlySet<string>): boolean => !fora.has(chaveDoTronco(f.x0, f.z0)),
  colisores: (c: ColisorMundo, fora: ReadonlySet<string>): boolean => !(c.tipo === 'tronco' ? fora.has(chaveDoTronco(c.ax, c.az)) : c.pe && fora.has(chaveDoTronco(c.pe.x, c.pe.z))),
  obstaculos: (o: ObstaculoAgua, fora: ReadonlySet<string>): boolean => !!o.pedra || !fora.has(chaveDoTronco(o.x, o.z)),
};
/** Este ponto fica em cima do tronco que estava ali? */
export const emCimaDe = (f: FormaCaida, x: number, z: number, folga: number): boolean => pertoDoEixo(f, x, z).d <= f.raio + folga;
