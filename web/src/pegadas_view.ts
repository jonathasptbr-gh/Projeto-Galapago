/**
 * PEGADAS NA LAMA — DESENHO (P1). A regra (onde e quando nasce e some cada
 * marca) é da `sim/pegadas.ts`; aqui só se desenha.
 *
 * As marcas vivas são pintadas numa textura própria (`TAM_TEX`² texels RG8,
 * cobrindo `AREA` unidades em volta do animal, ~2,3 cm por texel), um quad
 * instanciado por marca com o desenho da pata (almofada e quatro dedos, com
 * as unhas do canídeo) e mistura MAX: R é a fundura, G o rebordo. A casca de lama
 * (`relevo_view`) lê essa textura e, SÓ onde ela já desenha lama, escurece e
 * afunda a marca pela normal (a malha tem 1 vértice a cada 0,5 u e não cava
 * uma pata de 10 cm). Fora da lama a marca não aparece.
 *
 * Custo: a textura só é repintada quando a lista muda (marca nova ou que sai),
 * quando a área anda, e a cada `CADENCIA_DESBOTA` s enquanto houver marcas
 * (o desbotar). Cada repintura é um quad por marca (no máximo `max` da regra)
 * num alvo de 2 MB (8 na tela larga); nenhum upload da CPU.
 */

import * as THREE from 'three';
import { CORPO_INTEIRO, type Pegada } from './sim/pegadas';
import { VISTA_LARGA } from './sim/vista_larga';

/** Lado da área pintada, em unidades de mundo; na tela larga, o dobro (a mesma finura). */
const AREA = 24;
/** Texels por lado da textura (na tela larga, o dobro). */
const TAM_TEX = 1024;
/** Repinta o desbotar a cada tanto (s reais). */
const CADENCIA_DESBOTA = 0.5;
/** Teto de quads por repintura (a regra corta antes). */
const MAX_QUADS = 512;

/** Uniforms compartilhados com a casca (por referência). */
export interface PegadasUniforms {
  tPegadas: THREE.IUniform<THREE.Texture>;
  uPegadasOrigem: THREE.IUniform<THREE.Vector2>;
  uPegadasTam: THREE.IUniform<number>;
}

