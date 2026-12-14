/**
 * ÁRVORE CURVADA DA BEIRA (lote L5, bug B10 do operador, 2026-12-14) — a
 * árvore que pende para a água não tomba rígida: o tronco **se dobra**.
 *
 * A curva é feita no espaço da malha, no shader (`flora_detalhada`), sem malha
 * nova nem draw call a mais: cada instância de tronco e copa leva
 * `aCurva = (dx, dz, A, L)` — a direção da água no espaço local, a curva total
 * `A` (rad) e o comprimento `L` (unidades da malha) em que ela acontece. A
 * base já sai um pouco inclinada (`CURVA_BASE` de A) e o resto da curva se
 * distribui por igual até a altura `L` (curvatura constante: um arco); acima
 * de `L` (o alto da copa) a árvore segue reta no ângulo final. Cada seção do
 * tronco gira junto com o eixo, então a casca não estica nem achata.
 *
 * `curvarPonto` é a mesma conta em TypeScript (o GLSL abaixo a repete linha a
 * linha): é por ela que um ponto da malha — a âncora de um fruto, por
 * exemplo — acha seu lugar na árvore curvada.
 */

/** Fração da curva total que a base já tem (inclinação do pé). */
export const CURVA_BASE = 0.3;
/**
 * A curva total é a inclinação da R6 vezes isto: 8–24° viram ~3–8°. B19 (L10,
 * print do operador): com 1,6 (~13–38°) a árvore lia "caindo"; a da beira só
 * pende de leve, o bastante para não ficar absolutamente reta.
 */
export const CURVA_FATOR = 0.35;
/** Até onde a curva vai na copa: copa_min + isto × (copa_max − copa_min). */
export const CURVA_NA_COPA = 0.35;

export interface CurvaArvore {
  /** Direção da água no espaço da malha (unitária, no plano xz). */
  dx: number;
  dz: number;
  /** Curva total (rad) e comprimento da curva (unidades da malha). */
  angulo: number;
  comprimento: number;
}

/** A direção de mundo `(dx, dz)` no espaço da malha girada de `giro` em Y. */
export function direcaoLocal(dx: number, dz: number, giro: number): [number, number] {
  const c = Math.cos(giro), s = Math.sin(giro);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** O ponto `p` da malha (espaço local) na árvore curvada. */
export function curvarPonto(p: readonly [number, number, number], c: CurvaArvore): [number, number, number] {
  const L = Math.max(c.comprimento, 1e-3);
  const u = p[0] * c.dx + p[2] * c.dz;
  const wx = p[0] - c.dx * u, wz = p[2] - c.dz * u;
  const t0 = c.angulo * CURVA_BASE;
  const k = (c.angulo - t0) / L;
  const s = Math.min(L, Math.max(0, p[1]));
  const th = t0 + k * s;
  let cd: number, cu: number;
  if (k > 1e-5) {
    cd = (Math.cos(t0) - Math.cos(th)) / k;
    cu = (Math.sin(th) - Math.sin(t0)) / k;
  } else {
    cd = s * Math.sin(t0);
    cu = s * Math.cos(t0);
  }
  const resto = p[1] - s;
  cd += resto * Math.sin(th);
  cu += resto * Math.cos(th);
  const nd = cd + u * Math.cos(th);
  const nu = cu - u * Math.sin(th);
  return [wx + c.dx * nd, nu, wz + c.dz * nd];
}

/**
 * O mesmo em GLSL (declarações do topo do vertex shader). `c.z` = 0 deixa o
 * ponto como está (a árvore reta paga só a conta, sem efeito).
 */
export const GLSL_CURVA = `
attribute vec4 aCurva;
float curvaTeta(vec3 p, vec4 c) {
  float L = max(c.w, 1e-3);
  float t0 = c.z * ${CURVA_BASE.toFixed(4)};
  return t0 + (c.z - t0) / L * clamp(p.y, 0.0, L);
}
vec3 curvarPonto(vec3 p, vec4 c) {
  if (c.z <= 0.0) return p;
  float L = max(c.w, 1e-3);
  vec2 d = c.xy;
  float u = dot(p.xz, d);
  vec2 w = p.xz - d * u;
  float t0 = c.z * ${CURVA_BASE.toFixed(4)};
  float k = (c.z - t0) / L;
  float s = clamp(p.y, 0.0, L);
  float th = t0 + k * s;
  float cd = s * sin(t0);
  float cu = s * cos(t0);
  if (k > 1e-5) {
    cd = (cos(t0) - cos(th)) / k;
    cu = (sin(th) - sin(t0)) / k;
  }
  float resto = p.y - s;
  cd += resto * sin(th);
  cu += resto * cos(th);
  float nd = cd + u * cos(th);
  float nu = cu - u * sin(th);
  return vec3(w.x + d.x * nd, nu, w.y + d.y * nd);
}
vec3 curvarNormal(vec3 n, vec3 p, vec4 c) {
  if (c.z <= 0.0) return n;
  float th = curvaTeta(p, c);
  vec2 d = c.xy;
  float nd = dot(n.xz, d);
  vec2 nw = n.xz - d * nd;
  float nd2 = nd * cos(th) + n.y * sin(th);
  float ny2 = -nd * sin(th) + n.y * cos(th);
  return vec3(nw.x + d.x * nd2, ny2, nw.y + d.y * nd2);
}
`;
