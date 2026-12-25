import * as THREE from 'three';

/**
 * ENSAIO do reflexo da água (só no ramo `claude/ensaio-reflexo`; não entra no jogo). Modos, lidos em
 * `window.__REFLEXO__.modo`: A = raio em cada pixel; B = raio em meia resolução em tudo; C = B sem as poças e a cheia;
 * E1 = o espelho enchido com as plantas redesenhadas; E2 = o espelho enchido com os pontos da tela.
 *
 * O ESPELHO: na câmera ortográfica, subir a água de `d` só desloca a imagem refletida na tela. Um alvo só, desenhado
 * para o nível `ref`, serve a rio, lago, poça e cheia; e, amarrado ao mundo, vale enquanto a câmera só anda.
 */
export type ModoEnsaio = 'ceu' | 'A' | 'B' | 'C' | 'E1' | 'E2';
export const ensaio = {
  modo: 'C' as ModoEnsaio,
  /** Lado do espelho: a tela dividida por isto. */
  reducao: 2,
  /** Quantos pixels do lado da tela por ponto espalhado (E2). */
  passoPontos: 2,
  /** Desenhar o espelho a cada tantos quadros. */
  cada: 1,
  /** Folga em volta da tela (fração do lado). */
  folga: 0.08,
  /** Também a grama do prado. */
  grama: false,
  quadro: 0,
  /** O nível de água para o qual o espelho se desenha; os outros só deslocam. */
  ref: 0,
  /** Os uniforms da água, para o ensaio andar o relógio dela. */
  agua: null as Record<string, THREE.IUniform> | null,
  gasto: { chamadas: 0, triangulos: 0, objetos: 0 },
};
(globalThis as unknown as { __REFLEXO__: typeof ensaio }).__REFLEXO__ = ensaio;

export const uniformsEnsaio = {
  uEnsaio: { value: 2 },
  tEspelho: { value: null as THREE.Texture | null },
  uEspMat: { value: new THREE.Matrix4() },
  uEspRef: { value: 0 },
  uEspSobe: { value: 0 },
  uEspOnda: { value: 2.5 },
};
const uLuz = { value: new THREE.Color() };

/** Na lâmina. O ponto da água vai ao espelho pela câmera que o desenhou; a onda entorta como num objeto a ~1,2 u de altura. */
export const GLSL_ESPELHO = /* glsl */`
uniform int uEnsaio;
uniform sampler2D tEspelho;
uniform mat4 uEspMat;
uniform float uEspRef;
uniform float uEspSobe;
uniform float uEspOnda;
vec4 aguaEspelho(vec3 p, vec3 n) {
  vec4 c = uEspMat * vec4(p + vec3(n.x, 0.0, n.z) * uEspOnda, 1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  uv.y -= (p.y - uEspRef) * uEspSobe;
  vec4 e = textureLod(tEspelho, uv, 0.0);
  return vec4(e.rgb / max(e.a, 1e-3), e.a);
}
`;

let alvo: THREE.WebGLRenderTarget | null = null;
const camera = new THREE.OrthographicCamera();
camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
const materiais = new WeakMap<THREE.Material, THREE.Material>();
const proxies = new WeakMap<THREE.Object3D, THREE.Object3D>();
const FIM_DO_ALFA = '#include <alphatest_fragment>';

function materialEspelho(m: THREE.Material): THREE.Material {
  let e = materiais.get(m);
  if (e) return e;
  e = m.clone();
  e.name = `${m.name}-espelho`;
  e.depthFunc = THREE.LessEqualDepth;
  e.depthWrite = e.depthTest = true;
  e.transparent = false;
  e.blending = THREE.NoBlending;
  // A vista espelhada troca frente e verso.
  e.side = m.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.BackSide;
  e.onBeforeCompile = (s, r) => {
    m.onBeforeCompile.call(m, s, r);
    const i = s.fragmentShader.indexOf(FIM_DO_ALFA);
    if (i < 0) throw new Error(`ensaio: ${m.name} sem o teste de alfa`);
    s.uniforms.uEspLuz = uLuz;
    s.fragmentShader = `uniform vec3 uEspLuz;\n${s.fragmentShader.slice(0, i + FIM_DO_ALFA.length)}\ngl_FragColor = vec4(diffuseColor.rgb * uEspLuz, 1.0);\n}`;
  };
  e.customProgramCacheKey = () => `${m.customProgramCacheKey()}|espelho`;
  materiais.set(m, e);
  return e;
}