function texturaVazia(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Os uniforms vivos: a casca os pega na criação, a vista os atualiza. */
export const UNIFORMS_PEGADAS: PegadasUniforms = {
  tPegadas: { value: texturaVazia() },
  uPegadasOrigem: { value: new THREE.Vector2(-1e6, -1e6) },
  uPegadasTam: { value: AREA },
};

/**
 * GLSL da casca: fundura da marca (R) e o rebordo de lama empurrada (G),
 * 0..1, no ponto de mundo. Fora da área, 0.
 */
export const PEGADAS_GLSL = `
uniform sampler2D tPegadas;
uniform vec2 uPegadasOrigem;
uniform float uPegadasTam;
vec2 pegadaEm(vec2 xz) {
  vec2 uv = (xz - uPegadasOrigem) / uPegadasTam;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec2(0.0);
  return texture2D(tPegadas, uv).rg;
}
`;

const VERTICE = `
attribute vec4 aMarca;   // x, z, rumo, tamanho
attribute vec2 aForca;   // força, e quem marca: trás (0), frente (1) ou o corpo inteiro (2)
attribute float aVaria;  // 0..1, variação da marca
uniform vec2 uOrigem;
uniform float uTam;
varying vec2 vLocal;
varying float vForca;
varying float vFrente;
varying float vVaria;
void main() {
  vLocal = position.xy;
  vForca = aForca.x;
  vFrente = aForca.y;
  vVaria = aVaria;
  float c = cos(aMarca.z), s = sin(aMarca.z);
  // position.x ao longo do rumo, position.y de lado; o quad é a pata ±0,6.
  float t = aMarca.w;
  vec2 frente = vec2(c, s), lado = vec2(-s, c);
  vec2 xz = aMarca.xy + frente * position.x * t + lado * position.y * t * 0.95;
  vec2 uv = (xz - uOrigem) / uTam;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * A pata em coordenadas da marca (x para a frente, y de lado, em
 * comprimentos de pata): almofada em coração atrás, quatro dedos ovais na
 * frente (os do meio adiante) e o pontinho da unha de cada um. A dianteira
 * é mais aberta que a traseira.
 */
const FRAGMENTO = `
varying vec2 vLocal;
varying float vForca;
varying float vFrente;
varying float vVaria;
float bolha(vec2 p, vec2 c, vec2 r) {
  vec2 d = (p - c) / r;
  return 1.0 - smoothstep(0.55, 1.0, dot(d, d));
}
void main() {
  vec2 p = vLocal;
  float inteiro = step(1.5, vFrente), abre = mix(0.86, 1.0, min(vFrente, 1.0)) * (0.95 + 0.1 * vVaria);
  p.y /= abre;
  // Almofada (dois lobos atrás).
  float m = bolha(p, vec2(-0.16, 0.0), vec2(0.17, 0.2));
  m = max(m, bolha(p, vec2(-0.25, -0.08), vec2(0.1, 0.11)));
  m = max(m, bolha(p, vec2(-0.25, 0.08), vec2(0.1, 0.11)));
  // Dedos: os do meio mais à frente.
  m = max(m, bolha(p, vec2(0.17, -0.07), vec2(0.1, 0.075)));
  m = max(m, bolha(p, vec2(0.17, 0.07), vec2(0.1, 0.075)));
  m = max(m, bolha(p, vec2(0.06, -0.21), vec2(0.09, 0.07)));
  m = max(m, bolha(p, vec2(0.06, 0.21), vec2(0.09, 0.07)));
  // Unhas: pontos rasos adiante dos dedos do meio.
  float u = max(bolha(p, vec2(0.3, -0.08), vec2(0.035, 0.03)), bolha(p, vec2(0.3, 0.08), vec2(0.035, 0.03)));
  m = max(m, u * 0.6);
  m = mix(m, bolha(p, vec2(0.0), vec2(0.48)), inteiro);
  // Rebordo: a lama empurrada para fora, um anel raso em volta da marca.
  float rebordo = clamp(bolha(p, vec2(-0.02, 0.0), vec2(0.5, 0.42)) - m * 1.6, 0.0, 1.0) * 0.7;
  float f = m * vForca;
  float r = rebordo * vForca;
  if (f + r <= 0.002) discard;
  gl_FragColor = vec4(f, r, 0.0, 1.0);
}`;

/** Hash 0..1 por id (a mesma marca sempre com a mesma variação). */
function variacao(id: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export interface PegadasView {
  /** Põe a área em volta de `(cx, cz)` e repinta se precisar. */
  atualizar(renderer: THREE.WebGLRenderer, marcas: readonly Pegada[], versao: number, cx: number, cz: number, dt: number): void;
  /** Quantas repinturas desde o início (para medir). */
  readonly repinturas: number;
  /** O alvo pintado (depuração: `readRenderTargetPixels`). */
  readonly alvo: THREE.WebGLRenderTarget;
  /**
   * AC18: compila o programa da pintura (com o alvo dela) no aquecimento do
   * boot; sem isto ele compilava na primeira pegada na lama.
   */
  aquecer(renderer: THREE.WebGLRenderer): void;
  /** O alvo voltou vazio (contexto WebGL perdido): a próxima `atualizar` pinta tudo de novo. */
  repintar(): void;
  dispose(): void;
}

export function criarPegadasView(): PegadasView {
  const alvo = new THREE.WebGLRenderTarget(TAM_TEX, TAM_TEX, {
    format: THREE.RGFormat,
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  UNIFORMS_PEGADAS.tPegadas.value = alvo.texture;

  // Quad de −0,6 a 0,6 (comprimentos de pata) em x e y.
  const base = new THREE.PlaneGeometry(1.2, 1.2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  const marca = new THREE.InstancedBufferAttribute(new Float32Array(MAX_QUADS * 4), 4);
  const forca = new THREE.InstancedBufferAttribute(new Float32Array(MAX_QUADS * 2), 2);
  const varia = new THREE.InstancedBufferAttribute(new Float32Array(MAX_QUADS), 1);
  marca.setUsage(THREE.DynamicDrawUsage);
  forca.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aMarca', marca);
  geo.setAttribute('aForca', forca);
  geo.setAttribute('aVaria', varia);
  geo.instanceCount = 0;

  const uOrigem = { value: new THREE.Vector2() };
  const uTam = { value: AREA };
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERTICE,
    fragmentShader: FRAGMENTO,
    uniforms: { uOrigem, uTam },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  const cena = new THREE.Scene();
  cena.add(mesh);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const limpa = new THREE.Color(0, 0, 0);
  const corAntes = new THREE.Color();

  let area = AREA;
  let versaoPintada = -1;
  let ox = Number.NaN, oz = Number.NaN;
  let desde = 0;
  let pintadaVazia = true;
  let repinturas = 0;

  const pintar = (renderer: THREE.WebGLRenderer, marcas: readonly Pegada[]): void => {
    let n = 0;
    const meia = area / 2 + 0.2;
    const cx = ox + area / 2, cz = oz + area / 2;
    // Da mais nova para a mais velha: o teto corta as velhas.
    for (let i = marcas.length - 1; i >= 0 && n < MAX_QUADS; i--) {
      const m = marcas[i];
      if (Math.abs(m.x - cx) > meia || Math.abs(m.z - cz) > meia) continue;
      marca.array[n * 4] = m.x;
      marca.array[n * 4 + 1] = m.z;
      marca.array[n * 4 + 2] = m.rumo;
      marca.array[n * 4 + 3] = m.tamanho;
      forca.array[n * 2] = m.forca;
      forca.array[n * 2 + 1] = m.pata === CORPO_INTEIRO ? 2 : m.pata < 2 ? 1 : 0;
      varia.array[n] = variacao(m.id);
      n++;
    }
    geo.instanceCount = n;
    marca.needsUpdate = true;
    forca.needsUpdate = true;
    varia.needsUpdate = true;
    uOrigem.value.set(ox, oz);
    UNIFORMS_PEGADAS.uPegadasOrigem.value.set(ox, oz);
    const antes = renderer.getRenderTarget();
    renderer.getClearColor(corAntes);
    const alfaAntes = renderer.getClearAlpha();
    const autoAntes = renderer.autoClear;
    renderer.setRenderTarget(alvo);
    renderer.setClearColor(limpa, 1);
    renderer.clear(true, false, false);
    if (n > 0) {
      renderer.autoClear = false;
      renderer.render(cena, camera);
    }
    renderer.autoClear = autoAntes;
    renderer.setClearColor(corAntes, alfaAntes);
    renderer.setRenderTarget(antes);
    pintadaVazia = n === 0;
    repinturas++;
  };

  return {
    atualizar(renderer, marcas, versao, cx, cz, dt) {
      desde += dt;
      const vezes = VISTA_LARGA.aMais > 0 ? 2 : 1;
      if (area !== AREA * vezes) {
        // Girou o aparelho: o alvo novo nasce vazio e é pintado agora.
        area = AREA * vezes;
        alvo.setSize(TAM_TEX * vezes, TAM_TEX * vezes);
        uTam.value = area;
        UNIFORMS_PEGADAS.uPegadasTam.value = area;
        versaoPintada = -1;
        pintadaVazia = false;
        ox = Number.NaN;
      }
      // A área anda em degraus de ¼ do lado (não a cada quadro).
      const passo = area / 4;
      const nx = Math.round((cx - area / 2) / passo) * passo;
      const nz = Math.round((cz - area / 2) / passo) * passo;
      const andou = nx !== ox || nz !== oz;
      if (andou) {
        ox = nx;
        oz = nz;
      }
      const mudou = versao !== versaoPintada;
      const desbota = marcas.length > 0 && desde >= CADENCIA_DESBOTA;
      if (!mudou && !desbota && !(andou && marcas.length > 0)) {
        if (andou) UNIFORMS_PEGADAS.uPegadasOrigem.value.set(ox, oz);
        return;
      }
      if (marcas.length === 0 && pintadaVazia && !andou) {
        versaoPintada = versao;
        return;
      }
      pintar(renderer, marcas);
      versaoPintada = versao;
      desde = 0;
    },
    get repinturas() {
      return repinturas;
    },
    alvo,
    aquecer(renderer) {
      const antes = renderer.getRenderTarget();
      renderer.setRenderTarget(alvo);
      renderer.compile(cena, camera);
      renderer.setRenderTarget(antes);
    },
    repintar() {
      versaoPintada = -1;
      pintadaVazia = false;
    },
    dispose() {
      alvo.dispose();
      geo.dispose();
      base.dispose();
      mat.dispose();
    },
  };
}
