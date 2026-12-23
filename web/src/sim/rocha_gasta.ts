/**
 * MA4c: a peça de rocha de aresta gasta. Um poliedro convexo (`Plano[]`) ganha
 * um chanfro em cada aresta de verdade; a face segue plana e o chanfro leva a
 * normal de uma face à outra, então a quina lê redonda com poucos triângulos.
 * Puro.
 */
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

/** Um semiespaço: `n · p ≤ d`. */
export interface Plano { n: V3; d: number }

/** As faces do poliedro (interseção dos planos), uma por plano; vazia, a do plano que não o toca. */
export function facesDoPoliedro(planos: readonly Plano[]): V3[][] {
  return planos.map(({ n, d }, i) => {
    // Um quadrado grande no plano da face, cortado por todos os outros.
    const u = unit(cruz(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cruz(n, u);
    const o = mul(n, d);
    let face: V3[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => soma(o, soma(mul(u, a * 9), mul(w, b * 9))));
    for (let k = 0; k < planos.length && face.length; k++) {
      if (k === i) continue;
      const q = planos[k], fora = face.map((p) => ponto(q.n, p) - q.d);
      const nova: V3[] = [];
      for (let j = 0; j < face.length; j++) {
        const l = (j + 1) % face.length;
        if (fora[j] <= 0) nova.push(face[j]);
        if (fora[j] > 0 !== fora[l] > 0) nova.push(soma(face[j], mul(sub(face[l], face[j]), fora[j] / (fora[j] - fora[l]))));
      }
      face = nova;
    }
    return face;
  });
}

/** Quanto (u) um ponto pode fugir do plano e ainda ser dele. */
const NO_PLANO = 1e-5;

/** Os planos com um chanfro de largura `gasto` em cada aresta convexa que `vista` aceita, pela direção para onde ela aponta. */
export function chanfrar(planos: readonly Plano[], gasto: number, vista: (n: V3) => boolean = () => true): Plano[] {
  const faces = facesDoPoliedro(planos), out = [...planos];
  for (let i = 0; i < planos.length; i++) for (let k = i + 1; k < planos.length; k++) {
    const q = planos[k], junto = faces[i].filter((p) => Math.abs(ponto(q.n, p) - q.d) < NO_PLANO);
    if (junto.length < 2 || !faces[k].length) continue;
    const s = soma(planos[i].n, q.n), l = Math.hypot(...s);
    // Aresta aberta (quase o mesmo plano) não precisa: a normal já emenda.
    if (l > 1.93 || l < 0.2 || !vista(mul(s, 1 / l))) continue;
    out.push({ n: mul(s, 1 / l), d: (planos[i].d + q.d) / l - gasto });
  }
  return out;
}

/** A normal num vértice do chanfro virado para `chanfro`: a da face de origem em que ele está (de duas, a mais parecida); na quina, a mistura das mais perto. A face de costas para o chanfro (a do outro lado de uma lasca fina) não conta. */
export function normalGasta(planos: readonly Plano[], p: V3, gasto: number, chanfro: V3): V3 {
  let n: V3 = [0, 0, 0], face: V3 | null = null;
  for (const q of planos) {
    if (ponto(q.n, chanfro) < 0.05) continue;
    const falta = q.d - ponto(q.n, p);
    if (falta < NO_PLANO && (!face || ponto(q.n, chanfro) > ponto(face, chanfro))) face = q.n;
    n = soma(n, mul(q.n, Math.max(0, 1 - falta / (3 * gasto)) ** 2));
  }
  return face ?? (ponto(n, n) > 0 ? unit(n) : chanfro);
}