/** O que reflete: flora, faixa da beira, criatura e bichos. A pedra do fundo da água e o chão, não. */
function reflete(o: THREE.Mesh): boolean {
  if (!o.isMesh || Array.isArray(o.material) || !o.material) return false;
  const n = o.material.name;
  if (o.name.startsWith('flora:')) return true;
  if (n === 'grama-beira' || o.name === 'cenario-formas' || o.name === 'microfauna-formas') return true;
  if ((o as unknown as THREE.SkinnedMesh).isSkinnedMesh) return true;
  return ensaio.grama && (n === 'grama' || n === 'grama-cartao');
}

function juntar(o: THREE.Object3D, saida: THREE.Object3D[]): void {
  if (!o.visible) return;
  const m = o as THREE.Mesh;
  if (reflete(m) && (m as unknown as THREE.InstancedMesh).count !== 0) {
    let p = proxies.get(m);
    if (!p) {
      p = Object.create(m, {
        children: { value: [] }, renderOrder: { value: 0 },
        material: { get: () => materialEspelho(m.material as THREE.Material) },
      }) as THREE.Object3D;
      proxies.set(m, p);
    }
    saida.push(p);
  }
  for (const f of o.children) juntar(f, saida);
}

function luzDaCena(cena: THREE.Scene): void {
  uLuz.value.setRGB(0, 0, 0);
  const c = new THREE.Color();
  cena.traverseVisible((o) => {
    const l = o as THREE.HemisphereLight & THREE.DirectionalLight;
    if (l.isHemisphereLight) uLuz.value.add(c.copy(l.color).lerp(l.groundColor, 0.35).multiplyScalar(l.intensity / Math.PI));
    else if ((l as unknown as THREE.AmbientLight).isAmbientLight) uLuz.value.add(c.copy(l.color).multiplyScalar(l.intensity / Math.PI));
    else if (l.isDirectionalLight) uLuz.value.add(c.copy(l.color).multiplyScalar(0.45 * l.intensity / Math.PI));
  });
}

const _m = new THREE.Matrix4();
/** A câmera do espelho para o nível `ref`, e a ida do mundo ao espelho. */
function apontar(cam: THREE.Camera, ref: number): void {
  const f = 1 / (1 + 2 * ensaio.folga), c = cam as THREE.OrthographicCamera;
  camera.projectionMatrix.makeScale(f, f, 1).multiply(c.projectionMatrix);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  uniformsEnsaio.uEspMat.value.multiplyMatrices(camera.projectionMatrix, c.matrixWorldInverse);
  uniformsEnsaio.uEspRef.value = ref;
  // Subida na tela (fração do lado) por unidade de altura; o objeto fica parado e a imagem anda o dobro da água.
  uniformsEnsaio.uEspSobe.value = uniformsEnsaio.uEspMat.value.elements[5] * 1.0;
  _m.makeScale(1, -1, 1).setPosition(0, 2 * ref, 0);
  camera.matrixWorldInverse.multiplyMatrices(c.matrixWorldInverse, _m);
  camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
  camera.layers.mask = cam.layers.mask;
}

function prepararAlvo(w: number, h: number): THREE.WebGLRenderTarget {
  const f = 1 + 2 * ensaio.folga;
  alvo ??= new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  alvo.setSize(Math.ceil(w * f / ensaio.reducao), Math.ceil(h * f / ensaio.reducao));
  uniformsEnsaio.tEspelho.value = alvo.texture;
  return alvo;
}

const _limpo = new THREE.Color();
function limpar(r: THREE.WebGLRenderer): void {
  r.getClearColor(_limpo);
  const a = r.getClearAlpha();
  r.setClearColor(0, 0);
  r.clear(true, true, false);
  r.setClearColor(_limpo, a);
}

