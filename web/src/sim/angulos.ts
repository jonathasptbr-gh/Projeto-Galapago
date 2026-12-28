/** Contas de ângulo (radianos), sem DOM nem `three`. */

/** Diferença de ângulos em (−π, π]. */
export function difAngulo(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/** O ângulo `de` a caminho de `para` pelo lado mais curto, em `dt` s, com constante de tempo `tau` (s). */
export function virarPara(de: number, para: number, dt: number, tau: number): number {
  return de + difAngulo(para, de) * (1 - Math.exp(-dt / tau));
}
