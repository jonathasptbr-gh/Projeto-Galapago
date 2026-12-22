/** CONTAS DE COR em hex `#rrggbb` e RGB, sem `three`: a sim e as malhas geradas usam as mesmas. */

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

/** De canais 0..255 (aparados e arredondados). */
export function rgbParaHex([r, g, b]: Rgb): string {
  const c = (v: number): string => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Cor entre `a` e `b`, canal a canal; `t` é aparado em 0..1. */
export function misturarHex(a: string, b: string, t: number): string {
  const x = hexParaRgb(a), y = hexParaRgb(b);
  const k = Math.min(1, Math.max(0, t));
  return rgbParaHex([x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k]);
}
