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
 * **A taboa** (R60) usa o giro de pé, menor e macio (`frondeGiroMacia`): cada folha e cada haste com a espiga é um
 * grupo (`sim/beira_malha`), e a espiga se afasta sem deformar. A **amora, a framboesa e a rosa-mosqueta** (R53) usam o
 * mesmo giro: cada vara com as folhas é um grupo (`moitaF2` na oficina), e o fruto gira com a vara dele (`sim/tomba_planta`).
 *
 * Atributo da malha no jogo: `aFronde` = (Mx, My, Mz, pivô y), o pivô em
 * (0, y, 0) local. `M` zero (a samambaia histórica do `flora.json`, enquanto
 * o estilo não chega) cai na dobra por vértice do L13.
 */

import { PASSAGEM_RAIO } from './passagem';

/**
 * Grupos de frondes da samambaia (2 frondes vizinhas cada).
 * @soTeste o número de grupos que o modelo da samambaia tem de trazer.
 */
export const FRONDE_GRUPOS = 4;
/** Ângulo máximo (rad) que um grupo abre na passagem (~34°). */
export const FRONDE_GIRO = 0.6;
/** Pontos do eixo do grupo onde a passada é consultada (frações do centro M). */
export const FRONDE_AMOSTRAS: readonly number[] = [0.6, 1.6];

/**
 * A taboa (R60) e as moitas de vara (R53): o giro máximo (rad; a ponta anda ~0,5 u, perto do junco) e a
 * distância (u) do animal ao ponto abaixo da qual o empurrão cai até 0. As
 * hastes da taboa são quase a prumo e leem a passada no mesmo lugar: sem isso, o animal
 * que cruza o pé as joga de um lado para o outro num quadro (na moita, o que cruza a vara).
 */
export const HASTE_GIRO = 0.4;
export const HASTE_MACIO = 0.3;

/** Os grupos de uma malha: o de cada triângulo, o centro de cada um (a partir do pivô) e o pivô. */
export interface GruposDeFronde {
  fr: number[];
  frondes: number[][];
  pivo: number[];
}

/** Os grupos de uma malha gerada no jogo, com o pivô na origem: `fr` dá o grupo (0, 1, …) de cada triângulo de `v`. */
export function centrosDosGrupos(v: readonly number[], fr: number[]): GruposDeFronde {
  const soma: number[][] = [];
  for (let i = 0; i < v.length; i++) {
    const g = fr[Math.floor(i / 9)];
    (soma[g] ??= [0, 0, 0, 0])[i % 3] += v[i];
    soma[g][3] += 1 / 3;
  }
  return { fr, frondes: soma.map(([x, y, z, n]) => [x / n, y / n, z / n]), pivo: [0, 0, 0] };
}

const f3 = (n: number): string => n.toFixed(3);

/** O GLSL do giro de um grupo (deitado ou de pé), gerado da regra. */
function glslGiro(nome: string, dePe: boolean, passada = 'passagemEm(', fim = ')', giro = FRONDE_GIRO, peso = 1): string {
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
    vec2 p = ${passada}(base + pivo + eixo * ${f3(f)}).xz${fim};
    p *= ${f3(peso)};
    lado += dot(p, lat);
    deita += abs(dot(p, h));
    soma += p;
  }`).join('\n  ')}
  vec3 w = ${dePe ? 'vec3(soma.y, 0.0, -soma.x)' : 'vec3(-lat.x * deita, -lado, -lat.y * deita)'} * ${f3(giro)};
  float ang = length(w);
  if (ang > ${f3(giro)}) w *= ${f3(giro)} / ang;
  return w;
}
`;
}

/**
 * GLSL: `frondeGiro(fronde, base, rot)` (deitada, a samambaia) e
 * `frondeGiroDePe(…)` (de pé, o sub-bosque; `frondeGiroMacia`, a taboa e as moitas de vara) dão o vetor de giro no mundo, e
 * `girarFronde(pos, fronde, w, rot)` o vértice local girado. Precisa do
 * `passagemEm` (`GLSL_PASSAGEM`) antes.
 */
export const GLSL_FRONDE = glslGiro('frondeGiro', false) + glslGiro('frondeGiroDePe', true)
  + glslGiro('frondeGiroMacia', true, 'passagemRaio(', `, vec2(${f3(PASSAGEM_RAIO[0])}, ${f3(PASSAGEM_RAIO[1])}), ${f3(HASTE_MACIO)})`, HASTE_GIRO, 1 / FRONDE_AMOSTRAS.length) + `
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
