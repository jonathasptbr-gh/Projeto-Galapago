import * as THREE from 'three';
import { ALFA_BEIRA } from './grama_textura';
import { atlasDaBeira } from './grama_view';
import { MANCHA_CONTATO, MANCHA_PADRAO, PASSO_SOMBRA_MOITA, manchaComSol } from './sim/mapa/mancha_contato';
import { smoothstep } from './sim/rng';

/**
 * R14: a MANCHA DE CONTATO (`sim/mapa/mancha_contato`), a sombra do sol do
 * arbusto e a sombra das moitas da beira.
 *
 * R14c (TG1): a mancha saiu das plantas (a malha por chunk), da moita da
 * beira, das flores, da rasteira e dos bichos — ficam só com a sombra do sol.
 * Resta a mancha de PONTO dos cogumelos (`materialPonto`), aprovada, no
 * padrão A fixo (`MANCHA_PADRAO`). O disco fica em TRÊS camadas de altura
 * (`MANCHA_CONTATO.camadas`) e multiplica a cor da tela com teste de
 * profundidade, então escurece só o que está ABAIXO dela: o chão leva as três
 * e a grama em volta escurece a partir da base. O sol (o desvio para o lado
 * oposto e a volta ao pé sem sol) vem por uniform.
 */

/**
 * O sol na mancha: `sol` 0–1 (0 no céu fechado e à noite) e o rumo, no chão,
 * para onde a sombra cai (o oposto do sol). O `main` atualiza a cada quadro
 * (`atualizarSolDaMancha`).
 */
export const SOL_MANCHA = {
  sol: 1,
  dir: new THREE.Vector2(0, 1),
};

/**
 * SOMBRA DO ARBUSTO (R14, aprovada a NOVA no TG1 e fixa no R14c): a sombra do
 * sol do arbusto, do sub-bosque e da samambaia sai `LARGURA_SOMBRA_ARBUSTO` ×
 * mais larga em volta do pé (`flora_detalhada.criarSombraArbusto`, só no passe
 * de sombra; a ANTIGA era 1 = o desenho da planta).
 */
export const LARGURA_SOMBRA_ARBUSTO = 1.3;

/**
 * `forcaSolVisivel` do céu (0–1: o sol que de fato chega, com a nuvem) vira o
 * sol da mancha; `dirSol` é a direção do astro (do chão para o sol).
 */
export function solDaMancha(forcaSolVisivel: number): number {
  return smoothstep(0, 1, (forcaSolVisivel - 0.35) / 0.45);
}

export function atualizarSolDaMancha(forcaSolVisivel: number, dirSol: { x: number; z: number }): void {
  SOL_MANCHA.sol = solDaMancha(forcaSolVisivel);
  const n = Math.hypot(dirSol.x, dirSol.z);
  if (n > 1e-3) SOL_MANCHA.dir.set(-dirSol.x / n, -dirSol.z / n);
}

/** Depois do chão e da grama (opacos), antes da água (3) e da faixa do junco (4). */
export const ORDEM_MANCHA = 1;

/**
 * R14b: a camada do three das malhas SÓ DE SOMBRA (a das moitas da
 * beira). A câmera principal (e a da água) vê só a camada 0, então ela não
 * entra no desenho; a câmera da sombra do sol liga as duas (`ceu_view`).
 */
export const CAMADA_SO_SOMBRA = 1;

/**
 * A sombra do sol das moitas da beira de um chunk (`null` sem moita): os
 * tufos de `sim/mapa/mancha_contato.sombraDasMoitas`, recortados pelo atlas
 * da beira, só no passe de sombra. Estática (vai ao mapa guardado).
 */
export function malhaSombraMoitas(dados: Float32Array | undefined): THREE.Mesh | null {
  if (!dados?.length) return null;
  const n = dados.length / PASSO_SOMBRA_MOITA;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const o = i * PASSO_SOMBRA_MOITA;
    pos[i * 3] = dados[o];
    pos[i * 3 + 1] = dados[o + 1];
    pos[i * 3 + 2] = dados[o + 2];
    uv[i * 2] = dados[o + 3];
    uv[i * 2 + 1] = dados[o + 4];
  }
  const indice = new (n > 65535 ? Uint32Array : Uint16Array)((n / 4) * 6);
  for (let v = 0, k = 0; v < n; v += 4) {
    indice[k++] = v;
    indice[k++] = v + 1;
    indice[k++] = v + 2;
    indice[k++] = v;
    indice[k++] = v + 2;
    indice[k++] = v + 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(indice, 1));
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
/**
 * Nunca desenhado na cor (a camada fica fora da câmera). O passe de sombra usa o
 * de profundidade padrão, que o three veste com o `map` e o `alphaTest` daqui.
 */
function materialSoSombra(): THREE.MeshBasicMaterial {
  soSombra ??= new THREE.MeshBasicMaterial({
    name: 'sombra-moita-beira', map: atlasDaBeira(), alphaTest: ALFA_BEIRA,
    colorWrite: false, depthWrite: false, side: THREE.DoubleSide,
  });
  return soSombra;
}

// --- R14b: a mancha de PONTO (R14c: só os cogumelos) --------------------------

/** Lados do disco da mancha de ponto. */
const LADOS_PONTO = 6;

let geoPonto: THREE.BufferGeometry | null = null;
/**
 * O disco da mancha de ponto, nas 3 camadas: por vértice `aDisco` = (u, camada)
 * — o miolo em u = −1, o anel do raio em u = 0 e o de fora (2 raios) em u = 1,
 * a medida `u` da mancha (em raios além da borda).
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
 * chão (a translação) e o raio (a escala x); `escala` aumenta o disco (× o
 * raio da instância). A força e o alcance são os do padrão A
 * (`MANCHA_PADRAO`) com o sol (`manchaComSol`), os pesos das camadas e o oco
 * da de cima.
 */
export function materialPonto(nome: string, escala = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: nome,
    uniforms: {
      // Lidos a cada desenho: o sol muda sem recompilar.
      uForca: { get value(): number { return manchaComSol(MANCHA_PADRAO, SOL_MANCHA.sol).forca; } },
      uAlcance: { get value(): number { return manchaComSol(MANCHA_PADRAO, SOL_MANCHA.sol).alcance; } },
      uDesvio: { get value(): number { return manchaComSol(MANCHA_PADRAO, SOL_MANCHA.sol).desvio; } },
      uDirSombra: { value: SOL_MANCHA.dir },
      uCamadas: { value: new THREE.Vector3(...MANCHA_CONTATO.camadas) },
      uPesos: { value: new THREE.Vector3(...MANCHA_CONTATO.pesos) },
      uOco: { value: new THREE.Vector2(...MANCHA_CONTATO.oco) },
      uEscala: { value: escala },
    },
    vertexShader: `attribute vec2 aDisco;
uniform float uDesvio;
uniform vec2 uDirSombra;
uniform vec3 uCamadas;
uniform vec3 uPesos;
uniform vec2 uOco;
uniform float uEscala;
varying float vU;
varying float vPeso;
void main() {
  float c = aDisco.y;
  float h = c < 0.5 ? uCamadas.x : (c < 1.5 ? uCamadas.y : uCamadas.z);
  vPeso = c < 0.5 ? uPesos.x : (c < 1.5 ? uPesos.y : uPesos.z * smoothstep(uOco.x, uOco.y, aDisco.x));
  float raio = length(instanceMatrix[0].xyz) * uEscala;
  vec3 p = instanceMatrix[3].xyz + vec3(position.x * raio, h, position.z * raio);
  p.xz += uDirSombra * (uDesvio * raio);
  vU = aDisco.x;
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
}
