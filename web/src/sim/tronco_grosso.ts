/**
 * TRONCO DAS F1 NA MEDIDA (T1, 2026-12-14) — as árvores F1 da oficina têm o
 * tronco fino (carvalho de 5 u com ~11 cm de diâmetro): o tronco caído do
 * chão lia maior que qualquer árvore viva. Aqui o pé do tronco engrossa por
 * regra, ao carregar o asset (o `flora_f1.json` congelado não muda): cada
 * vértice abaixo de `yc` (a base da copa × `ENGROSSA_ATE`) se afasta do eixo
 * `(G − 1) · s · min(r, MIOLO_TRONCO)`, `s` indo de 1 no chão a 0 em `yc`
 * (suave): o miolo fica G vezes mais grosso e a raiz aberta só acompanha. Acima
 * disso — a copa, os galhos altos, as âncoras dos frutos — nada muda.
 *
 * Puro (sem `three`): o plano, o Worker e os testes leem o mesmo número.
 */

import { smoothstep } from './rng';

/** Quanto o pé do tronco engrossa (G) por espécie F1; ausente = 1. */
export const ENGROSSA_TRONCO: Readonly<Record<string, number>> = {
  Carvalho: 2.0,
  Castanheiro: 2.0,
  Macieira: 1.6,
  Cerejeira: 1.6,
  Pereira: 1.6,
  // A mata antiga (`flora.json`) também tinha o tronco fino (~17 cm).
  Mata: 1.5,
};
/** Até que fração da base da copa o tronco engrossa. */
export const ENGROSSA_ATE = 0.85;
/** Raio do miolo do tronco (unidades da malha): o que passa disso (raízes, galhos) só se desloca. */
export const MIOLO_TRONCO = 0.16;

interface MalhaV {
  v: number[];
  /** O menor Y da copa resumida (fim das copas de reserva: a copa clássica vai sem vértices). */
  y0?: number;
}

/** A malha de tronco com o pé engrossado (cópia; `yc` em unidades da malha). */
export function engrossarTronco<M extends MalhaV>(m: M, fator: number, yc: number): M {
  if (!(fator > 1) || !(yc > 0)) return m;
  const v = m.v.slice();
  for (let i = 0; i < v.length; i += 3) {
    const s = 1 - smoothstep(0, 1, v[i + 1] / yc);
    if (s <= 0) continue;
    // Só o miolo engrossa: o ponto anda para fora (fator − 1) × min(r, miolo),
    // então a raiz aberta do pé se afasta junto, sem esticar o dobro.
    const r = Math.hypot(v[i], v[i + 2]);
    if (!(r > 1e-6)) continue;
    const k = (r + (fator - 1) * s * Math.min(r, MIOLO_TRONCO)) / r;
    v[i] *= k;
    v[i + 2] *= k;
  }
  return { ...m, v };
}

/**
 * As malhas com o tronco engrossado (as F1 e a mata antiga, pela tabela): `Troncos_<Espécie>_<n>` usa a base
 * da copa pareada `Folhas_<Espécie>_<n>` (o menor Y dela).
 */
export function engrossarTroncosF1<M extends MalhaV>(meshes: Record<string, M>): Record<string, M> {
  const out: Record<string, M> = { ...meshes };
  for (const nome of Object.keys(meshes)) {
    const m = /^Troncos_([A-Za-z]+)_(\d+)$/.exec(nome);
    if (!m) continue;
    const fator = ENGROSSA_TRONCO[m[1]];
    const copa = meshes[`Folhas_${m[1]}_${m[2]}`];
    if (!fator || !copa) continue;
    let y0 = copa.y0 ?? Infinity;
    for (let i = 1; i < copa.v.length; i += 3) y0 = Math.min(y0, copa.v[i]);
    out[nome] = engrossarTronco(meshes[nome], fator, y0 * ENGROSSA_ATE);
  }
  return out;
}

/**
 * PÉ ENTERRADO (B20, L10, print do operador) — com o pé engrossado, a raiz
 * aberta da base ficava toda acima do chão. A árvore desce no chão uma fração
 * (`ENTERRA_PE`) da altura do pé da malha: a raiz some em parte e a base
 * alargada continua visível. A altura do pé é medida na malha (puro): a
 * primeira altura em que o maior raio do corte horizontal cai a
 * `PE_ESTREITA` do raio no chão. Malha sem pé aberto (conífera)
 * usa `PE_SEM_RAIZ`.
 */
