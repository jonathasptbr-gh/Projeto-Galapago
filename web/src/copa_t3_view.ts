import * as THREE from 'three';
import { GLSL_CURVA } from './sim/curva_arvore';
import { OTIM } from './otim';
import { profundidadeSemCor } from './sombra_tela';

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
 * - Sombra: material de profundidade próprio, com a curva, o mesmo recorte,
 *   a abertura e a queda.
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

/** AC1: o define que põe `invariant gl_Position` no vértice da copa T3 (cor e pré-passe). */
export const DEFINE_INVARIANTE_T3 = 'T3_INVARIANTE';
const INVARIANTE_T3_DECL = `#ifdef ${DEFINE_INVARIANTE_T3}
invariant gl_Position;
#endif
`;
/** `renderOrder` das gêmeas de pré-passe da copa T3 (o mesmo das da grama: antes do chão). */
export const ORDEM_PREPASSE_T3 = -2;
const FIM_DO_ALFA = '#include <alphatest_fragment>';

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
  const compilar = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compilar.call(mat, shader, renderer);
    shader.vertexShader = INVARIANTE_T3_DECL + shader.vertexShader;
  };
  const chaveCor = (): string => mat.customProgramCacheKey();
  const pre = mat.clone();
  pre.name = `${mat.name}-pre`;
  pre.colorWrite = false;
  pre.depthWrite = true;
  pre.depthFunc = THREE.LessEqualDepth;
  pre.defines = { [DEFINE_INVARIANTE_T3]: '' };
  pre.onBeforeCompile = (shader, renderer) => {
    mat.onBeforeCompile.call(mat, shader, renderer);
    shader.fragmentShader = fragmentoDePrepasseT3(shader.fragmentShader);
  };
  pre.customProgramCacheKey = () => `${chaveCor()}|pre`;

  const defines = (mat.defines ??= {}) as Record<string, string>;
  const aplicar = (): void => {
    const quer = OTIM.prepasseCopasT3;
    mat.depthFunc = quer ? THREE.EqualDepth : THREE.LessEqualDepth;
    mat.depthWrite = !quer;
    if ((DEFINE_INVARIANTE_T3 in defines) === quer) return;
    if (quer) defines[DEFINE_INVARIANTE_T3] = '';
    else delete defines[DEFINE_INVARIANTE_T3];
    mat.needsUpdate = true;
  };
  aplicar();
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    aplicar();
    anterior.apply(this, args);
  };
  return pre;
}

/**
 * AC1: a gêmea de pré-passe de uma malha de copa (filha dela, matriz
 * identidade: a mesma matriz de mundo). Tudo o que o desenho lê vem da malha
 * NA HORA: a geometria (a da copa que a qualidade pede, a indexada da tela e a
 * compacta do recorte por instância, trocadas no `onBeforeRender` da cena
 * antes do percurso), o `count` cortado, o buffer de instância, a cor por
 * instância (o mesmo programa), a esfera e as camadas. O material é o
 * pré-passe do material da malha (`preDe`); copa sem pré-passe (a do estilo,
 * na BAIXA) ou chave desligada: invisível. Sem sombra projetada; nome fora de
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
 * Sombra da copa T3: curva da beira (como `sombraArvore`), queda gradual,
 * abertura do billboard (voltado para o sol) e o recorte do atlas.
 */
