/**
 * TRECHOS GLSL usados por mais de um material. O nome da função é parâmetro:
 * dois remendos do mesmo programa não podem declarar a mesma função.
 */

/** Uma cor linear em GLSL, sem arredondar. */
export const glslCor = (c: readonly number[]): string => `vec3(${c.map((v) => (Number.isInteger(v) ? v.toFixed(1) : String(v))).join(', ')})`;

/** Hash 0..1 de um ponto 2D, por seno: grão estável por folha, tufo ou pixel. */
export const glslHash = (nome: string): string => `float ${nome}(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}`;

/** Ruído 0..1 por pixel, bem repartido entre os vizinhos (gradiente intercalado): o pontilhado fino de tela. `p` é o pixel. */
export const glslPontilhado = (p = 'gl_FragCoord.xy'): string => `fract(52.9829189 * fract(dot(${p}, vec2(0.06711056, 0.00583715))))`;

/** Hash 0..1 de um ponto 2D, sem seno: não perde precisão longe da origem. */
export const glslHashSemSeno = (nome: string): string => `float ${nome}(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

/**
 * Ruído de valor 2D (`nome`) sobre um hash sem seno (`hash`), com período de
 * 289 células: longe da origem o seno e as coordenadas grandes perderiam
 * precisão. `sim/grama_estilo` faz a mesma conta em float32.
 */
export const glslRuido = (nome: string, hash: string): string => `${glslHashSemSeno(hash)}float ${nome}(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = ${hash}(mod(i, 289.0));
  float b = ${hash}(mod(i + vec2(1.0, 0.0), 289.0));
  float c = ${hash}(mod(i + vec2(0.0, 1.0), 289.0));
  float d = ${hash}(mod(i + vec2(1.0, 1.0), 289.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;
