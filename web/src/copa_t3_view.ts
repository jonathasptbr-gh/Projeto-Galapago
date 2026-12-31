import * as THREE from 'three';
import type { FloraT3 } from './flora_t3_bin';
import { GLSL_CURVA } from './sim/curva_arvore';
import { QUEDA_DECL, QUEDA_T3_CODIGO, type UniformesFolhagem } from './folhagem_view';
import { OTIM } from './otim';
import { comGemeaDePrepasse, encadearRemendo, remendar } from './remendo';
import { Z_DO_RAMO } from './copa_sombra_simples';
import { FOLGA_ARVORE, uContornoSombra } from './sombra_contorno';
import { profundidadeSemCor } from './sombra_tela';

/**
 * T3 — folhagem E (decisão do operador, 2026-12-14). A copa de
 * `flora_t3.bin` tem, NA MESMA malha, cartões de ramo (um triângulo com um
 * ramo de 7–10 folhas desenhado no atlas) e billboards de volume no miolo
 * (6 vértices no centro do tufo; `aT3.xy` = canto, `aT3.z` = lado). Por isso
 * nenhuma chamada de desenho a mais: o atributo diz o que é cada vértice.
 *
 * - Vértice: depois do `project_vertex` (curva, vento e pêndulo já andaram o
 *   centro), o billboard abre no espaço de visão, no lado × a escala da
 *   instância; a queda gradual (`folhagem_view`, `t3Escala`) fecha o quad.
 * - Fragmento: o atlas dá alfa (`g`: recorte, `discard`) e brilho (`r` × 1,6),
 *   que MULTIPLICA a cor depois da paleta da estação e da neve — o desenho da
 *   folha não some no outono. O alfa cresce com o mip (`t3Lod`) para a folha
 *   não afinar de longe. No billboard a normal é a de uma esfera por pixel.
 * - Sombra: material de profundidade próprio, com a curva, o mesmo recorte,
 *   a abertura e a queda. Na copa simples, `aT3.xyz` do ramo é o caminho até o
 *   centro dele (z negativo), para o `CORTE_NO_VERTICE`.
 */

/** Ganho do brilho gravado no atlas (= `ATLAS.ganho` de `tools/flora/t3.mjs`). */
const GANHO = '1.6';
/** O brilho da folha puxado para a média do atlas: a copa lê como massa, e o tom médio dela não muda. */
export const BRILHO_MEDIO = 0.55;
const BRILHO = `mix(t3Tex.r, ${BRILHO_MEDIO}, 0.4)`;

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

/** Abre o billboard depois do `project_vertex` (o `mvPosition` segue para a névoa e a luz); `escala` é a da queda. */
const abre = (escala: 't3Escala' | '1.0'): string => `#include <project_vertex>
      vUvT3 = aUvT3;
      vBillT3 = vec3(aT3.xy, step(0.001, aT3.z));
      if (aT3.z > 0.0) {
        #ifdef USE_INSTANCING
          float t3Inst = length(instanceMatrix[0].xyz);
        #else
          float t3Inst = 1.0;
        #endif
        mvPosition.xy += aT3.xy * aT3.z * t3Inst * ${escala};
        gl_Position = projectionMatrix * mvPosition;
      }`;

/**
 * A COPA EM MASSA do modo ARTÍSTICO: os mesmos cartões, com a luz e a cor da copa inteira no lugar das de cada
 * folha. A normal sai do centro da copa, a cor clareia da base ao topo (rampa contínua: em degraus, a emenda aparece
 * nos cartões altos), a folha fica quase lisa e o recorte pega mais folha, para a silhueta fechar.
 * É um `define` do material, e o texto do NATURAL não muda: só quem tem o `define` compila a variante.
 */
export const DEFINE_MASSA = 'COPA_EM_MASSA';
const emMassa = (shader: { defines?: Record<string, unknown> | null }): boolean => DEFINE_MASSA in (shader.defines ?? {});

/** Os números da massa (`estilo.json` › `artistico`): multiplicador da cor na base, no meio e no topo, e quanto a folha é lisa. */
export const uMassaT3 = { value: new THREE.Vector4(1, 1, 1, 0) };

const MASSA_VERTICE_DECL = `attribute vec4 aMassaT3;
varying float vMassaT3;
`;
const MASSA_NORMAL = `#include <beginnormal_vertex>
      objectNormal = aMassaT3.xyz;
      vMassaT3 = aMassaT3.w;`;
const MASSA_COR = `float t3Massa = mix(mix(uMassaT3.x, uMassaT3.y, smoothstep(0.08, 0.5, vMassaT3)), uMassaT3.z, smoothstep(0.45, 0.95, vMassaT3));
      diffuseColor.rgb *= mix(t3Tex.r * ${GANHO}, 0.95, uMassaT3.w) * uTomT3 * t3Massa;`;

