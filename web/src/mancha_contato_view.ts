import * as THREE from 'three';
import { FLOATS_MANCHA, MANCHA_CONTATO, PRESETS_MANCHA, manchaComSol, type NomePresetMancha } from './sim/mapa/mancha_contato';
import { CRESCE_MAX } from './sim/mapa/grama_chunk';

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
export const SOL_MANCHA = {
  sol: 1,
  dir: new THREE.Vector2(0, 1),
  /** R14b: quanto a sombra anda no chão por metro de altura (horizontal ÷ vertical do sol, até 4): o voador. */
  inclina: 1,
};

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

export function atualizarSolDaMancha(forcaSolVisivel: number, dirSol: { x: number; y?: number; z: number }): void {
  SOL_MANCHA.sol = solDaMancha(forcaSolVisivel);
  const n = Math.hypot(dirSol.x, dirSol.z);
  if (n > 1e-3) SOL_MANCHA.dir.set(-dirSol.x / n, -dirSol.z / n);
  if (dirSol.y !== undefined) SOL_MANCHA.inclina = Math.min(4, n / Math.max(dirSol.y, 0.25));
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
      uPesos: { value: new THREE.Vector3(...MANCHA_CONTATO.pesos) },
      uOco: { value: new THREE.Vector2(...MANCHA_CONTATO.oco) },
    },
    vertexShader: `attribute vec3 aMancha;
uniform float uDesvio;
uniform vec2 uDirSombra;
uniform vec3 uCamadas;
uniform vec3 uPesos;
uniform vec2 uOco;
varying float vU;
varying float vPeso;
void main() {
  float h = gl_InstanceID == 0 ? uCamadas.x : (gl_InstanceID == 1 ? uCamadas.y : uCamadas.z);
  // R14b: a parte da camada (expoente); a de cima é oca debaixo da planta (\`pesoDaCamada\`).
  vPeso = gl_InstanceID == 0 ? uPesos.x : (gl_InstanceID == 1 ? uPesos.y : uPesos.z * smoothstep(uOco.x, uOco.y, aMancha.x));
  vec3 p = position;
  p.xz += uDirSombra * (uDesvio * aMancha.y);
  // As alturas crescem com a grama do lugar (a da beira é mais alta).
  p.y += h * aMancha.z;
  vU = aMancha.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `uniform float uForca;
