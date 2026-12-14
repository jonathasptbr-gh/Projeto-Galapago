import * as THREE from 'three';
import { GLSL_CURVA } from './sim/curva_arvore';

/**
 * T3 — folhagem E (decisão do operador, 2026-12-14). A copa de
 * `flora_t3.json` tem, NA MESMA malha, cartões de ramo (um triângulo com um
 * ramo de 7–10 folhas desenhado no atlas) e billboards de volume no miolo
 * (6 vértices no centro do tufo; `aT3.xy` = canto, `aT3.z` = lado). Por isso
 * nenhuma chamada de desenho a mais: o atributo diz o que é cada vértice.
 *
 * - Vértice: depois do `project_vertex` (curva, vento e pêndulo já andaram o
 *   centro), o billboard abre no espaço de visão, no lado × a escala da
 *   instância; a queda gradual (`folhagem_view`, `t3Escala`) fecha o quad.
 * - Fragmento: o atlas dá alfa (recorte, `discard`) e brilho (cinza × 1,6),
 *   que MULTIPLICA a cor depois da paleta da estação e da neve — o desenho da
 *   folha não some no outono. O alfa cresce com o mip (`t3Lod`) para a folha
 *   não afinar de longe. No billboard a normal é a de uma esfera por pixel.
 * - Sombra: a copa não entra no mapa; uma forma opaca simples entra no lugar
 *   (`formaSombraT3`, D-L3).
 */

/** Ganho do brilho gravado no atlas (= `ATLAS.ganho` de `tools/flora/t3.mjs`). */
const GANHO = '1.6';

export interface UniformesT3 {
  uAtlasT3: { value: THREE.Texture | null };
  /** Tom final da copa T3 (calibrado na cena com névoa, tilt-shift e paleta). */
  uTomT3: { value: number };
}

export function criarUniformesT3(): UniformesT3 {
  return { uAtlasT3: { value: null }, uTomT3: { value: 1.2 } };
}

const VERTICE_DECL = `attribute vec4 aT3;
attribute vec2 aUvT3;
varying vec2 vUvT3;
varying vec3 vBillT3;
`;

/** Abre o billboard depois do `project_vertex` (o `mvPosition` segue para a névoa e a luz). */
const ABRE = `#include <project_vertex>
      vUvT3 = aUvT3;
      vBillT3 = vec3(aT3.xy, step(0.001, aT3.z));
      if (aT3.z > 0.0) {
        #ifdef USE_INSTANCING
          float t3Inst = length(instanceMatrix[0].xyz);
        #else
          float t3Inst = 1.0;
        #endif
        mvPosition.xy += aT3.xy * aT3.z * t3Inst * T3_ESCALA;
        gl_Position = projectionMatrix * mvPosition;
      }`;

const FRAG_DECL = `uniform sampler2D uAtlasT3;
uniform float uTomT3;
varying vec2 vUvT3;
varying vec3 vBillT3;
`;

const RECORTE = `vec4 t3Tex = texture2D(uAtlasT3, vUvT3);
      vec2 t3Px = vUvT3 * vec2(textureSize(uAtlasT3, 0));
      float t3Lod = 0.5 * log2(max(max(dot(dFdx(t3Px), dFdx(t3Px)), dot(dFdy(t3Px), dFdy(t3Px))), 1.0));
      if (t3Tex.a * (1.0 + t3Lod * 0.35) < 0.5) discard;`;