/** Quanto a normal da copa pende para cima: o topo fica claro e a base escura com o sol em qualquer rumo, e o lado dela só tempera. */
const PARA_CIMA = 0.5;
/** Quanto cada tufo é uma bola na luz: na massa quase nada, ou ele acende sozinho como um pompom. */
const BOLA = '0.55', BOLA_MASSA = '0.18';

/** Por vértice da copa pronta: a normal da copa inteira (a de uma bola do tamanho dela) e a altura nela (0–1). */
export function massaDaCopa(p: Pick<THREE.BufferAttribute, 'count' | 'getComponent'>): THREE.BufferAttribute {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) for (let e = 0; e < 3; e++) {
    min[e] = Math.min(min[e], p.getComponent(i, e));
    max[e] = Math.max(max[e], p.getComponent(i, e));
  }
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = min.map((m, e) => ((p.getComponent(i, e) - m) / Math.max(max[e] - m, 1e-6)) * 2 - 1);
    const cima = y + PARA_CIMA, l = Math.hypot(x, cima, z) || 1;
    out.set([x / l, cima / l, z / l, (y + 1) / 2], i * 4);
  }
  return new THREE.BufferAttribute(out, 4);
}

/** O alfa em que a folha do atlas se recorta: na massa, a copa fecha mais. */
const CORTE_FOLHA = '0.5', CORTE_MASSA = '0.22';

const RECORTE_DECL = `uniform sampler2D uAtlasT3;
varying vec2 vUvT3;
varying vec3 vBillT3;
`;

const recorte = (corte: string): string => `vec4 t3Tex = texture2D(uAtlasT3, vUvT3);
      vec2 t3Px = vUvT3 * vec2(textureSize(uAtlasT3, 0));
      float t3Lod = 0.5 * log2(max(max(dot(dFdx(t3Px), dFdx(t3Px)), dot(dFdy(t3Px), dFdy(t3Px))), 1.0));
      if (t3Tex.g * (1.0 + t3Lod * 0.35) < ${corte}) discard;`;

