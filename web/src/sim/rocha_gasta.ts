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
  return planos.map((_, i) => cortar(quadrado(planos[i]), planos, 0, i));
}

/** Um quadrado grande no plano da face. */
function quadrado({ n, d }: Plano): V3[] {
  const u = unit(cruz(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cruz(n, u), o = mul(n, d);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => soma(o, soma(mul(u, a * 9), mul(w, b * 9))));
}

const fora: number[] = [];
/** A face cortada pelos `planos` a partir de `de`, menos o `i`, que é o dela. */
function cortar(inteira: V3[], planos: readonly Plano[], de: number, i: number): V3[] {
  let face = inteira, cx = 0, cy = 0, cz = 0, raio = 0;
  // A esfera em volta da face: o plano que não a toca, o caso comum, sai com uma conta só.
  const cercar = (): void => {
    cx = cy = cz = raio = 0;
    for (const p of face) { cx += p[0] / face.length; cy += p[1] / face.length; cz += p[2] / face.length; }
    for (const p of face) raio = Math.max(raio, (p[0] - cx) ** 2 + (p[1] - cy) ** 2 + (p[2] - cz) ** 2);
    raio = Math.sqrt(raio) + 1e-9;
  };
  cercar();
  for (let k = de; k < planos.length && face.length; k++) {
    if (k === i) continue;
    const q = planos[k], n = q.n, nx = n[0], ny = n[1], nz = n[2];
    if (cx * nx + cy * ny + cz * nz + raio <= q.d) continue;
    let corta = false;
    for (let j = 0; j < face.length; j++) {
      const p = face[j];
      if ((fora[j] = p[0] * nx + p[1] * ny + p[2] * nz - q.d) > 0) corta = true;
    }
    if (!corta) continue;
    const nova: V3[] = [];
    for (let j = 0; j < face.length; j++) {
      const l = (j + 1) % face.length;
      if (fora[j] <= 0) nova.push(face[j]);
      if (fora[j] > 0 !== fora[l] > 0) nova.push(soma(face[j], mul(sub(face[l], face[j]), fora[j] / (fora[j] - fora[l]))));
    }
    face = nova;
    cercar();
  }
  return face;
}

/** Quanto (u) um ponto pode fugir do plano e ainda ser dele. */
const NO_PLANO = 1e-5;

/** Os planos com um chanfro de largura `gasto` em cada aresta convexa que `vista` aceita, pela direção para onde ela aponta. */
export function chanfrar(planos: readonly Plano[], gasto: number, vista: (n: V3) => boolean = () => true): Plano[] {
  return pecaGasta(planos, gasto, vista).planos;
}

/** Os planos já com os chanfros (`chanfrar`) e a face de cada um: a da peça só perde a beira, e o chanfro nasce entre as duas faces dele. */
export function pecaGasta(planos: readonly Plano[], gasto: number, vista: (n: V3) => boolean): { planos: Plano[]; faces: V3[][] } {
  const faces = facesDoPoliedro(planos), out = [...planos], donos: [number, number][] = [];
  for (let i = 0; i < planos.length; i++) for (let k = i + 1; k < planos.length; k++) {
    const q = planos[k], junto = faces[i].filter((p) => Math.abs(ponto(q.n, p) - q.d) < NO_PLANO);
    if (junto.length < 2 || !faces[k].length) continue;
    const s = soma(planos[i].n, q.n), l = Math.hypot(...s);
    // Aresta aberta (quase o mesmo plano) não precisa: a normal já emenda.
    if (l > 1.93 || l < 0.2 || !vista(mul(s, 1 / l))) continue;
    out.push({ n: mul(s, 1 / l), d: (planos[i].d + q.d) / l - gasto });
    donos.push([i, k]);
  }
  const base = planos.length;
  return { planos: out, faces: out.map((p, i) => {
    if (i < base) return cortar(faces[i], out, base, i);
    const [a, b] = donos[i - base];
    return cortar(cortar(quadrado(p), [planos[a], planos[b]], 0, -1), out, 0, i);
  }) };
}

/** A normal num vértice do chanfro virado para `chanfro`: a da face de origem em que ele está (de duas, a mais parecida); na quina, a mistura das mais perto. A face de costas para o chanfro (a do outro lado de uma lasca fina) não conta. */
export function normalGasta(planos: readonly Plano[], p: V3, gasto: number, chanfro: V3): V3 {
  let x = 0, y = 0, z = 0, melhor = 0, face: V3 | null = null;
  for (let i = 0; i < planos.length; i++) {
    const { n: m, d } = planos[i], lado = m[0] * chanfro[0] + m[1] * chanfro[1] + m[2] * chanfro[2];
    if (lado < 0.05) continue;
    const falta = d - (m[0] * p[0] + m[1] * p[1] + m[2] * p[2]);
    if (falta < NO_PLANO && lado > melhor) { face = m; melhor = lado; }
    const peso = Math.max(0, 1 - falta / (3 * gasto)) ** 2;
    if (peso) { x += m[0] * peso; y += m[1] * peso; z += m[2] * peso; }
  }
  const n: V3 = [x, y, z];
  return face ?? (ponto(n, n) > 0 ? unit(n) : chanfro);
}
