/**
 * AS FORMAS DA MONTANHA DE PEDRA: uma biblioteca de blocos convexos, cada um
 * a interseção de semiespaços (`rocha_gasta.Plano`), que `montanha_pedra`
 * escala, gira, deita e enterra uns nos outros. O bloco responde a altura do
 * alto dele num ponto (o chão do jogo) e dá as faces, com a quina gasta, para a
 * malha: as duas saem dos mesmos planos. Puro.
 */
import type { Plano } from '../rocha_gasta';
import { type V3, ponto, soma, unit, mul, cruz } from '../v3';
import { hipot3 } from '../vec';
import { hash2 } from './ruido';

/**
 * Na escala 1 a forma tem meia largura 1 em x e z, o alto em y 0 e desce até
 * onde o bloco pedir. +z é a frente, que olha morro abaixo.
 */
interface Forma { planos: Plano[] }

const S = 93001;
/** Quantas formas de cada família. */
const DE_CADA = 5;
/** `coluna`: frente de duas ou três facetas e o alto partido em águas; `bloco`: a caixa de quinas cortadas; `matacao`: o que rolou, cheio de facetas. */
export type Familia = 'coluna' | 'bloco' | 'matacao';
export const FAMILIAS: readonly Familia[] = ['coluna', 'bloco', 'matacao'];

/** Um plano de normal `(x, y, z)` a `d` da origem. */
const plano = (x: number, y: number, z: number, d: number): Plano => { const l = Math.hypot(x, y, z); return { n: [x / l, y / l, z / l], d: d / l }; };

/** A forma `k` da família: cada número dá uma, sem fim (`pedra_unica`); a montanha usa as `FORMAS`. */
export function criarForma(familia: Familia, k: number): Forma {
  const h = (q: number): number => hash2(k, q, S + 100 * FAMILIAS.indexOf(familia)), sorte = (q: number, a: number, b: number): number => a + (b - a) * h(q);
  const lado = h(0) < 0.5 ? -1 : 1, planos: Plano[] = [];
  if (familia === 'coluna') {
    // A frente dobra-se numa aresta a prumo; os lados fecham para trás.
    const a = sorte(1, 0.18, 0.5), b = sorte(2, 0.25, 0.75), onde = sorte(3, -0.35, 0.35);
    planos.push(plano(Math.sin(a) * lado, sorte(4, 0, 0.12), Math.cos(a), 0.95 * Math.cos(a) + onde * Math.sin(a) * lado));
    planos.push(plano(-Math.sin(b) * lado, sorte(5, 0, 0.16), Math.cos(b), 0.95 * Math.cos(b) - onde * Math.sin(b) * lado));
    planos.push(plano(1, sorte(6, 0.02, 0.16), sorte(7, -0.25, 0.1), 0.95), plano(-1, sorte(8, 0.02, 0.16), sorte(9, -0.25, 0.1), 0.95));
    planos.push(plano(0, 0, -1, 1));
    // O alto: um tampo pequeno que cai para a frente e uma ou duas águas.
    planos.push(plano(sorte(10, -0.22, 0.22), 1, sorte(11, -0.05, 0.3), 0));
    planos.push(plano(lado * sorte(12, 0.7, 1.3), 1, sorte(13, 0, 0.6), sorte(14, 0.25, 0.65)));
    if (h(15) < 0.7) planos.push(plano(-lado * sorte(16, 0.3, 0.9), 1, sorte(17, 0.6, 1.4), sorte(18, 0.45, 0.8)));
  } else if (familia === 'bloco') {
    planos.push(plano(sorte(1, -0.15, 0.15), sorte(2, 0.02, 0.2), 1, 0.9), plano(sorte(3, -0.1, 0.1), 0, -1, 0.9));
    planos.push(plano(1, sorte(4, 0.02, 0.2), sorte(5, -0.15, 0.15), 1), plano(-1, sorte(6, 0.02, 0.2), sorte(7, -0.15, 0.15), 1));
    planos.push(plano(lado, sorte(8, 0, 0.25), sorte(9, 0.7, 1.3), sorte(10, 1.15, 1.45)));
    if (h(11) < 0.6) planos.push(plano(-lado, 0.1, sorte(12, 0.8, 1.6), sorte(13, 1.35, 1.7)));
    planos.push(plano(sorte(14, -0.16, 0.16), 1, sorte(15, -0.08, 0.2), 0));
    planos.push(plano(-lado * sorte(16, 0.5, 1.2), 1, sorte(17, 0.3, 1.1), sorte(18, 0.7, 1.05)));
  } else {
    // Em volta, cinco a sete lados que abrem para baixo; em cima, um tampo torto e três águas.
    const n = 5 + Math.floor(3 * h(1));
    for (let i = 0; i < n; i++) { const g = ((i + 0.45 * (h(20 + i) - 0.5)) * Math.PI * 2) / n; planos.push(plano(Math.cos(g), sorte(30 + i, 0.05, 0.42), Math.sin(g), sorte(40 + i, 0.78, 1))); }
    planos.push(plano(sorte(2, -0.3, 0.3), 1, sorte(3, -0.3, 0.3), 0));
    for (let i = 0; i < 3; i++) { const g = ((i + 0.6 * h(50 + i)) * Math.PI * 2) / 3 + h(4) * 6; planos.push(plano(Math.cos(g) * sorte(60 + i, 0.6, 1.3), 1, Math.sin(g) * sorte(63 + i, 0.6, 1.3), sorte(66 + i, 0.3, 0.7))); }
  }
  return { planos };
}

