import * as THREE from 'three';
import { FLOATS_MANCHA, MANCHA_CONTATO, PRESETS_MANCHA, manchaComSol, type NomePresetMancha } from './sim/mapa/mancha_contato';

/**
 * R14: a MANCHA DE CONTATO das plantas baixas sem sombra do sol
 * (`sim/mapa/mancha_contato`) e a chave da SOMBRA DO ARBUSTO.
 *
 * A malha de cada chunk vem do worker (`FloraChunk.mancha`): por vértice o
 * chão, a distância em raios até a planta (unida entre as plantas) e o raio.
 * É desenhada TRÊS vezes numa chamada (`InstancedBufferGeometry` de 3, sem
 * atributo por instância): cada cópia (`gl_InstanceID`) fica numa altura
 * (`MANCHA_CONTATO.camadas`) e multiplica a cor da tela com teste de
 * profundidade, então escurece só o que está ABAIXO dela: o chão leva as três
 * e a grama e a flor dentro da mancha escurecem a partir da base, sem mexer
 * no shader delas. Força, alcance e o sol (o desvio para o lado oposto e a
 * volta ao pé sem sol) são uniforms: os presets trocam sem refazer a malha.
 */

/** O preset em uso (botão MANCHA DE CONTATO: A → B → C → OFF). */
export const ESTILO_MANCHA = { nome: 'A' as NomePresetMancha, forca: 0.6 as number, alcance: 0.9 as number };

/**
 * O sol na mancha: `sol` 0–1 (0 no céu fechado e à noite) e o rumo, no chão,
 * para onde a sombra cai (o oposto do sol). O `main` atualiza a cada quadro
 * (`atualizarSolDaMancha`).
 */
export const SOL_MANCHA = { sol: 1, dir: new THREE.Vector2(0, 1) };

/**
 * SOMBRA DO ARBUSTO (teste): NOVA = a sombra do sol do arbusto, do sub-bosque
 * e da samambaia sai `LARGURA_SOMBRA_ARBUSTO` × mais larga em volta do pé
 * (`flora_detalhada.criarSombraArbusto`, só no passe de sombra); ANTIGA = o
 * desenho da planta, como antes.
 */
export const SOMBRA_ARBUSTO = { nova: true };
/** A abertura horizontal da malha do arbusto no passe de sombra (1 = como antes). */
export const LARGURA_SOMBRA_ARBUSTO = 1.3;

/**
 * `forcaSolVisivel` do céu (0–1: o sol que de fato chega, com a nuvem) vira o
 * sol da mancha; `dirSol` é a direção do astro (do chão para o sol).
 */
export function solDaMancha(forcaSolVisivel: number): number {
  const t = Math.min(1, Math.max(0, (forcaSolVisivel - 0.35) / 0.45));
  return t * t * (3 - 2 * t);
}

export function atualizarSolDaMancha(forcaSolVisivel: number, dirSol: { x: number; z: number }): void {
  SOL_MANCHA.sol = solDaMancha(forcaSolVisivel);
  const n = Math.hypot(dirSol.x, dirSol.z);
  if (n > 1e-3) SOL_MANCHA.dir.set(-dirSol.x / n, -dirSol.z / n);
}

/** Troca o preset (o nome fora da lista vai à A). */
export function aplicarPresetMancha(nome: string): void {
  const p = PRESETS_MANCHA.find((x) => x.nome === nome) ?? PRESETS_MANCHA[0];
  ESTILO_MANCHA.nome = p.nome;
  ESTILO_MANCHA.forca = p.forca;
  ESTILO_MANCHA.alcance = p.alcance;
}

/** Depois do chão e da grama (opacos), antes da água (3) e da faixa do junco (4). */
export const ORDEM_MANCHA = 1;

let material: THREE.ShaderMaterial | null = null;

/** O material da mancha (um só para todos os chunks). */
export function materialMancha(): THREE.ShaderMaterial {
  if (material) return material;
  const m = new THREE.ShaderMaterial({
    name: 'mancha-contato',
    uniforms: {
      // Lidos a cada desenho: o preset e o sol mudam sem recompilar.
      uForca: { get value(): number { return manchaComSol(ESTILO_MANCHA, SOL_MANCHA.sol).forca; } },
      uAlcance: { get value(): number { return manchaComSol(ESTILO_MANCHA, SOL_MANCHA.sol).alcance; } },
      uDesvio: { get value(): number { return manchaComSol(ESTILO_MANCHA, SOL_MANCHA.sol).desvio; } },
      uDirSombra: { value: SOL_MANCHA.dir },
      uCamadas: { value: new THREE.Vector3(...MANCHA_CONTATO.camadas) },
    },
    vertexShader: `attribute vec2 aMancha;
uniform float uDesvio;
uniform vec2 uDirSombra;
uniform vec3 uCamadas;
varying float vU;
void main() {
  float h = gl_InstanceID == 0 ? uCamadas.x : (gl_InstanceID == 1 ? uCamadas.y : uCamadas.z);
  vec3 p = position;
  p.xz += uDirSombra * (uDesvio * aMancha.y);
  p.y += h;
  vU = aMancha.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `uniform float uForca;
uniform float uAlcance;
varying float vU;
void main() {
  float e = uForca * (1.0 - smoothstep(0.0, uAlcance, vU));
  // Cada uma das 3 camadas leva a raiz cúbica: o chão, debaixo das três, fica com e.
  float s = 1.0 - pow(max(1.0 - e, 0.0), 1.0 / 3.0);
  gl_FragColor = vec4(vec3(1.0 - s), 1.0);
}`,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  // OFF (força 0) sai da lista de desenho.
  Object.defineProperty(m, 'visible', { configurable: true, get: (): boolean => ESTILO_MANCHA.forca > 0, set: (): void => {} });
  material = m;
  return m;
}

/** A malha da mancha de um chunk (`null` sem mancha). */
export function malhaMancha(dados: Float32Array | undefined): THREE.Mesh | null {
  if (!dados || dados.length < FLOATS_MANCHA * 3) return null;
  const buf = new THREE.InterleavedBuffer(dados, FLOATS_MANCHA);
  const g = new THREE.InstancedBufferGeometry();
  g.instanceCount = MANCHA_CONTATO.camadas.length;
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('aMancha', new THREE.InterleavedBufferAttribute(buf, 2, 3));
  g.computeBoundingBox();
  // A caixa cobre as camadas e o desvio do sol.
  const caixa = g.boundingBox!;
  caixa.max.y += MANCHA_CONTATO.camadas[MANCHA_CONTATO.camadas.length - 1];
  caixa.expandByVector(new THREE.Vector3(0.6, 0, 0.6));
  g.boundingSphere = caixa.getBoundingSphere(new THREE.Sphere());
  const malha = new THREE.Mesh(g, materialMancha());
  malha.name = 'mancha-contato';
  malha.renderOrder = ORDEM_MANCHA;
  malha.castShadow = false;
  malha.receiveShadow = false;
  malha.matrixAutoUpdate = false;
  malha.updateMatrix();
  return malha;
}