export function criarSombraT3(u: UniformesT3, quedaT3: { value: number }): THREE.MeshDepthMaterial {
  const mat = profundidadeSemCor(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  mat.name = 'sombra-copa-t3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlasT3 = u.uAtlasT3;
    shader.uniforms.uQuedaT3 = quedaT3;
    shader.vertexShader = GLSL_CURVA + VERTICE_DECL + 'uniform float uQuedaT3;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = curvarPonto(transformed, aCurva);
      float t3Escala = 1.0;
      #ifdef USE_INSTANCING
        float t3H = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        if (mix(aT3.w, t3H, 0.25) < uQuedaT3) { transformed = vec3(0.0); t3Escala = 0.0; }
      #endif`)
      .replace('#include <project_vertex>', ABRE.replace('T3_ESCALA', 't3Escala'));
    shader.fragmentShader = 'uniform sampler2D uAtlasT3;\nvarying vec2 vUvT3;\nvarying vec3 vBillT3;\n' + shader.fragmentShader
      .replace('void main() {', `void main() {
      ${RECORTE}`);
  };
  mat.customProgramCacheKey = () => 'sombra-copa-t3';
  return mat;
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
 * AC7b — os contornos do `flora_t3.json` (`tools/flora/t3.mjs`,
 * `contornosT3`): o polígono convexo de cada célula de ramo e de tufo do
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

/** Os contornos do asset, ou `null` (asset sem eles: o cartão fica inteiro). */
export function lerContornosT3(json: unknown): ContornosT3 | null {
  const c = (json as { contornos?: ContornosT3 } | null)?.contornos;
  if (!c || !(c.colunas > 0) || !(c.linhas > 0) || !(c.recuo >= 0 && c.recuo < 0.5) || typeof c.celulas !== 'object') return null;
  for (const p of Object.values(c.celulas)) {
    if (!Array.isArray(p) || p.length < 3 || !p.every((q) => q.length === 2 && q.every((x) => x >= 0 && x <= 1))) return null;
  }
  return c;
}

const hexRgb = (h: string): number[] => [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16));
const rgbHex = (c: number[]): string => `#${c.map((x) => Math.min(255, Math.max(0, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
/** Área com sinal de um polígono (o mesmo sentido do `areaPoligono` da oficina). */
const areaComSinal = (p: readonly (readonly number[])[]): number =>
  p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/**
 * AC7b: a malha T3 com cada cartão de ramo (triângulo) e cada billboard do
 * miolo e da capa (quadrado em 2 triângulos) trocado pelo polígono da célula
 * dele (`ContornosT3`), em leque de n − 2 triângulos no MESMO sentido do de
 * antes. Os vértices novos do ramo saem por coordenada baricêntrica do
 * triângulo de antes (posição, normal, cor, pêndulo; o `b` é o mesmo); os do
 * billboard ficam no centro, com o canto (`b.xy`) e o uv do ponto. O polígono
 * fica dentro da forma de antes: a copa não cresce e a esfera não muda.
 * Triângulo que não é cartão de ramo (as fitas e as camadas do salgueiro) e
 * célula sem contorno ficam como estão. Os vértices repetidos do leque somem
 * na gêmea indexada da tela e da sombra (lote 6): n vértices por cartão.
 */
export function ajustarCartoesT3(m: MalhaT3, ct: ContornosT3): MalhaT3 {
  const out: MalhaT3 = { v: [], c: [], n: [], uv: [], b: [], tri: 0 };
  const pOut: number[] = [];
  const { colunas, linhas, recuo } = ct;
  const escala = 1 - 2 * recuo;
  const copiar = (i: number): void => {
    out.v.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]);
    out.n.push(m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]);
    out.c.push(m.c[i]);
    out.uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
    out.b.push(m.b[i * 4], m.b[i * 4 + 1], m.b[i * 4 + 2], m.b[i * 4 + 3]);
    if (m.p) pOut.push(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]);
  };
  /** A célula pelo uv médio dos vértices e o ponto (x, y) de cada um nela. */
  const naCelula = (ids: number[]): { cel: number; cx: number; cy: number; pts: number[][] } => {
    let su = 0;
    let sv = 0;
    for (const i of ids) { su += m.uv[i * 2]; sv += m.uv[i * 2 + 1]; }
    const cx = Math.floor((su / ids.length) * colunas);
    const cy = Math.floor((sv / ids.length) * linhas);
    const pts = ids.map((i) => [(m.uv[i * 2] * colunas - cx - recuo) / escala, (m.uv[i * 2 + 1] * linhas - cy - recuo) / escala]);
    return { cel: cy * colunas + cx, cx, cy, pts };
  };
  const uvDe = (cx: number, cy: number, x: number, y: number): [number, number] =>
    [(cx + recuo + x * escala) / colunas, (cy + recuo + y * escala) / linhas];
  /** O polígono no sentido de `sinal` (o leque sai no sentido do cartão de antes). */
  const noSentido = (p: [number, number][], sinal: number): [number, number][] =>
    (Math.sign(areaComSinal(p)) === Math.sign(sinal) ? p : [...p].reverse());
  const nv = m.c.length;
  for (let t = 0; t < nv; ) {
    const bill = m.b[t * 4 + 2] > 0;
    if (bill && t + 6 <= nv) {
      const ids = [0, 1, 2, 3, 4, 5].map((k) => t + k);
      const { cel, cx, cy, pts } = naCelula(ids);
      const poli = ct.celulas[cel];
      if (!poli) {
        for (const i of ids) copiar(i);
        out.tri += 2;
        t += 6;
        continue;
      }
      const p = noSentido(poli, areaComSinal(pts.slice(0, 3)));
      for (let k = 1; k + 1 < p.length; k++) {
        for (const [x, y] of [p[0], p[k], p[k + 1]]) {
          copiar(t);
          const j = out.c.length - 1;
          const [u, v] = uvDe(cx, cy, x, y);
          out.uv[j * 2] = u;
          out.uv[j * 2 + 1] = v;
          out.b[j * 4] = x - 0.5;
          out.b[j * 4 + 1] = 0.5 - y;
        }
        out.tri++;
      }
      t += 6;
      continue;
    }
    const ids = [t, t + 1, t + 2];
    const { cel, cx, cy, pts } = naCelula(ids);
    const poli = ct.celulas[cel];
    // Só o cartão inteiro da célula do ramo: base (0, 1)–(1, 1) e ápice (0,5, 0).
    // O uv do asset tem 3 casas (~0,008 da célula): cada canto vai ao exato.
    const CANTOS = [[0, 1], [1, 1], [0.5, 0]];
    const exato = pts.map((q) => CANTOS.find(([x, y]) => Math.abs(q[0] - x) < 0.02 && Math.abs(q[1] - y) < 0.02));
    const ehRamo = !bill && poli !== undefined && exato.every((q) => q !== undefined) && new Set(exato).size === 3;
    if (!ehRamo) {
      for (const i of ids) copiar(i);
      out.tri++;
      t += 3;
      continue;
    }
    const [a, b, c] = exato as number[][];
    const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    const cores = ids.map((i) => hexRgb(m.c[i]));
    const mesmaCor = m.c[t] === m.c[t + 1] && m.c[t] === m.c[t + 2];
    const p = noSentido(poli, areaComSinal([a, b, c]));
    for (let k = 1; k + 1 < p.length; k++) {
      for (const [x, y] of [p[0], p[k], p[k + 1]]) {
        const w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det;
        const w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det;
        const w = [w0, w1, 1 - w0 - w1];
        const mix = (arr: readonly number[], tam: number, o: number): number =>
          w[0] * arr[ids[0] * tam + o] + w[1] * arr[ids[1] * tam + o] + w[2] * arr[ids[2] * tam + o];
        out.v.push(mix(m.v, 3, 0), mix(m.v, 3, 1), mix(m.v, 3, 2));
        const nx = mix(m.n, 3, 0), ny = mix(m.n, 3, 1), nz = mix(m.n, 3, 2), nl = Math.hypot(nx, ny, nz) || 1;
        out.n.push(nx / nl, ny / nl, nz / nl);
        out.c.push(mesmaCor ? m.c[t] : rgbHex([0, 1, 2].map((q) => w[0] * cores[0][q] + w[1] * cores[1][q] + w[2] * cores[2][q])));
        const [u, v] = uvDe(cx, cy, x, y);
        out.uv.push(u, v);
        out.b.push(m.b[t * 4], m.b[t * 4 + 1], m.b[t * 4 + 2], m.b[t * 4 + 3]);
        if (m.p) pOut.push(mix(m.p, 3, 0), mix(m.p, 3, 1), mix(m.p, 3, 2));
      }
      out.tri++;
    }
    t += 3;
  }
  if (m.p) out.p = pOut;
  return out;
}
