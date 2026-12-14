/**
 * ÁRVORE DA BEIRA EM DUAS METADES (L5, bug B10; T2b, operador 2026-12-14) —
 * a árvore que pende para a água não tomba rígida, e a copa não tomba junto.
 *
 * - **Tronco** (metade de baixo): curva no espaço da malha, no shader
 *   (`flora_detalhada`), sem malha nova nem draw call a mais. O pé sai com
 *   `CURVA_BASE` da curva, o eixo pende até o ângulo `A` em `CURVA_SOBE` do
 *   encaixe (um arco) e volta à vertical no encaixe `L` (outro arco): a
 *   tangente é contínua, então não há quebra. Acima de `L` (galhos altos) o
 *   tronco só se desloca, de pé.
 * - **Copa** (metade de cima): só translada pelo deslocamento do eixo no
 *   encaixe — fica sempre na vertical, alinhada à gravidade, e assentada
 *   onde o tronco termina. O pêndulo das cortinas do salgueiro pende para
 *   baixo, não de lado.
 *
 * Cada instância leva `aCurva = (dx, dz, A, ±L)`: a direção da água no espaço
 * local, o ângulo máximo do tronco e o encaixe; `L` negativo = copa
 * (translação). Cada seção do tronco gira junto com o eixo, então a casca não
 * estica nem achata.
 *
 * `curvarPonto` é a mesma conta em TypeScript (o GLSL abaixo a repete linha a
 * linha): é por ela que um ponto da malha — a âncora de um fruto, por
 * exemplo — acha seu lugar na árvore curvada.
 */

/** Fração do ângulo máximo que a base já tem (inclinação do pé). */
export const CURVA_BASE = 0.3;
/**
 * O ângulo máximo é a inclinação da R6 vezes isto: 8–24° viram ~4–12°. B19 (L10,
 * print do operador): com 1,6 (~13–38°) a árvore lia "caindo"; a da beira só
 * pende, o bastante para não ficar reta. T2b (operador, 2026-12-14): com a
 * copa de pé, 0,35 (~3–8°) ficou pouco — sobe para 0,5.
 */
export const CURVA_FATOR = 0.5;
/** T2b: em que fração do encaixe o tronco chega ao ângulo máximo e começa a se endireitar. */
export const CURVA_SOBE = 0.55;

export interface CurvaArvore {
  /** Direção da água no espaço da malha (unitária, no plano xz). */
  dx: number;
  dz: number;
  /** Ângulo máximo do tronco (rad). */
  angulo: number;
  /** Altura do encaixe (unidades da malha); negativa = a copa, que só translada. */
  comprimento: number;
}