export const FORMAS: Readonly<Record<Familia, readonly Forma[]>> = Object.fromEntries(FAMILIAS.map((f) => [f, Array.from({ length: DE_CADA }, (_, k) => criarForma(f, k))])) as unknown as Record<Familia, Forma[]>;

export interface Pose {
  /** O meio do alto. */
  x: number; y: number; z: number;
  /** Para onde a frente olha (unitário). */
  dx: number; dz: number;
  /** O quanto (rad) o bloco deita para trás e tomba para o lado. */
  deita: number; tomba: number;
  /** Meia largura, meia fundura, a escala do alto e o quanto desce (u). */
  largo: number; fundo: number; alto: number; desce: number;
}

/** Os planos da forma no mundo. */
export function planosDoBloco(f: Forma, p: Pose): Plano[] {
  const cd = Math.cos(p.deita), sd = Math.sin(p.deita), ct = Math.cos(p.tomba), st = Math.sin(p.tomba);
  // Os eixos da forma no mundo: o alto deita para trás e tomba para o lado.
  const lado: V3 = [p.dz, 0, -p.dx], cima: V3 = [-p.dx * sd, cd, -p.dz * sd], frente: V3 = [p.dx * cd, sd, p.dz * cd];
  const ex = soma(mul(lado, ct), mul(cima, st)), ey = soma(mul(cima, ct), mul(lado, -st)), o: V3 = [p.x, p.y, p.z];
  const leva = (n: V3, d: number, a: number, b: number, c: number): Plano => {
    const v = soma(soma(mul(ex, n[0] / a), mul(ey, n[1] / b)), mul(frente, n[2] / c)), l = hipot3(v[0], v[1], v[2]), u = mul(v, 1 / l);
    return { n: u, d: d / l + ponto(u, o) };
  };
  return [...f.planos.map((q) => leva(q.n, q.d, p.largo, p.alto, p.fundo)), leva([0, -1, 0], p.desce, 1, 1, 1)];
}

/** A altura do alto do bloco em `(x, z)`; `-Infinity` fora dele. */
export function altoDoBloco(planos: readonly Plano[], x: number, z: number): number {
  let teto = Infinity, piso = -Infinity;
  for (const { n, d } of planos) {
    const falta = d - n[0] * x - n[2] * z;
    if (n[1] > 1e-3) teto = Math.min(teto, falta / n[1]);
    else if (n[1] < -1e-3) piso = Math.max(piso, falta / n[1]);
    else if (falta < 0) return -Infinity;
  }
  return teto > piso ? teto : -Infinity;
}

/** Quanto (u) o fundo do bloco fica abaixo do chão, e as vezes em que se tenta. */
const ENTERRADO = 0.15;
const VEZES = 4;
/**
 * Os planos do bloco e até onde (u, na horizontal) ele vai do meio do alto. Desce
 * a pose até o fundo entrar no chão em todos os cantos; com `endireita`, o que
 * o pé levava para longe dele fica mais a prumo.
 */