/** Patch da copa T3 num material de copa (depois da folhagem: ela já pôs `t3Escala`). */
export function aplicarCopaT3(mat: THREE.MeshLambertMaterial, u: UniformesT3): void {
  encadearRemendo(mat, 'copa-t3', (shader) => remendar(shader, {
    uniforms: { uAtlasT3: u.uAtlasT3, uTomT3: u.uTomT3, ...(emMassa(shader) ? { uMassaT3 } : {}) },
    verticeDecl: `${VERTICE_DECL}${emMassa(shader) ? MASSA_VERTICE_DECL : ''}`,
    vertice: [
      ['#include <project_vertex>', abre(shader.vertexShader.includes('t3Escala') ? 't3Escala' : '1.0')],
      ...(emMassa(shader) ? [['#include <beginnormal_vertex>', MASSA_NORMAL] as const] : []),
    ],
    fragmentoDecl: `uniform float uTomT3;\n${emMassa(shader) ? 'uniform vec4 uMassaT3;\nvarying float vMassaT3;\n' : ''}${RECORTE_DECL}`,
    fragmento: [
      ['#include <alphamap_fragment>', `${recorte(emMassa(shader) ? CORTE_MASSA : CORTE_FOLHA)}
      ${emMassa(shader) ? MASSA_COR : `diffuseColor.rgb *= ${BRILHO} * ${GANHO} * uTomT3;`}
      #include <alphamap_fragment>`],
      ['#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vBillT3.z > 0.5) {
        vec2 t3C = vBillT3.xy * 2.0;
        normal = normalize(mix(normal, vec3(t3C, sqrt(max(0.0, 1.0 - dot(t3C, t3C)))), ${emMassa(shader) ? BOLA_MASSA : BOLA}));
      }`],
    ],
  }));
}

/** AC1: o define que põe `invariant gl_Position` no vértice da copa T3 (cor e pré-passe). */
export const DEFINE_INVARIANTE_T3 = 'T3_INVARIANTE';
/** `renderOrder` das gêmeas de pré-passe da copa T3 (o mesmo das da grama: antes do chão). */
export const ORDEM_PREPASSE_T3 = -2;
export const FIM_DO_ALFA = '#include <alphatest_fragment>';

/**
 * O fragmento do pré-passe: o `main` da copa até o teste de alfa do three,
 * inclusive, e nada depois (luz, normal, névoa, saída). Antes dele ficam TODOS
 * os `discard` da cadeia: o dither da oclusão (`color_fragment`) e o recorte do
 * atlas (`alphamap_fragment`, com o mesmo `t3Lod` de `dFdx`); o resto do
 * cálculo que não chega a um `discard` o compilador tira (código morto).
 */
export function fragmentoDePrepasseT3(fragmento: string): string {
  const i = fragmento.indexOf(FIM_DO_ALFA);
  if (i < 0 || fragmento.indexOf('discard', i + FIM_DO_ALFA.length) >= 0) {
    throw new Error('copa T3: fragmento sem o teste de alfa do three ou com discard depois dele');
  }
  return `${fragmento.slice(0, i + FIM_DO_ALFA.length)}
	gl_FragColor = vec4( 0.0 );
}
`;
}

/**
 * AC1: o pré-passe de profundidade da copa T3 (o L2.2 da grama). Devolve o
 * material das gêmeas: CLONE do `mat`, compilado pelo MESMO `onBeforeCompile`
 * (vento, brisa, pêndulo, curva, queda, oclusão, billboard: o vértice é o
 * mesmo texto), com `invariant gl_Position`, sem cor e com o fragmento cortado
 * depois do recorte (`fragmentoDePrepasseT3`). O `mat` passa, com a chave
 * `OTIM.prepasseCopasT3`, a `EqualDepth` sem gravar profundidade e com
 * `invariant`: só o fragmento da frente é sombreado. Chave desligada: o
 * programa e o estado de antes.
 */
export function comPrepasseT3(mat: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  return comGemeaDePrepasse(mat, DEFINE_INVARIANTE_T3, () => OTIM.prepasseCopasT3, fragmentoDePrepasseT3);
}

/**
 * AC1: a gêmea de pré-passe de uma malha de copa (filha dela, matriz
 * identidade: a mesma matriz de mundo). Tudo o que o desenho lê vem da malha
 * NA HORA: a geometria (a da copa, a indexada da tela e a
 * compacta do recorte por instância, trocadas no `onBeforeRender` da cena
 * antes do percurso), o `count` cortado, o buffer de instância, a cor por
 * instância (o mesmo programa), a esfera e as camadas. O material é o
 * pré-passe do material da malha (`preDe`); copa sem pré-passe (ainda
 * sem malha) ou chave desligada: invisível. Sem sombra projetada; nome fora de
 * `flora:` (quem varre a flora não a vê).
 */
export function gemeaDePrepasseT3(
  malha: THREE.InstancedMesh,
  preDe: (m: THREE.Material | THREE.Material[]) => THREE.Material | undefined,
): THREE.InstancedMesh {
  const g = new THREE.InstancedMesh(malha.geometry, malha.material, 0);
  const vivo = <K extends keyof THREE.InstancedMesh>(nome: K, ler: () => THREE.InstancedMesh[K]): void => {
    Object.defineProperty(g, nome, { configurable: true, get: ler, set: (): void => {} });
  };
  vivo('geometry', () => malha.geometry);
  vivo('instanceMatrix', () => malha.instanceMatrix);
  vivo('instanceColor', () => malha.instanceColor);
  vivo('count', () => malha.count);
  vivo('boundingSphere', () => malha.boundingSphere);
  vivo('boundingBox', () => malha.boundingBox);
  vivo('material', () => preDe(malha.material) ?? malha.material);
  vivo('visible', () => OTIM.prepasseCopasT3 && malha.visible && preDe(malha.material) !== undefined);
  vivo('receiveShadow', () => malha.receiveShadow);
  vivo('frustumCulled', () => malha.frustumCulled);
  g.name = `prepasse:${malha.name}`;
  g.userData = { gemeaPrepasse: true };
  g.layers = malha.layers;
  g.castShadow = false;
  g.renderOrder = ORDEM_PREPASSE_T3;
  g.matrixAutoUpdate = false;
  g.updateMatrix();
  // Morre com a malha (o `dispose` solta o buffer de instância compartilhado).
  malha.addEventListener('dispose', () => g.dispose());
  malha.add(g);
  return g;
}

/**
 * DS38: o cartão da copa inteiro além de um lado do contorno da sombra vai para
 * trás do fundo da câmera dela, e a GPU o corta sem pintar. O centro e o raio são
 * do cartão, então os vértices dele decidem igual; se o arredondamento os separar,
 * o cartão já está todo fora e nada que se leia muda. O centro do ramo vem da copa
 * simples (`guardarCentro`); o cartão sem centro (a cortina do salgueiro) fica.
 */
const CORTE_NO_VERTICE = `#include <project_vertex>
      bool t3Fora = false;
      #ifdef USE_INSTANCING
      if (aT3.z != 0.0) {
        vec3 t3Lados = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec2 t3Centro = mvPosition.xy;
        float t3Raio = 0.7072 * aT3.z * t3Lados.x;
        if (aT3.z < 0.0) {
          vec3 t3Ate = vec3(aT3.xy, aT3.z + ${Z_DO_RAMO.toFixed(1)});
          t3Centro += (modelViewMatrix * (instanceMatrix * vec4(t3Ate, 0.0))).xy;
          t3Raio = length(t3Ate) * max(t3Lados.x, max(t3Lados.y, t3Lados.z));
        }
        float t3Dentro = 1.0;
        for (int i = 0; i < 6; i++) t3Dentro = min(t3Dentro, dot(uContornoSombra[i], vec3(t3Centro, 1.0)) + t3Raio + ${FOLGA_ARVORE.toFixed(2)});
        t3Fora = t3Dentro < 0.0;
      }
      #endif`;

/**
 * Sombra da copa T3: curva da beira (como `sombraArvore`), a queda gradual e a
 * abertura do billboard (voltado para o sol) da cor, e o recorte do atlas.
 */
export function criarSombraT3(u: UniformesT3, { uQuedaT3, uRetem }: Pick<UniformesFolhagem, 'uQuedaT3' | 'uRetem'>): THREE.MeshDepthMaterial {
  const mat = profundidadeSemCor(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  mat.name = 'sombra-copa-t3';
  mat.onBeforeCompile = (shader) => remendar(shader, {
    uniforms: { uAtlasT3: u.uAtlasT3, uQuedaT3, uRetem, uContornoSombra },
    verticeDecl: `${GLSL_CURVA}${VERTICE_DECL}uniform float uQuedaT3;\nuniform vec3 uContornoSombra[6];\n${QUEDA_DECL}`,
    vertice: [
      ['#include <begin_vertex>', '#include <begin_vertex>\n      transformed = curvarPonto(transformed, aCurva);'],
      ['#include <project_vertex>', QUEDA_T3_CODIGO],
      ['#include <project_vertex>', abre('t3Escala')],
      ['#include <project_vertex>', CORTE_NO_VERTICE],
      ['#include <logdepthbuf_vertex>', 'if (t3Fora) gl_Position.z = 2.0 * gl_Position.w;\n      #include <logdepthbuf_vertex>'],
    ],
    fragmentoDecl: RECORTE_DECL,
    fragmento: [['void main() {', `void main() {\n      ${recorte(CORTE_FOLHA)}`]],
  });
  mat.customProgramCacheKey = () => 'sombra-copa-t3';
  return mat;
}

/** O atlas (dados, não cor: sem conversão de espaço de cor; v para baixo), só com os 2 canais que o `RECORTE` lê. */
export function texturaDoAtlasT3({ largura, altura, dados }: FloraT3['atlas']): THREE.DataTexture {
  const tex = new THREE.DataTexture(dados, largura, altura, THREE.RGFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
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

/** Uma copa de `flora_t3.bin`: a malha do estilo mais `uv` (atlas) e `b` (billboard e sorteio). */
export interface MalhaT3 {
  v: number[];
  c: string[];
  n: number[];
  uv: number[];
  b: number[];
  p?: number[];
  tri: number;
}

/** Maior lado de billboard da malha (a esfera de corte cresce disso). */
export function maiorBillboard(m: MalhaT3): number {
  let max = 0;
  for (let i = 2; i < m.b.length; i += 4) max = Math.max(max, m.b[i]);
  return max;
}

/**
 * Os contornos do `flora_t3.bin` (`tools/flora/t3.mjs`, `contornosT3`). O
 * jogo usa a grade do atlas (`colunas`, `linhas`, `recuo`), para a copa da
 * sombra; `celulas` só é conferido na leitura. Cada célula: o polígono convexo de cada célula de ramo e de tufo do
 * atlas, no espaço da célula (x, y de 0 a 1, y para baixo), que cobre todo
 * alfa que o `RECORTE` deixa passar (mips 0..4, com margem), dentro da forma
 * de antes. `recuo` é a borda da célula que o uv pula (`uvCelula`).
 */
export interface ContornosT3 {
  colunas: number;
  linhas: number;
  recuo: number;
  celulas: Record<string, [number, number][]>;
}

/** Os contornos do asset, ou `null` (asset sem eles: a copa da sombra fica inteira). */
export function lerContornosT3(json: unknown): ContornosT3 | null {
  const c = (json as { contornos?: ContornosT3 } | null)?.contornos;
  if (!c || !(c.colunas > 0) || !(c.linhas > 0) || !(c.recuo >= 0 && c.recuo < 0.5) || typeof c.celulas !== 'object') return null;
  for (const p of Object.values(c.celulas)) {
    if (!Array.isArray(p) || p.length < 3 || !p.every((q) => q.length === 2 && q.every((x) => x >= 0 && x <= 1))) return null;
  }
  return c;
}
