/**
 * MA4c: a peça convexa de rocha de aresta gasta na malha: a face plana leva um
 * tom, e a quina, uma tira clara com a normal que passa de uma face à outra
 * (`rocha_gasta`). É de peças que se fazem as rochas de `pedra_malha` e de
 * `pedra_unica`. Puro.
 */
import { clamp01 } from './rng';
import { facesDoPoliedro, normalGasta, pecaGasta, type Plano } from './rocha_gasta';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

/** `v` em trios, `c` uma cor por vértice, frente horária vista de fora, a convenção que `makeGeometry` inverte. */
export interface MalhaPedra { v: number[]; c: string[]; tri: number; n?: number[] }

/** O poliedro da interseção dos planos, em triângulos: cada face é um leque. */
export function poliedro(planos: readonly Plano[], tri: (a: V3, b: V3, c: V3, n: V3, i: number) => void, faces = facesDoPoliedro(planos)): void {
  faces.forEach((face, i) => {
    for (let j = 1; j + 1 < face.length; j++) tri(face[0], face[j], face[j + 1], planos[i].n, i);
  });
}

/** O tom de cada camada da rocha em camadas e o do granito: multiplica a cor do paredão (1, a mesma). */
export const GRANITO = 1;
export const CAMADAS = [1, 0.86, 1.1, 0.93] as const;
/** O tom da soleira e das pedras da queda, sempre molhadas. */
export const MOLHADA = 0.72;
/** O cinza linear que vale tom 1 na cor do vértice (sobra folga para clarear). */
export const TOM_MEDIO = 0.5;
/** A aresta gasta: a largura (u) dela em cada rocha e quanto clareia, virada para cima, ou escurece, para baixo. */
export const GASTO = [0.045, 0.03] as const;
const CLAREIA = 0.28;
const ESCURECE = 0.4;

export function cinza(tom: number): string {
  const l = clamp01(tom * TOM_MEDIO), s = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  const h = Math.round(s * 255).toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

/** O que nunca se vê: a aresta que aponta para baixo do rochedo ou para dentro da parede, e a face que fica toda `enterrada`. */
export interface Escondida { aresta: (n: V3) => boolean; enterrada: (p: V3) => boolean }
export const NADA_ESCONDIDO: Escondida = { aresta: () => false, enterrada: () => false };
/** Na pedra miúda ninguém vê a quina gasta. */
export const SO_FACES: Escondida = { aresta: () => false, enterrada: () => false };
/** A altura, na malha, abaixo da qual o rochedo não tem face: ali é sempre chão. */
export const FUNDO_DO_ROCHEDO = 0.3;
/** Uma peça convexa de rocha grande: `planos` no espaço dela, levados por `leva` (afim); as arestas saem gastas. */
export function porPeca(out: MalhaPedra, planos: readonly Plano[], leva: (p: V3) => V3, tom: number, gasto: number, some = NADA_ESCONDIDO): void {
  const o = leva([0, 0, 0]), [ex, ey, ez] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((e) => sub(leva(e), o));
  // O chanfro é medido na peça já esticada: na direção mais fina ele não a come.
  const g = Math.min(0.1, gasto / Math.min(Math.hypot(...ex), Math.hypot(...ey), Math.hypot(...ez)));
  const [cx, cy, cz] = [cruz(ey, ez), cruz(ez, ex), cruz(ex, ey)], vira = ponto(ex, cx) < 0 ? -1 : 1;
  const levaNormal = (n: V3): V3 => mul(unit(soma(soma(mul(cx, n[0]), mul(cy, n[1])), mul(cz, n[2]))), vira);
  const gasta = pecaGasta(planos, g, (n) => !some.aresta(levaNormal(n)));
  poliedro(gasta.planos, (a, b, d, n, i) => {
    const pts = [a, b, d].map(leva) as [V3, V3, V3];
    if (pts.every(some.enterrada)) return;
    const nf = levaNormal(n), t = cruz(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    if (ponto(t, t) < 1e-12) return;
    const aresta = i >= planos.length, y = nf[1];
    const ns = aresta ? [a, b, d].map((p) => levaNormal(normalGasta(planos, p, g, n))) : [nf, nf, nf];
    const luz = (aresta ? (y > -0.15 ? 1 + CLAREIA : 1 - ESCURECE) : y > 0 ? 1 + 0.12 * y : 1 + ESCURECE * y) + 0.24 * (Math.abs((n[0] * 7.3 + n[2] * 3.1) % 1) - 0.5);
    const cor = cinza(tom * luz), ordem = ponto(t, nf) > 0 ? [0, 2, 1] : [0, 1, 2];
    for (const q of ordem) { out.v.push(...pts[q]); out.n!.push(...ns[q]); out.c.push(cor); }
    out.tri++;
  }, gasta.faces);
}