export const ENTERRA_PE = 0.5;
export const PE_ESTREITA = 0.55;
export const PE_SEM_RAIZ = 0.16;
const PE_MAX = 1.0;

/** Os pontos (x, z) dos lados dos triângulos que cruzam a altura `y`. */
export function pontosNoCorte(v: ArrayLike<number>, y: number, ver: (x: number, z: number) => void): void {
  for (let t = 0; t + 8 < v.length; t += 9) {
    for (let e = 0; e < 3; e++) {
      const a = t + e * 3, b = t + ((e + 1) % 3) * 3;
      const ya = v[a + 1], yb = v[b + 1];
      if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
      const f = (y - ya) / (yb - ya);
      const x = v[a] + (v[b] - v[a]) * f, z = v[a + 2] + (v[b + 2] - v[a + 2]) * f;
      ver(x, z);
    }
  }
}

/** Maior raio dos lados dos triângulos que cruzam a altura `y`. */
function raioNoCorte(v: ArrayLike<number>, y: number): number {
  let r = 0;
  pontosNoCorte(v, y, (x, z) => { r = Math.max(r, Math.hypot(x, z)); });
  return r;
}

/** Altura do pé (unidades da malha) e raio da raiz no chão. */
export function peDaMalha(v: ArrayLike<number>): { altura: number; raio: number } {
  const raio = raioNoCorte(v, 0.02);
  if (!(raio > 0)) return { altura: PE_SEM_RAIZ, raio: 0 };
  for (let y = 0.05; y <= PE_MAX + 1e-9; y += 0.05) {
    if (raioNoCorte(v, y) <= PE_ESTREITA * raio) return { altura: Math.max(PE_SEM_RAIZ, y), raio };
  }
  return { altura: PE_SEM_RAIZ, raio };
}

/**
 * A CASCA DO FUSTE (B62): onde está a superfície desenhada do tronco, para o
 * esquilo subir nela. Um anel a cada altura de `alturaDoAnel`: o
 * centro do corte (o fuste não é reto) e o raio em `CASCA_LADOS` rumos. A
 * árvore de vários pés (a arvoreta) dá um pé só, seguido de cima a baixo: no
 * meio deles não há casca.
 */
const CASCA_LADOS = 32;
const POR_ANEL = 2 + CASCA_LADOS;
/** Os anéis (unidades da malha): juntos até onde as raízes abrem, folgados no fuste liso. */
const ANEIS_PE = 20, PASSO_PE = 0.05, PASSO_FUSTE = 0.2;
/** Diferença de raio (unidades da malha) entre dois rumos vizinhos que já é outra peça do tronco. */
const QUINA = 0.04;
const alturaDoAnel = (k: number): number => Math.min(k, ANEIS_PE) * PASSO_PE + Math.max(0, k - ANEIS_PE) * PASSO_FUSTE;
/** O anel (com fração) da altura `y`. */
const anelDaAltura = (y: number): number => {
  const pe = ANEIS_PE * PASSO_PE;
  return y <= pe ? y / PASSO_PE : ANEIS_PE + (y - pe) / PASSO_FUSTE;
};

/** Um contorno fechado do corte: os lados (`ax, az, bx, bz`), o centro e o comprimento. */
interface Contorno { lados: number[]; cx: number; cz: number; total: number }

