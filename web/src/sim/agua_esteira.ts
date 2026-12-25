/**
 * OBSTÁCULOS NA ÁGUA — lógica pura, sem `three`, DOM nem sorteio.
 *
 * A pedra e o tronco como cápsula (raiz → ponta) com a correnteza amostrada
 * uma vez por objeto (`correntezaNoObstaculo`), a seção da pedra na linha d'água
 * (`secaoPedra`; a do tronco está em `sim/agua_corte`) e os pontos dos botões
 * de teste (pedra, tronco e nado). O desenho é o de `agua_correnteza`.
 */
import { smoothstep } from './rng';

/**
 * Uma cápsula na água: segmento (ax, az) → (bx, bz) de raio `r`. O tronco
 * cortado afina até `rb` na ponta b, e a marca que ele deixa na água vai de
 * `ma` a `mb` (0..1; onde ele afunda, some). Ausentes: `r`, 1 e 1.
 */
export interface Capsula {
  ax: number; az: number; bx: number; bz: number; r: number;
  rb?: number; ma?: number; mb?: number;
}

/** Correnteza no objeto: direção unitária (fx, fz) e velocidade (u/s). */
export interface Correnteza {
  fx: number; fz: number; v: number;
}

/**
 * Amostra a correnteza num obstáculo: a mais rápida entre o centro, os pontos
 * ao longo do tronco e uma volta em torno da pedra (a pedra da beira tem a
 * velocidade zero do N2 no centro; o lado do rio é o que corre).
 */
export function correntezaNoObstaculo(
  c: Capsula, fluxoEm: (x: number, z: number) => readonly number[] | null,
): Correnteza {
  const pts: [number, number][] = [];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) pts.push([c.ax + (c.bx - c.ax) * t, c.az + (c.bz - c.az) * t]);
  const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) pts.push([mx + dx * c.r * 1.4, mz + dz * c.r * 1.4]);
  let melhor: Correnteza = { fx: 0, fz: 0, v: 0 };
  for (const [x, z] of pts) {
    const f = fluxoEm(x, z);
    if (!f || !(f[2] > melhor.v)) continue;
    const l = Math.hypot(f[0], f[1]);
    if (l < 1e-6) continue;
    melhor = { fx: f[0] / l, fz: f[1] / l, v: f[2] };
  }
  return melhor;
}

// ---------------------------------------------------------------------------
// B45b: o objeto meio afundado. A SEÇÃO do objeto na linha d'água, não a
// pegada no chão: a pedra 3/4 dentro d'água corta a superfície num círculo
// menor que ela. A força cai conforme o objeto afunda; inteiro abaixo da
// água, a fervura (a lâmina por cima dele).
// ---------------------------------------------------------------------------

/** A seção do objeto na linha d'água: a cápsula cortada, a força (0..1) e a fervura do submerso (0..1). */
export interface SecaoNaAgua {
  cap: Capsula;
  forca: number;
  fervura: number;
}

const escalarCapsula = (c: Capsula, q: number): Capsula => {
  const cx = (c.ax + c.bx) / 2, cz = (c.az + c.bz) / 2;
  return { ax: cx + (c.ax - cx) * q, az: cz + (c.az - cz) * q, bx: cx + (c.bx - cx) * q, bz: cz + (c.bz - cz) * q, r: c.r * q };
};

/** Fervura de um objeto inteiro abaixo da água, pela lâmina por cima dele (u); 0 a ~0,25 + 0,5·altura. */
export function fervuraSubmersa(laminaPorCima: number, altura: number): number {
  return 1 - smoothstep(0, 0.25 + 0.5 * altura, laminaPorCima);
}

/**
 * Pedra: meio elipsoide de altura `altura` com a base em `base` (y) e a
 * pegada `cap`. Na linha d'água (nível − base = h) o corte encolhe por
 * √(1 − (h/H)²) — a esfera de raio R corta √(R² − (nível − centro)²); a `quina`
 * maior que 2 é a pedra de topo chato, que só encolhe perto dele — e a
 * força cai por √(1 − h/H) (a parte de fora). Base acima da água (pedra na
 * beira, o chão já seco): o pé dela inteiro. Submersa: a fervura, numa
 * mancha de 0,8 da pegada; funda demais, `null`.
 */
export function secaoPedra(cap: Capsula, base: number, altura: number, nivel: number, quina = 2): SecaoNaAgua | null {
  const h = nivel - base;
  if (!(altura > 0) || h <= 0) return { cap, forca: 1, fervura: 0 };
  if (h >= altura) {
    const fervura = fervuraSubmersa(h - altura, altura);
    return fervura > 0.01 ? { cap: escalarCapsula(cap, 0.8), forca: 0, fervura } : null;
  }
  const q = (1 - (h / altura) ** quina) ** (1 / quina);
  return { cap: escalarCapsula(cap, q), forca: Math.sqrt(1 - h / altura), fervura: 0 };
}