/** A direção de mundo `(dx, dz)` no espaço da malha girada de `giro` em Y. */
export function direcaoLocal(dx: number, dz: number, giro: number): [number, number] {
  const c = Math.cos(giro), s = Math.sin(giro);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Um arco de curvatura `k` e comprimento `ds` saindo no ângulo `t0`: avanço (para a água, para cima). */
function arco(t0: number, k: number, ds: number): [number, number] {
  if (Math.abs(k) > 1e-5) return [(Math.cos(t0) - Math.cos(t0 + k * ds)) / k, (Math.sin(t0 + k * ds) - Math.sin(t0)) / k];
  return [ds * Math.sin(t0), ds * Math.cos(t0)];
}

/** O eixo do tronco na altura `s` da malha (0..L): avanço, altura e ângulo. */
export function eixoDaCurva(s: number, angulo: number, encaixe: number): [number, number, number] {
  const L = Math.max(encaixe, 1e-3);
  const t0 = angulo * CURVA_BASE;
  const a = L * CURVA_SOBE;
  const s1 = Math.min(Math.max(s, 0), a);
  const k1 = (angulo - t0) / Math.max(a, 1e-3);
  const th1 = t0 + k1 * s1;
  const [d1, u1] = arco(t0, k1, s1);
  const s2 = Math.min(Math.max(s - a, 0), L - a);
  const k2 = -angulo / Math.max(L - a, 1e-3);
  const [d2, u2] = arco(th1, k2, s2);
  return [d1 + d2, u1 + u2, th1 + k2 * s2];
}

/** O ponto `p` da malha (espaço local) na árvore curvada. */
export function curvarPonto(p: readonly [number, number, number], c: CurvaArvore): [number, number, number] {
  if (!(c.angulo > 0)) return [p[0], p[1], p[2]];
  const L = Math.max(Math.abs(c.comprimento), 1e-3);
  if (c.comprimento < 0) {
    // Copa: o deslocamento do eixo no encaixe, sem girar.
    const [d, u] = eixoDaCurva(L, c.angulo, L);
    return [p[0] + c.dx * d, p[1] + u - L, p[2] + c.dz * d];
  }
  const u = p[0] * c.dx + p[2] * c.dz;
  const wx = p[0] - c.dx * u, wz = p[2] - c.dz * u;
  const s = Math.min(L, Math.max(0, p[1]));
  const [ed, eu, th] = eixoDaCurva(s, c.angulo, L);
  const resto = p[1] - s;
  const cd = ed + resto * Math.sin(th);
  const cu = eu + resto * Math.cos(th);
  const nd = cd + u * Math.cos(th);
  const nu = cu - u * Math.sin(th);
  return [wx + c.dx * nd, nu, wz + c.dz * nd];
}

const f6 = (n: number): string => n.toFixed(6);

/**
 * O mesmo em GLSL (declarações do topo do vertex shader). `c.z` = 0 deixa o
 * ponto como está (a árvore reta paga só a conta, sem efeito).
 */
export const GLSL_CURVA = `
attribute vec4 aCurva;
vec2 curvaArco(float t0, float k, float ds) {
  if (abs(k) > 1e-5) return vec2((cos(t0) - cos(t0 + k * ds)) / k, (sin(t0 + k * ds) - sin(t0)) / k);
  return ds * vec2(sin(t0), cos(t0));
}
vec3 curvaEixo(float s, float A, float L) {
  float t0 = A * ${f6(CURVA_BASE)};
  float a = L * ${f6(CURVA_SOBE)};
  float s1 = clamp(s, 0.0, a);
  float k1 = (A - t0) / max(a, 1e-3);
  float th1 = t0 + k1 * s1;
  vec2 r = curvaArco(t0, k1, s1);
  float s2 = clamp(s - a, 0.0, L - a);
  float k2 = -A / max(L - a, 1e-3);
  r += curvaArco(th1, k2, s2);
  return vec3(r, th1 + k2 * s2);
}
vec3 curvarPonto(vec3 p, vec4 c) {
  if (c.z <= 0.0) return p;
  float L = max(abs(c.w), 1e-3);
  vec2 d = c.xy;
  if (c.w < 0.0) {
    vec3 e = curvaEixo(L, c.z, L);
    return p + vec3(d.x * e.x, e.y - L, d.y * e.x);
  }
  float u = dot(p.xz, d);
  vec2 w = p.xz - d * u;
  float s = clamp(p.y, 0.0, L);
  vec3 e = curvaEixo(s, c.z, L);
  float th = e.z;
  float resto = p.y - s;
  float cd = e.x + resto * sin(th);
  float cu = e.y + resto * cos(th);
  float nd = cd + u * cos(th);
  float nu = cu - u * sin(th);
  return vec3(w.x + d.x * nd, nu, w.y + d.y * nd);
}
vec3 curvarNormal(vec3 n, vec3 p, vec4 c) {
  if (c.z <= 0.0 || c.w < 0.0) return n;
  float L = max(c.w, 1e-3);
  float th = curvaEixo(clamp(p.y, 0.0, L), c.z, L).z;
  vec2 d = c.xy;
  float nd = dot(n.xz, d);
  vec2 nw = n.xz - d * nd;
  float nd2 = nd * cos(th) + n.y * sin(th);
  float ny2 = -nd * sin(th) + n.y * cos(th);
  return vec3(nw.x + d.x * nd2, ny2, nw.y + d.y * nd2);
}
`;
