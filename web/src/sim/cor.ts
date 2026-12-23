/** CONTAS DE COR em hex `#rrggbb` e RGB, sem `three`: a sim e as malhas geradas usam as mesmas. */

import { clamp01 } from './rng';

export type Rgb = [number, number, number];

/** Canais 0..255. */
export function hexParaRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Canais 0..1 (os que o buffer de cor recebe). */
export function hexParaRgb01(hex: string): Rgb {
  const [r, g, b] = hexParaRgb(hex);
  return [r / 255, g / 255, b / 255];
}

/** O canal sRGB (0 a 1) em luz linear. */
export const paraLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** De canais 0..255 (aparados e arredondados). */
export function rgbParaHex([r, g, b]: Rgb): string {
  const c = (v: number): string => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Cor entre `a` e `b`, canal a canal; `t` não é aparado. */
export function misturarRgb(a: Readonly<Rgb>, b: Readonly<Rgb>, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** `misturarRgb` em hex; `t` é aparado em 0..1. */
export function misturarHex(a: string, b: string, t: number): string {
  return rgbParaHex(misturarRgb(hexParaRgb(a), hexParaRgb(b), clamp01(t)));
}