uniform float uAlcance;
varying float vU;
varying float vPeso;
void main() {
  float e = uForca * (1.0 - smoothstep(0.0, uAlcance, vU));
  // Cada camada leva a parte dela (os pesos somam 1): o chão, debaixo das três, fica com e.
  float s = 1.0 - pow(max(1.0 - e, 0.0), vPeso);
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
  g.setAttribute('aMancha', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  g.computeBoundingBox();
  // A caixa cobre as camadas e o desvio do sol.
  const caixa = g.boundingBox!;
  // A camada de cima na grama mais alta da beira (×`CRESCE_MAX`).
  caixa.max.y += MANCHA_CONTATO.camadas[MANCHA_CONTATO.camadas.length - 1] * CRESCE_MAX;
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

/**
 * R14b: a camada do three das malhas SÓ DE SOMBRA (a casca das moitas da
 * beira). A câmera principal (e a da água) vê só a camada 0, então a casca não
 * entra no desenho; a câmera da sombra do sol liga as duas (`ceu_view`).
 */
export const CAMADA_SO_SOMBRA = 1;

/**
 * R14b: a sombra do sol das moitas da beira de um chunk (`null` sem moita):
 * a casca de `sim/mapa/mancha_contato.sombraDasMoitas`, com o material de
 * profundidade padrão, só no passe de sombra. Estática (vai ao mapa guardado).
 */
export function malhaSombraMoitas(dados: Float32Array | undefined): THREE.Mesh | null {
  if (!dados?.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(dados, 3));
  g.computeBoundingSphere();
  const malha = new THREE.Mesh(g, materialSoSombra());
  malha.name = 'sombra-moita-beira';
  malha.layers.set(CAMADA_SO_SOMBRA);
  malha.castShadow = true;
  malha.receiveShadow = false;
  malha.matrixAutoUpdate = false;
  malha.updateMatrix();
  return malha;
}

let soSombra: THREE.MeshBasicMaterial | null = null;
/** Nunca desenhado na cor (a camada fica fora da câmera); o passe de sombra usa o de profundidade padrão. */
function materialSoSombra(): THREE.MeshBasicMaterial {
  soSombra ??= new THREE.MeshBasicMaterial({ name: 'sombra-moita-beira', colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  return soSombra;
}

// --- R14b: a mancha de PONTO (cogumelos e bichos) ------------------------------

/** Lados do disco da mancha de ponto. */
const LADOS_PONTO = 6;
/** Triângulos de uma mancha de ponto: 3 camadas × (miolo em leque + anel). */
export const TRIANGULOS_PONTO = MANCHA_CONTATO.camadas.length * LADOS_PONTO * 3;

let geoPonto: THREE.BufferGeometry | null = null;
/**
 * O disco da mancha de ponto, nas 3 camadas: por vértice `aDisco` = (u, camada)
 * — o miolo em u = −1, o anel do raio em u = 0 e o de fora (2 raios) em u = 1,
 * a mesma medida da mancha das plantas (`campoDaMancha`).
 */
export function geometriaPonto(): THREE.BufferGeometry {
  if (geoPonto) return geoPonto;
  const pos: number[] = [];
  const disco: number[] = [];
  const v = (r: number, a: number, u: number, c: number): void => {
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    disco.push(u, c);
  };
  for (let c = 0; c < MANCHA_CONTATO.camadas.length; c++) {
    for (let j = 0; j < LADOS_PONTO; j++) {
      const a = (j / LADOS_PONTO) * Math.PI * 2, b = ((j + 1) / LADOS_PONTO) * Math.PI * 2;
      v(0, 0, -1, c); v(1, b, 0, c); v(1, a, 0, c);
      v(1, a, 0, c); v(1, b, 0, c); v(2, a, 1, c);
      v(2, a, 1, c); v(1, b, 0, c); v(2, b, 1, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDisco', new THREE.Float32BufferAttribute(disco, 2));
  g.name = 'mancha-ponto';
  geoPonto = g;
  return g;
}

/**
 * O material da mancha de ponto: a instância (`instanceMatrix`) dá o pé no
 * chão (a translação) e o raio (a escala x); com `extra`, o atributo por
 * instância `aExtra` = (força ×, quanto a sombra anda para o lado oposto ao
 * sol, em u: o voador alto). `escala` aumenta o disco (× o raio da instância).
 * Mesma conta da mancha das plantas: força e alcance do preset, o sol, os
 * pesos das camadas e o oco da de cima.
 */
export function materialPonto(nome: string, extra: boolean, escala = 1): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: nome,
    defines: extra ? { MANCHA_EXTRA: '' } : {},
    uniforms: {
      uForca: materialMancha().uniforms.uForca,
      uAlcance: materialMancha().uniforms.uAlcance,
      uDesvio: materialMancha().uniforms.uDesvio,
      uDirSombra: { value: SOL_MANCHA.dir },
      uCamadas: { value: new THREE.Vector3(...MANCHA_CONTATO.camadas) },
      uPesos: { value: new THREE.Vector3(...MANCHA_CONTATO.pesos) },
      uOco: { value: new THREE.Vector2(...MANCHA_CONTATO.oco) },
      uEscala: { value: escala },
    },
    vertexShader: `attribute vec2 aDisco;
#ifdef MANCHA_EXTRA
attribute vec2 aExtra;
#endif
uniform float uDesvio;
uniform vec2 uDirSombra;
uniform vec3 uCamadas;
uniform vec3 uPesos;
uniform vec2 uOco;
uniform float uEscala;
varying float vU;
varying float vPeso;
varying float vForca;
void main() {
  float c = aDisco.y;
  float h = c < 0.5 ? uCamadas.x : (c < 1.5 ? uCamadas.y : uCamadas.z);
  vPeso = c < 0.5 ? uPesos.x : (c < 1.5 ? uPesos.y : uPesos.z * smoothstep(uOco.x, uOco.y, aDisco.x));
  float raio = length(instanceMatrix[0].xyz) * uEscala;
  vec3 p = instanceMatrix[3].xyz + vec3(position.x * raio, h, position.z * raio);
  float anda = uDesvio * raio;
  vForca = 1.0;
#ifdef MANCHA_EXTRA
  vForca = aExtra.x;
  anda += aExtra.y;
  // A escala y da instância é a altura das camadas (a grama do lugar).
  p.y += h * (instanceMatrix[1][1] - 1.0);
#endif
  p.xz += uDirSombra * anda;
  vU = aDisco.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`,
    fragmentShader: `uniform float uForca;
uniform float uAlcance;
varying float vU;
varying float vPeso;
varying float vForca;
void main() {
  float e = uForca * vForca * (1.0 - smoothstep(0.0, uAlcance, vU));
  float s = 1.0 - pow(max(1.0 - e, 0.0), vPeso);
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
  // OFF (força 0) sai da lista de desenho, como a mancha das plantas.
  Object.defineProperty(m, 'visible', { configurable: true, get: (): boolean => ESTILO_MANCHA.forca > 0, set: (): void => {} });
  return m;
}
