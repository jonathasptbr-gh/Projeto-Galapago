/**
 * Sorteio determinístico para a sim. O Godot usa RandomNumberGenerator (PCG32);
 * aqui usamos um mulberry32 estável. A distribuição é equivalente para o jogo;
 * o layout exato do mapa pode variar (decisão do operador, 2026-11-29).
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  next(): number {
    // Em 32 bits: sem o corte, o estado passa de 2^53 em ~4,9 milhões de sorteios e perde bits.
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.next() * items.length))];
  }
}

/** Um passo do LCG de 32 bits de `sorteio` (para quem guarda o estado num campo). */
export function passoLcg(s: number): number {
  return (Math.imul(s, 1664525) + 1013904223) >>> 0;
}

/**
 * Sorteio 0..1 em sequência, por LCG. Texturas, partículas, grama e malhas
 * geradas nascem dele: trocar pelo `Rng` mudaria todas.
 */
export function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = passoLcg(s);
    return s / 4294967296;
  };
}

/** Hash inteiro (32 bits) da célula de mundo com um sal: a mesma célula dá o mesmo número em qualquer janela. */
export function sementeDaCelula(x: number, y: number, sal: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(sal | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** A distância de `(px, pz)` ao segmento de `(ax, az)` a `(bx, bz)`. */
export function distAoSegmento(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? clamp01(((px - ax) * dx + (pz - az) * dz) / l2) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** O ponto `t` (0..1) da faixa. */
export const naFaixa = (f: readonly [number, number], t: number): number => f[0] + (f[1] - f[0]) * t;

/** `clamp01` que leva NaN a 0: para número que vem do save ou de fora da conta. */
export function clamp01Seguro(v: number): number {
  return v > 1 ? 1 : v > 0 ? v : 0;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Hermite entre `edge0` e `edge1` (que pode ser o menor: a curva desce). `smoothstep(0, 1, t)` apara o `t`. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
