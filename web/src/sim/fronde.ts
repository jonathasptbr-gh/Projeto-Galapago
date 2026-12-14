/**
 * FRONDES DA SAMAMBAIA NA PASSAGEM (L15, B28, 2026-12-14) — LÓGICA PURA.
 *
 * Antes (L13) cada vértice da samambaia consultava a passada no próprio ponto
 * e andava sozinho: a planta grande deformava como se uma lupa passasse por
 * cima. Agora a malha (`samambaiaEstilo` em `tools/flora/geometry.mjs`) vem em
 * `FRONDE_GRUPOS` grupos de duas frondes vizinhas, e cada grupo GIRA INTEIRO
 * pela base comum (o pivô): nenhum vértice muda de distância ao pivô nem aos
 * outros do grupo.
 *
 * O giro de um grupo: a passada é consultada em `FRONDE_AMOSTRAS` pontos do
 * eixo do grupo (frações do centro `M` do grupo, a partir do pivô); em cada
 * um, o empurrão `p` (horizontal, para longe do animal, comprimento ≤ 1, a
 * mola do `sim/passagem`) se divide no eixo horizontal `h` do grupo:
 * - a parte **de lado** (`p · lat`, lat = h girado 90°) vira o grupo em
 *   torno do eixo vertical, para longe do animal (e balança de volta com a
 *   mola);
 * - a parte **ao longo do eixo** (|p · h|) deita o grupo para fora, em
 *   torno do eixo horizontal `lat` — sempre para baixo: o animal em cima da
 *   fronde a aperta contra o chão, e as duas amostras (uma de cada lado
 *   dele) não se anulam.
 * Tudo × `FRONDE_GIRO`, somado nas amostras, com o ângulo até `FRONDE_GIRO`.
 * Volta com a mola, sem trilho.
 *
 * Contas no mundo (a instância gira em Y e escala; a matriz do chunk só
 * translada): o deslocamento volta ao local projetado nas colunas, como o
 * resto da flora baixa (`flora_vento.ts`). O shader é gerado daqui
 * (`GLSL_FRONDE`) e usa o `passagemEm` do `GLSL_PASSAGEM`.
 *
 * **De pé** (V3b, a planta do sub-bosque): a malha vem em hastes de pé (uma
 * haste e as suas duas folhas por grupo, `hastesDoSubBosque` na oficina). O
 * mesmo giro rígido pela base, ajustado à forma: a haste de pé não gira em
 * torno da vertical (não se veria) nem deita sempre para fora (iria contra o
 * animal que chega por fora); ela TOMBA no rumo do empurrão somado nas
 * amostras, `w = up × Σp · FRONDE_GIRO`. Com o animal em cima da planta
 * cada haste recebe o empurrão para fora do lado dela, e a touceira se abre
 * deitada em volta dele; ao lado, as hastes tombam para longe.
 *
 * Atributo da malha no jogo: `aFronde` = (Mx, My, Mz, pivô y), o pivô em
 * (0, y, 0) local. `M` zero (a samambaia histórica do `flora.json`, enquanto
 * o estilo não chega) cai na dobra por vértice do L13.
 */

/** Grupos de frondes da samambaia (2 frondes vizinhas cada). */
export const FRONDE_GRUPOS = 4;
/** Ângulo máximo (rad) que um grupo abre na passagem (~34°). */
export const FRONDE_GIRO = 0.6;
/** Pontos do eixo do grupo onde a passada é consultada (frações do centro M). */
export const FRONDE_AMOSTRAS: readonly number[] = [0.6, 1.6];

export type V3 = [number, number, number];

/** A instância: a base no mundo e as três colunas da rotação × escala. */
export interface InstanciaFronde {
  base: V3;
  c0: V3;
  c1: V3;
  c2: V3;
}

const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ponto = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const noMundo = (inst: InstanciaFronde, v: V3): V3 => [
  inst.c0[0] * v[0] + inst.c1[0] * v[1] + inst.c2[0] * v[2],
  inst.c0[1] * v[0] + inst.c1[1] * v[1] + inst.c2[1] * v[2],
  inst.c0[2] * v[0] + inst.c1[2] * v[1] + inst.c2[2] * v[2],
];