/** Os contornos do corte horizontal da malha na altura `y`. */
function contornosDoCorte(v: ArrayLike<number>, y: number): Contorno[] {
  const pais: number[] = [];
  const raiz = (i: number): number => (pais[i] === i ? i : (pais[i] = raiz(pais[i])));
  const pontos = new Map<number, number>();
  /** O contorno em que a ponta está: as pontas iguais de dois lados os juntam. */
  const daPonta = (x: number, z: number): number => {
    const k = Math.round(x * 1e4) * 1e7 + Math.round(z * 1e4);
    let i = pontos.get(k);
    if (i === undefined) pontos.set(k, (i = pais.push(pais.length) - 1));
    return i;
  };
  const lados: { i: number; p: number[] }[] = [];
  for (let t = 0; t + 8 < v.length; t += 9) {
    const p: number[] = [];
    for (let e = 0; e < 3; e++) {
      const a = t + e * 3, b = t + ((e + 1) % 3) * 3;
      const ya = v[a + 1] - y, yb = v[b + 1] - y;
      if (ya > 0 === yb > 0) continue;
      const f = ya / (ya - yb);
      p.push(v[a] + (v[b] - v[a]) * f, v[a + 2] + (v[b + 2] - v[a + 2]) * f);
    }
    if (p.length < 4) continue;
    const i = daPonta(p[0], p[1]);
    pais[raiz(i)] = raiz(daPonta(p[2], p[3]));
    lados.push({ i, p });
  }
  const porRaiz = new Map<number, Contorno>();
  for (const { i, p } of lados) {
    const r = raiz(i);
    let c = porRaiz.get(r);
    if (!c) porRaiz.set(r, (c = { lados: [], cx: 0, cz: 0, total: 0 }));
    const l = Math.hypot(p[2] - p[0], p[3] - p[1]);
    c.cx += (l * (p[0] + p[2])) / 2;
    c.cz += (l * (p[1] + p[3])) / 2;
    c.total += l;
    c.lados.push(p[0], p[1], p[2], p[3]);
  }
  const out = [...porRaiz.values()].filter((c) => c.total > 0);
  for (const c of out) {
    c.cx /= c.total;
    c.cz /= c.total;
  }
  return out;
}

/** Até onde o raio que sai de `(ox, oz)` no rumo `(ux, uz)` vai no contorno, e quantos lados ele cruza. */
function raioNoContorno(lados: readonly number[], ox: number, oz: number, ux: number, uz: number): { longe: number; cruza: number } {
  let longe = 0, cruza = 0;
  for (let i = 0; i < lados.length; i += 4) {
    const ax = lados[i] - ox, az = lados[i + 1] - oz, bx = lados[i + 2] - ox, bz = lados[i + 3] - oz;
    const la = ux * az - uz * ax, lb = ux * bz - uz * bx;
    if (la > 0 === lb > 0) continue;
    const f = la / (la - lb);
    const r = ux * (ax + (bx - ax) * f) + uz * (az + (bz - az) * f);
    if (r <= 0) continue;
    cruza++;
    longe = Math.max(longe, r);
  }
  return { longe, cruza };
}
const dentro = (c: Contorno, x: number, z: number): boolean => raioNoContorno(c.lados, x, z, 1, 0).cruza % 2 === 1;

/** Os anéis do chão da malha até `ate`, um atrás do outro: `cx, cz, raio…`. */
export function cascaDaMalha(v: ArrayLike<number>, ate: number): Float32Array {
  const n = Math.max(2, Math.ceil(anelDaAltura(ate)) + 1);
  // Só os triângulos que algum anel corta: os galhos de cima ficam de fora.
  const baixos: number[] = [];
  for (let t = 0; t + 8 < v.length; t += 9) {
    if (Math.min(v[t + 1], v[t + 4], v[t + 7]) > alturaDoAnel(n - 1)) continue;
    for (let i = t; i < t + 9; i++) baixos.push(v[i]);
  }
  const out = new Float32Array(n * POR_ANEL);
  let fuste: Contorno | null = null;
  for (let k = n - 1; k >= 0; k--) {
    const o = k * POR_ANEL;
    // Um fio acima da altura redonda: o vértice bem no corte não conta duas vezes.
    const cortes = contornosDoCorte(baixos, alturaDoAnel(k) + 1e-4);
    if (!cortes.length) {
      if (k < n - 1) out.copyWithin(o, o + POR_ANEL, o + 2 * POR_ANEL);
      continue;
    }
    const acima: Contorno | null = fuste;
    // Em cima, o maior; daí para baixo, o que continua o de cima.
    const distancia = (c: Contorno): number => (acima ? Math.hypot(c.cx - acima.cx, c.cz - acima.cz) : -c.total);
    const atual = cortes.reduce((a, b) => (distancia(b) < distancia(a) ? b : a));
    fuste = atual;
    out[o] = atual.cx;
    out[o + 1] = atual.cz;
    for (let q = 0; q < CASCA_LADOS; q++) {
      const a = (q * 2 * Math.PI) / CASCA_LADOS;
      const ux = Math.cos(a), uz = Math.sin(a);
      const sai = (c: Contorno): number => raioNoContorno(c.lados, atual.cx, atual.cz, ux, uz).longe;
      // A raiz e o galho são contornos à parte que entram no fuste: onde a casca
      // dele fica dentro de um, passa por fora; se há ar no meio, para na dele.
      let r = sai(atual);
      for (let v = 0; v < 4 && r > 0; v++) {
        const x = atual.cx + ux * (r + 1e-3), z = atual.cz + uz * (r + 1e-3);
        const outro = cortes.find((c) => c !== atual && dentro(c, x, z) && sai(c) > r + 1e-3);
        if (!outro) break;
        r = sai(outro);
      }
      out[o + 2 + q] = r;
    }
  }
  // Malha aberta (o pé embaixo, o galho em cima): sem casca naquele rumo, vale a do anel vizinho.
  const vizinho = (k: number, q: number, passo: number): number => {
    let r = 0;
    for (let j = k + passo; j >= 0 && j < n && !(r > 0); j += passo) r = out[j * POR_ANEL + 2 + q];
    return r;
  };
  for (let k = n - 1; k >= 0; k--) {
    for (let q = 0; q < CASCA_LADOS; q++) {
      const i = k * POR_ANEL + 2 + q;
      if (!(out[i] > 0)) out[i] = vizinho(k, q, 1) || vizinho(k, q, -1);
    }
  }
  return out;
}