export function assentar(f: Forma, p: Pose, chao: (x: number, z: number) => number, endireita = true): { planos: Plano[]; alcance: number } {
  for (let t = 0; ; t++) {
    const planos = planosDoBloco(f, p), meio: V3 = [p.x, p.y - p.desce / 2, p.z];
    let falta = 0;
    for (let j = 0, n = cortarFace(planos, planos.length - 1, meio, 24); j < n; j++) falta = Math.max(falta, face[4 * j + 1] - chao(face[4 * j], face[4 * j + 2]) + ENTERRADO);
    if (falta <= 0 || t === VEZES) {
      let longe = 0;
      for (let i = 0; i < planos.length; i++) for (let j = 0, n = cortarFace(planos, i, meio, 24); j < n; j++) longe = Math.max(longe, (face[4 * j] - p.x) ** 2 + (face[4 * j + 2] - p.z) ** 2);
      return { planos, alcance: Math.sqrt(longe) };
    }
    p.desce += falta;
    if (endireita) p.deita *= 0.6;
  }
}

/** O quanto (u) o ponto está dentro do bloco; negativo fora. A conta para quando já não passa de `piso`. */
export function dentroDoBloco(planos: readonly Plano[], p: V3, piso = -Infinity): number {
  let q = Infinity;
  for (let i = 0; i < planos.length && q > piso; i++) {
    const { n, d } = planos[i], falta = d - n[0] * p[0] - n[1] * p[1] - n[2] * p[2];
    if (falta < q) q = falta;
  }
  return q;
}

/** Um canto de uma face, com a face do outro lado da aresta que sai dele. */
interface Canto { p: V3; viz: number }

/** De que lado do plano (positivo: fora) está cada canto da face que se corta; e a face que se corta e a que sai do corte: `x, y, z` e o vizinho de cada canto. */
const fora = new Float64Array(64);
let face = new Float64Array(256), cortada = new Float64Array(256);

/** Põe em `face` a face do plano `i`, com o vizinho de cada aresta, e devolve quantos cantos ela tem; 0 se os outros planos a tiram toda. O quadrado de partida tem `lado` u e centro em `o`. */
function cortarFace(planos: readonly Plano[], i: number, o: V3, lado: number): number {
  const { n, d } = planos[i], u = unit(cruz(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cruz(n, u), m = soma(o, mul(n, d - ponto(n, o)));
  let q = 4;
  for (let j = 0; j < 4; j++) {
    const a = (j === 0 || j === 3 ? 1 : -1) * lado, b = (j < 2 ? 1 : -1) * lado;
    for (let e = 0; e < 3; e++) face[4 * j + e] = m[e] + (u[e] * a + w[e] * b);
    face[4 * j + 3] = -1;
  }
  for (let k = 0; k < planos.length && q; k++) {
    if (k === i) continue;
    const { n: [a, b, c], d: e } = planos[k];
    let corta = false;
    for (let j = 0; j < q; j++) if ((fora[j] = a * face[4 * j] + b * face[4 * j + 1] + c * face[4 * j + 2] - e) > 0) corta = true;
    if (!corta) continue;
    let s = 0;
    for (let j = 0; j < q; j++) {
      const l = (j + 1) % q, x = face[4 * j], y = face[4 * j + 1], z = face[4 * j + 2];
      if (fora[j] <= 0) { cortada[s++] = x; cortada[s++] = y; cortada[s++] = z; cortada[s++] = face[4 * j + 3]; }
      if (fora[j] > 0 !== fora[l] > 0) {
        const t = fora[j] / (fora[j] - fora[l]);
        cortada[s++] = x + (face[4 * l] - x) * t;
        cortada[s++] = y + (face[4 * l + 1] - y) * t;
        cortada[s++] = z + (face[4 * l + 2] - z) * t;
        cortada[s++] = fora[j] <= 0 ? k : face[4 * j + 3];
      }
    }
    [face, cortada] = [cortada, face];
    q = s / 4;
  }
  // Sai o canto colado no seguinte.
  let ficam = 0;
  for (let j = 0; j < q; j++) {
    const l = (j + 1) % q;
    if (!(hipot3(face[4 * l] - face[4 * j], face[4 * l + 1] - face[4 * j + 1], face[4 * l + 2] - face[4 * j + 2]) > 1e-4)) continue;
    for (let e = 0; e < 4; e++) cortada[4 * ficam + e] = face[4 * j + e];
    ficam++;
  }
  [face, cortada] = [cortada, face];
  return ficam > 2 ? ficam : 0;
}

/** As faces do bloco, uma por plano. */
export const facesDoBloco = (planos: readonly Plano[], o: V3, lado: number): Canto[][] => planos.map((_, i) => {
  const n = cortarFace(planos, i, o, lado);
  return Array.from({ length: n }, (_, j) => ({ p: [face[4 * j], face[4 * j + 1], face[4 * j + 2]] as V3, viz: face[4 * j + 3] }));
});