/** Rodrigues: `v` girado pelo vetor de giro `w` (eixo × ângulo). */
export function girarVetor(v: V3, w: V3): V3 {
  const ang = Math.hypot(w[0], w[1], w[2]);
  if (ang < 1e-6) return [v[0], v[1], v[2]];
  const k: V3 = [w[0] / ang, w[1] / ang, w[2] / ang];
  const c = Math.cos(ang), s = Math.sin(ang), kv = cruz(k, v), kd = ponto(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
}

/**
 * O vetor de giro (no mundo) de um grupo com centro `m` (local, relativo ao
 * pivô `(0, pivoY, 0)`), dado o empurrão da passada em (x, z) do mundo.
 */
export function giroDaFronde(
  inst: InstanciaFronde,
  m: V3,
  pivoY: number,
  empurrao: (x: number, z: number) => [number, number],
  dePe = false,
): V3 {
  const pivo = noMundo(inst, [0, pivoY, 0]);
  const eixo = noMundo(inst, m);
  const lh = Math.hypot(eixo[0], eixo[2]);
  if (lh < 1e-6) return [0, 0, 0];
  const hx = eixo[0] / lh, hz = eixo[2] / lh;
  // lat = h girado 90° (para +lat o giro em −Y leva h; o giro em −lat deita h).
  const lx = -hz, lz = hx;
  let lado = 0, deita = 0, sx = 0, sz = 0;
  for (const f of FRONDE_AMOSTRAS) {
    const [px, pz] = empurrao(inst.base[0] + pivo[0] + eixo[0] * f, inst.base[2] + pivo[2] + eixo[2] * f);
    lado += px * lx + pz * lz;
    deita += Math.abs(px * hx + pz * hz);
    sx += px;
    sz += pz;
  }
  // De pé: tomba no rumo do empurrão (up × Σp); deitada: o giro do L15.
  const w: V3 = dePe
    ? [sz * FRONDE_GIRO, 0, -sx * FRONDE_GIRO]
    : [-lx * deita * FRONDE_GIRO, -lado * FRONDE_GIRO, -lz * deita * FRONDE_GIRO];
  const ang = Math.hypot(w[0], w[1], w[2]);
  if (ang > FRONDE_GIRO) for (let i = 0; i < 3; i++) w[i] *= FRONDE_GIRO / ang;
  return w;
}

/**
 * O vértice local `pos` do grupo depois do giro, de volta ao local (a mesma
 * conta do shader): `local + proj(R·(pos − pivô) girado − R·(pos − pivô))`.
 */
export function verticeDaFronde(inst: InstanciaFronde, pos: V3, w: V3, pivoY: number): V3 {
  const rel: V3 = [pos[0], pos[1] - pivoY, pos[2]];
  const antes = noMundo(inst, rel);
  const depois = girarVetor(antes, w);
  const d: V3 = [depois[0] - antes[0], depois[1] - antes[1], depois[2] - antes[2]];
  const proj = (c: V3): number => ponto(c, d) / Math.max(ponto(c, c), 1e-6);
  return [pos[0] + proj(inst.c0), pos[1] + proj(inst.c1), pos[2] + proj(inst.c2)];
}

const f3 = (n: number): string => n.toFixed(3);

/** O GLSL do giro de um grupo (deitado ou de pé), gerado da regra. */
function glslGiro(nome: string, dePe: boolean): string {
  return `
vec3 ${nome}(vec4 fronde, vec3 base, mat3 rot) {
  vec3 pivo = rot * vec3(0.0, fronde.w, 0.0);
  vec3 eixo = rot * fronde.xyz;
  float lh = length(eixo.xz);
  if (lh < 1e-6) return vec3(0.0);
  vec2 h = eixo.xz / lh;
  vec2 lat = vec2(-h.y, h.x);
  float lado = 0.0;
  float deita = 0.0;
  vec2 soma = vec2(0.0);
  ${FRONDE_AMOSTRAS.map((f) => `{
    vec2 p = passagemEm((base + pivo + eixo * ${f3(f)}).xz);
    lado += dot(p, lat);
    deita += abs(dot(p, h));
    soma += p;
  }`).join('\n  ')}
  vec3 w = ${dePe ? 'vec3(soma.y, 0.0, -soma.x)' : 'vec3(-lat.x * deita, -lado, -lat.y * deita)'} * ${f3(FRONDE_GIRO)};
  float ang = length(w);
  if (ang > ${f3(FRONDE_GIRO)}) w *= ${f3(FRONDE_GIRO)} / ang;
  return w;
}
`;
}

/**
 * GLSL: `frondeGiro(fronde, base, rot)` (deitada, a samambaia) e
 * `frondeGiroDePe(…)` (de pé, o sub-bosque) dão o vetor de giro no mundo, e
 * `girarFronde(pos, fronde, w, rot)` o vértice local girado. Precisa do
 * `passagemEm` (`GLSL_PASSAGEM`) antes.
 */
export const GLSL_FRONDE = glslGiro('frondeGiro', false) + glslGiro('frondeGiroDePe', true) + `
vec3 girarFronde(vec3 pos, vec4 fronde, vec3 w, mat3 rot) {
  float ang = length(w);
  if (ang < 1e-6) return pos;
  vec3 k = w / ang;
  vec3 antes = rot * (pos - vec3(0.0, fronde.w, 0.0));
  vec3 depois = antes * cos(ang) + cross(k, antes) * sin(ang) + k * dot(k, antes) * (1.0 - cos(ang));
  vec3 d = depois - antes;
  return pos + vec3(
    dot(rot[0], d) / max(dot(rot[0], rot[0]), 1e-6),
    dot(rot[1], d) / max(dot(rot[1], rot[1]), 1e-6),
    dot(rot[2], d) / max(dot(rot[2], rot[2]), 1e-6));
}
`;