/** O ponto da casca (x, z da malha) na altura `y`, no rumo `(ux, uz)` a partir do centro do fuste. */
export function pontoDaCasca(casca: Float32Array, y: number, ux: number, uz: number): [number, number] {
  const n = casca.length / POR_ANEL;
  const fy = Math.min(n - 1, Math.max(0, anelDaAltura(y)));
  const k0 = Math.min(n - 2, Math.floor(fy)), ty = fy - k0;
  const volta = Math.atan2(uz, ux) / (2 * Math.PI);
  const fq = (volta - Math.floor(volta)) * CASCA_LADOS;
  const q0 = Math.floor(fq) % CASCA_LADOS, q1 = (q0 + 1) % CASCA_LADOS, tq = fq - Math.floor(fq);
  const anel = (k: number, j: number): number => casca[k * POR_ANEL + j];
  // Na quina de uma raiz ou de um galho, o rumo mais perto: a média dos dois cairia no ar.
  const raio = (k: number): number => {
    const a = anel(k, 2 + q0), b = anel(k, 2 + q1);
    if (Math.abs(a - b) > QUINA) return tq < 0.5 ? a : b;
    return a * (1 - tq) + b * tq;
  };
  const mistura = (a: number, b: number): number => a * (1 - ty) + b * ty;
  const r = mistura(raio(k0), raio(k0 + 1));
  return [mistura(anel(k0, 0), anel(k0 + 1, 0)) + ux * r, mistura(anel(k0, 1), anel(k0 + 1, 1)) + uz * r];
}

/**
 * ENCAIXE DA COPA (T2b) — onde o fuste termina e os galhos abrem: a primeira
 * altura acima do pé em que o maior raio do corte horizontal passa de
 * `ENCAIXE_ABRE` × o raio mais estreito do fuste abaixo dela. A árvore da
 * beira curva só até aqui (ou até a base da copa, o que for mais alto:
 * `sim/flora_plano`); acima, tronco e copa ficam de pé. Sem abertura, o topo.
 * `pe`: a altura do pé, de quem já mediu a malha (`peDaMalha`).
 */
export const ENCAIXE_ABRE = 1.4;

export function encaixeDaMalha(v: ArrayLike<number>, pe = peDaMalha(v).altura): number {
  let y1 = -Infinity;
  for (let i = 1; i < v.length; i += 3) y1 = Math.max(y1, v[i]);
  if (!Number.isFinite(y1)) return 0;
  let estreito = Infinity;
  for (let y = pe; y <= y1; y += 0.05) {
    const r = raioNoCorte(v, y);
    if (!(r > 0)) continue;
    if (r > ENCAIXE_ABRE * estreito) return y;
    estreito = Math.min(estreito, r);
  }
  return y1;
}