/** Patch da copa T3 num material de copa (depois da folhagem: ela já pôs `t3Escala`). */
export function aplicarCopaT3(mat: THREE.MeshLambertMaterial, u: UniformesT3): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    shader.uniforms.uAtlasT3 = u.uAtlasT3;
    shader.uniforms.uTomT3 = u.uTomT3;
    shader.vertexShader = VERTICE_DECL + shader.vertexShader.replace(
      '#include <project_vertex>',
      ABRE.replace('T3_ESCALA', shader.vertexShader.includes('t3Escala') ? 't3Escala' : '1.0'),
    );
    shader.fragmentShader = FRAG_DECL + shader.fragmentShader
      .replace('#include <alphamap_fragment>', `${RECORTE}
      diffuseColor.rgb *= t3Tex.r * ${GANHO} * uTomT3;
      #include <alphamap_fragment>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vBillT3.z > 0.5) {
        vec2 t3C = vBillT3.xy * 2.0;
        normal = normalize(mix(normal, vec3(t3C, sqrt(max(0.0, 1.0 - dot(t3C, t3C)))), 0.55));
      }`);
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|copa-t3`;
}

/** O atlas (dados, não cor: sem conversão de espaço de cor; v para baixo). */
export function carregarAtlasT3(url: string, u?: UniformesT3): Promise<THREE.Texture | null> {
  return new THREE.TextureLoader().loadAsync(url).then((tex) => {
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 1;
    tex.needsUpdate = true;
    if (u) u.uAtlasT3.value = tex;
    return tex;
  }).catch((erro: unknown) => {
    console.error('[flora] atlas da folhagem T3 indisponível (sem copa de reserva):', erro);
    return null;
  });
}

/** Atributo por vértice com a MESMA troca de winding do `makeGeometry` (vértices 1 ↔ 2 de cada triângulo). */
export function atributoT3(dados: ArrayLike<number>, tamanho: number): THREE.BufferAttribute {
  const a = Float32Array.from(dados);
  const tri = tamanho * 3;
  for (let t = 0; t + tri - 1 < a.length; t += tri) {
    for (let k = 0; k < tamanho; k++) {
      const x = a[t + tamanho + k];
      a[t + tamanho + k] = a[t + 2 * tamanho + k];
      a[t + 2 * tamanho + k] = x;
    }
  }
  return new THREE.BufferAttribute(a, tamanho);
}

/** Uma copa de `flora_t3.json`: a malha do estilo mais `uv` (atlas) e `b` (billboard e sorteio). */
export interface MalhaT3 {
  v: number[];
  c: string[];
  n: number[];
  uv: number[];
  b: number[];
  p?: number[];
  tri: number;
}

/** Confere o asset T3: só copas `Folhas_*`, atributos do tamanho certo. */
export function validarFloraT3(json: unknown): Record<string, MalhaT3> {
  const meshes = (json as { meshes?: Record<string, MalhaT3> } | null)?.meshes;
  if (!meshes || typeof meshes !== 'object') throw new Error('flora_t3.json sem meshes');
  for (const [nome, m] of Object.entries(meshes)) {
    const nv = m?.c?.length ?? -1;
    if (!nome.startsWith('Folhas_') || nv <= 0 || nv % 3 !== 0 || m.v?.length !== nv * 3 || m.n?.length !== nv * 3
      || m.uv?.length !== nv * 2 || m.b?.length !== nv * 4 || (m.p && m.p.length !== nv * 3)) {
      throw new Error(`flora_t3.json: ${nome} com atributos inválidos`);
    }
  }
  return meshes;
}

/** Maior lado de billboard da malha (a esfera de corte cresce disso). */
export function maiorBillboard(m: MalhaT3): number {
  let max = 0;
  for (let i = 2; i < m.b.length; i += 4) max = Math.max(max, m.b[i]);
  return max;
}

/**
 * D-L3 (operador, 2026-12-14: "sombra de copa mais simples em todas as
 * qualidades"): a copa T3 não desenha a si mesma no mapa de sombra — os
 * cartões recortados pelo atlas custavam ~170 mil triângulos e ~90% do passe.
 * No lugar, um sólido OPACO de ~100 triângulos por malha, que só a câmera da
 * sombra enxerga (`CAMADA_SOMBRA`): uma esfera em gomos cujo raio, em cada
 * direção, é o alcance da folhagem nessa direção (o contorno da copa, sem a
 * renda das folhas). Sem `discard` no passe de sombra.
 */
export const CAMADA_SOMBRA = 1;

/** Gomos e anéis da esfera da forma (10 × 7: 120 triângulos). */
const GOMOS = 10;
const ANEIS = 7;
/** Meio ângulo do cone em que cada direção procura a folhagem (cos 38°). */
const COS_CONE = Math.cos((38 * Math.PI) / 180);
/**
 * O raio fica nesta fração do alcance: a renda da folhagem deixa passar luz
 * na beira, e a forma cheia no alcance total escurece uma copa maior que a
 * vista.
 */
const ENCOLHE = 0.86;

export interface FormaSombraT3 {
  /** Vértices (x, y, z) da forma, no espaço local da malha. */
  posicoes: Float32Array;
  /** O centro da copa, repetido por vértice (a queda encolhe para ele). */
  centros: Float32Array;
  indices: Uint16Array;
}

/** A forma opaca da sombra de uma copa T3 (pura: só a malha entra). */
export function formaSombraT3(m: MalhaT3): FormaSombraT3 {
  const nv = m.c.length;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < nv; i++) {
    const x = m.v[i * 3], y = m.v[i * 3 + 1], z = m.v[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  // Direção (unitária) e alcance de cada vértice; o billboard abre meio lado além do centro.
  const dirs = new Float32Array(nv * 3);
  const alc = new Float32Array(nv);
  let medio = 0;
  for (let i = 0; i < nv; i++) {
    const dx = m.v[i * 3] - cx, dy = m.v[i * 3 + 1] - cy, dz = m.v[i * 3 + 2] - cz;
    const r = Math.hypot(dx, dy, dz) || 1e-6;
    dirs[i * 3] = dx / r; dirs[i * 3 + 1] = dy / r; dirs[i * 3 + 2] = dz / r;
    alc[i] = r + Math.max(0, m.b[i * 4 + 2]) * 0.5;
    medio += alc[i] / nv;
  }
  const nVert = 2 + (ANEIS - 1) * GOMOS;
  const posicoes = new Float32Array(nVert * 3);
  const raios = new Float32Array(nVert);
  const ponto = (k: number, ux: number, uy: number, uz: number): void => {
    let r = 0;
    for (let i = 0; i < nv; i++) {
      if (dirs[i * 3] * ux + dirs[i * 3 + 1] * uy + dirs[i * 3 + 2] * uz >= COS_CONE && alc[i] > r) r = alc[i];
    }
    raios[k] = r > 0 ? r : medio;
    posicoes[k * 3] = ux; posicoes[k * 3 + 1] = uy; posicoes[k * 3 + 2] = uz;
  };
  ponto(0, 0, 1, 0);
  for (let a = 1; a < ANEIS; a++) {
    const th = (a / ANEIS) * Math.PI;
    for (let g = 0; g < GOMOS; g++) {
      const ph = (g / GOMOS) * Math.PI * 2;
      ponto(1 + (a - 1) * GOMOS + g, Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    }
  }
  ponto(nVert - 1, 0, -1, 0);
  const centros = new Float32Array(nVert * 3);
  for (let k = 0; k < nVert; k++) {
    const r = raios[k] * ENCOLHE;
    posicoes[k * 3] = cx + posicoes[k * 3] * r;
    posicoes[k * 3 + 1] = cy + posicoes[k * 3 + 1] * r;
    posicoes[k * 3 + 2] = cz + posicoes[k * 3 + 2] * r;
    centros[k * 3] = cx; centros[k * 3 + 1] = cy; centros[k * 3 + 2] = cz;
  }
  // Faces voltadas para fora (anti-horário visto de fora).
  const idx: number[] = [];
  const anel = (a: number, g: number): number => 1 + (a - 1) * GOMOS + (g % GOMOS);
  for (let g = 0; g < GOMOS; g++) idx.push(0, anel(1, g + 1), anel(1, g));
  for (let a = 1; a < ANEIS - 1; a++) {
    for (let g = 0; g < GOMOS; g++) {
      idx.push(anel(a, g), anel(a, g + 1), anel(a + 1, g));
      idx.push(anel(a, g + 1), anel(a + 1, g + 1), anel(a + 1, g));
    }
  }
  for (let g = 0; g < GOMOS; g++) idx.push(nVert - 1, anel(ANEIS - 1, g), anel(ANEIS - 1, g + 1));
  return { posicoes, centros, indices: Uint16Array.from(idx) };
}

/**
 * O material de profundidade da forma: a curva da beira (`aCurva`) e a queda
 * gradual da T3. A copa perde cartões quando `mix(aT3.w, hash, 0.25)` fica
 * abaixo de `uQuedaT3`; com `aT3.w` uniforme, a fração que resta na árvore é
 * `1 − clamp((q − 0,25·hash) / 0,75)`, e a forma encolhe para o centro na
 * raiz dela (a área da sombra acompanha a folhagem que resta).
 */
export function criarSombraFormaT3(quedaT3: { value: number }): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.name = 'sombra-forma-t3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uQuedaT3 = quedaT3;
    shader.vertexShader = GLSL_CURVA + 'attribute vec3 aCentro;\nuniform float uQuedaT3;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float t3H = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        float t3Resta = 1.0 - clamp((uQuedaT3 - 0.25 * t3H) / 0.75, 0.0, 1.0);
        transformed = t3Resta < 0.02 ? vec3(0.0) : aCentro + (transformed - aCentro) * sqrt(max(t3Resta, 0.0));
      #endif
      transformed = curvarPonto(transformed, aCurva);`);
  };
  mat.customProgramCacheKey = () => 'sombra-forma-t3';
  return mat;
}