/** Antes da cena (como o passe de sombra): no E1, desenha o espelho. */
export function antesDaCenaEnsaio(r: THREE.WebGLRenderer, cena: THREE.Scene, cam: THREE.Camera, w: number, h: number): void {
  const ref = ensaio.ref;
  uniformsEnsaio.uEnsaio.value = { ceu: 0, A: 1, B: 4, C: 2, E1: 3, E2: 3 }[ensaio.modo];
  if (ensaio.modo !== 'E1' || ensaio.quadro++ % ensaio.cada) return;
  cam.updateMatrixWorld();
  apontar(cam, ref);
  luzDaCena(cena);
  const filhos: THREE.Object3D[] = [];
  juntar(cena, filhos);
  const fila = new THREE.Scene();
  fila.matrixWorldAutoUpdate = false;
  fila.children = filhos;
  const auto = r.autoClear, sombra = r.shadowMap.autoUpdate, precisa = r.shadowMap.needsUpdate, i = r.info.render;
  const antes = [i.calls, i.triangles];
  r.autoClear = r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
  r.setRenderTarget(prepararAlvo(w, h));
  limpar(r);
  r.render(fila, camera);
  r.autoClear = auto;
  r.shadowMap.autoUpdate = sombra;
  r.shadowMap.needsUpdate = precisa;
  ensaio.gasto = { chamadas: i.calls - antes[0], triangulos: i.triangles - antes[1], objetos: filhos.length };
}

let pontos: THREE.Points | null = null;
/** No meio da cena, com a cor e a profundidade já copiadas: no E2, espalha os pontos da tela. Solta o alvo. */
export function espalharEnsaio(r: THREE.WebGLRenderer, cam: THREE.Camera, cor: THREE.Texture, prof: THREE.Texture, w: number, h: number, ref: number): void {
  if (ensaio.modo !== 'E2') return;
  apontar(cam, ref);
  if (!pontos) {
    pontos = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, blending: THREE.NoBlending,
      uniforms: { tCor: { value: null }, tProf: { value: null }, uLado: { value: new THREE.Vector2() }, uPasso: { value: 2 }, uVolta: { value: new THREE.Matrix4() }, uIda: { value: new THREE.Matrix4() }, uTam: { value: 1 }, uRef: { value: 0 } },
      vertexShader: /* glsl */`
        uniform highp sampler2D tProf; uniform sampler2D tCor; uniform vec2 uLado; uniform int uPasso; uniform mat4 uVolta, uIda; uniform float uTam, uRef;
        flat out vec3 vCor;
        void main() {
          int larg = int(uLado.x) / uPasso;
          ivec2 p = ivec2(gl_VertexID % larg, gl_VertexID / larg) * uPasso;
          float d = texelFetch(tProf, p, 0).x;
          vec4 c = texelFetch(tCor, p, 0);
          vCor = c.rgb;
          gl_PointSize = uTam;
          vec4 m = uVolta * vec4((vec2(p) + 0.5) / uLado * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          m /= m.w;
          // Leito e folha que boia (alfa), céu e o que está abaixo da água não refletem.
          gl_Position = c.a < 0.5 || d >= 1.0 || m.y < uRef + 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : uIda * vec4(m.xyz, 1.0);
        }`,
      fragmentShader: 'flat in vec3 vCor; out vec4 cor; void main() { cor = vec4(vCor, 1.0); }',
    }));
    pontos.frustumCulled = false;
  }
  const u = (pontos.material as THREE.ShaderMaterial).uniforms, k = ensaio.passoPontos;
  u.tCor.value = cor; u.tProf.value = prof; u.uLado.value.set(w, h); u.uPasso.value = k; u.uRef.value = ref;
  // Um ponto cobre o passo dele, com um texel de sobra contra furos.
  u.uTam.value = Math.max(1, Math.ceil(k / ensaio.reducao)) + (ensaio.reducao <= k ? 1 : 0);
  u.uVolta.value.copy((cam as THREE.OrthographicCamera).projectionMatrixInverse).premultiply(cam.matrixWorld);
  u.uIda.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const n = Math.floor(w / k) * Math.floor(h / k), g = pontos.geometry;
  // O three pede um atributo para saber quantos vértices há; o shader só usa `gl_VertexID`.
  if (g.getAttribute('position')?.count !== n) g.setAttribute('position', new THREE.BufferAttribute(new Uint8Array(n * 3), 3));
  r.setRenderTarget(prepararAlvo(w, h));
  limpar(r);
  r.renderBufferDirect(camera, null as unknown as THREE.Scene, g, pontos.material as THREE.Material, pontos, null as unknown as THREE.GeometryGroup);
  ensaio.gasto = { chamadas: 1, triangulos: 0, objetos: n };
}
