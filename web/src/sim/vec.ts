export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec2i {
  x: number;
  y: number;
}

export const v2 = (x: number, y: number): Vec2 => ({ x, y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const length = (a: Vec2): number => hipot(a.x, a.y);
export const distance = (a: Vec2, b: Vec2): number => hipot(a.x - b.x, a.y - b.y);
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const normalized = (a: Vec2): Vec2 => {
  const l = length(a);
  return l < 0.000001 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
/**
 * `Math.hypot(a, b)` bit a bit como o V8 a faz, em menos da metade do tempo: a embutida é uma chamada de ~50 ns, e
 * o mundo semeado a faz milhões de vezes por janela; e cada chamada da embutida deixa lixo na memória (DS23). `Math.sqrt(a * a + b * b)` muda o último bit.
 */
export function hipot(a: number, b: number): number {
  const p = Math.abs(a), q = Math.abs(b), m = p > q ? p : q;
  if (m === 0 || m === Infinity) return p + q;
  const u = p / m, v = q / m;
  return Math.sqrt(u * u + v * v) * m;
}
/** `Math.hypot(a, b, c)` bit a bit como o V8 a faz (`hipot`), com a compensação da soma. */
export function hipot3(a: number, b: number, c: number): number {
  const p = Math.abs(a), q = Math.abs(b), r = Math.abs(c), m = Math.max(p, q, r);
  if (m === 0 || m === Infinity) return m;
  const u = p / m, v = q / m, w = r / m, s1 = u * u, y2 = v * v, s2 = s1 + y2, y3 = w * w - (s2 - s1 - y2);
  return Math.sqrt(s2 + y3) * m;
}
export const same = (a: Vec2, b: Vec2): boolean => a.x === b.x && a.y === b.y;
export const cellKey = (c: Vec2i): string => `${c.x},${c.y}`;
/** Chave numérica de uma célula inteira para `Map` (sem criar texto); única com `x` e `z` de −32768 a 32767. */
export const chaveInteira = (x: number, z: number): number => (x + 0x8000) * 0x10000 + (z + 0x8000);

/** Uma volta (rad). */
export const TAU = Math.PI * 2;
/** Um grau em radianos. */
export const GRAU = Math.PI / 180;

export const angle = (a: Vec2): number => Math.atan2(a.y, a.x);
export const fromAngle = (rad: number): Vec2 => ({ x: Math.cos(rad), y: Math.sin(rad) });
export const rotated = (a: Vec2, rad: number): Vec2 => {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
};
export function wrapPi(v: number): number {
  return ((v + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}
export { clamp } from './rng';
