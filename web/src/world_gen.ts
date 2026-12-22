import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WindUniforms, WolfActor } from './world';
import { criarLeitorPatas } from './patas_lobo';
import { faseNaTroca, RITMO_MAX, RITMO_MIN } from './sim/pegadas';
import { baseNaPegada } from './sim/mapa/altura_jogo';
import { type Arvore, type Especie } from './sim/natureza';
import terrenosJson from '../../dados/terrenos.json';
import superficieJson from '../../dados/superficie.json';
import { type ChaoUniforms } from './chao_view';
import { aplicarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, type UniformesOclusao } from './oclusao_view';
import { urlDoArquivo } from './arquivos';

/**
 * PEÇAS DE CENA A PARTIR DA SIM, usadas pela janela em chunks
 * (`mundo_chunks.ts`): as cores do topo do terreno (`corDoTopo`, lidas pelo
 * `terreno_relevo_view`), a mata simples (`construirMata`) e o lobo
 * (`carregarLobo`). A montagem da cena inteira saiu: o `main` monta a janela
 * em `mundo_chunks.ts`.
 *
 * Escala (a mesma da sim e do `main`): 1 célula da grade = 1 unidade = 32 px.
 *
 * Sem DOM, sem `Math.random`, sem `cena.json`: a mesma lista gera a mesma
 * cena em qualquer execução.
 */

// --- cores -----------------------------------------------------------------

interface TerrenoVisual {
  nome?: string;
  cores?: string[];
}

/**
 * `terrenos.json` é a fonte das cores por símbolo de célula (`~`, `,`, `p`...).
 * O tipo `Terreno` da sim só guarda altura/andável, então a leitura das cores
 * é feita aqui, com um par de reserva para um mapa que use outro símbolo.
 */
const TERRENOS = terrenosJson as unknown as Record<string, TerrenoVisual | string>;
const COR_RESERVA: [string, string] = ['#4f9a45', '#5cab51'];

export function coresDe(chave: string): [string, string] {
  const def = TERRENOS[chave];
  if (def && typeof def === 'object' && Array.isArray(def.cores) && def.cores.length >= 2) {
    return [def.cores[0], def.cores[1]];
  }
  return COR_RESERVA;
}

/**
 * As duas cores do símbolo já convertidas (`Color.set('#hex')` lê a string a
 * cada chamada; o terreno pede isso até 4× por vértice ao montar um chunk).
 * Mesmos valores de antes, lidos uma vez por símbolo.
 */
const CORES_TOPO = new Map<string, readonly [THREE.Color, THREE.Color]>();
function coresTopoDe(chave: string): readonly [THREE.Color, THREE.Color] {
  let par = CORES_TOPO.get(chave);
  if (!par) {
    const [a, b] = coresDe(chave);
    par = [new THREE.Color().set(a), new THREE.Color().set(b)];
    CORES_TOPO.set(chave, par);
  }
  return par;
}

/**
 * Ruído barato e determinístico (senos dessincronizados). Não é RNG: o mesmo
 * (x,z) sempre devolve o mesmo valor; serve para variar a cor do chão sem
 * xadrez de célula e sem `Math.random`.
 */
function ruido(x: number, z: number): number {
  const a = Math.sin(x * 0.63 + Math.sin(z * 0.31) * 0.9) * 0.5 + 0.5;
  const b = Math.cos(z * 0.57 - x * 0.23) * 0.5 + 0.5;
  return a * 0.55 + b * 0.45;
}

/** Cor do topo de uma célula, calculada no ponto do vértice (gradiente suave). */
export function corDoTopo(chave: string, x: number, z: number, out: THREE.Color): THREE.Color {
  const [a, b] = coresTopoDe(chave);
  const t = 0.12 + 0.76 * ruido(x, z);
  out.copy(a).lerp(b, t);
  const luz = 0.9 + 0.18 * ruido(x * 1.7 + 11.3, z * 1.7 - 7.1);
  out.multiplyScalar(luz);
  if (chave === '~') out.multiplyScalar(0.55); // leito do rio, visto sob a água
  return out;
}

// --- vento nas copas -------------------------------------------------------

/**
 * Material das copas com o balanço do vento da sim. Copia a abordagem do
 * `makeLeafMaterial` de `world.ts`: as uniforms são as do `World`, então o
 * `main` continua atualizando `wind.time/dir/force` e a mata responde.
 *
 * A geometria da copa é um icosaedro de raio 1 (y de −1 a 1), por isso o peso
 * do balanço usa `(position.y + 1) / 2`: a base se mexe menos que o topo.
 */
function materialCopa(wind: WindUniforms, amplitude: number): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true });
  mat.shadowSide = THREE.DoubleSide;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wind.time;
    shader.uniforms.uWindDir = wind.dir;
    shader.uniforms.uWindForce = wind.force;
    shader.uniforms.uWindAmp = { value: amplitude };
    shader.vertexShader =
      'uniform float uWindTime;\nuniform vec2 uWindDir;\nuniform float uWindForce;\nuniform float uWindAmp;\n' +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 windWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
      float windH = clamp((position.y + 1.0) * 0.5, 0.0, 1.0);
      float windSway = sin(uWindTime * 1.7 + windWorld.x * 0.48 + windWorld.z * 0.36) * uWindForce * uWindAmp * pow(windH, 1.4);
      transformed.x += windSway * uWindDir.x;
      transformed.z += windSway * uWindDir.y;`,
    );
  };
  mat.customProgramCacheKey = () => `copa-gerada-${amplitude}`;
  return mat;
}

// --- mata --------------------------------------------------------------------

export interface MataGerada {
  grupo: THREE.Group;
  triangulos: number;
  arvores: number;
  copas: number;
}

const TRONCO_BASE: Record<Especie, number> = {
  mata: 3.0,
  tilia: 2.4,
  betula: 4.8,
  arvoreta: 1.4,
  salgueiro: 2.6,
};

const TRONCO_RAIO: Record<Especie, number> = {
  mata: 1.0,
  tilia: 1.45,
  betula: 0.75,
  arvoreta: 0.7,
  salgueiro: 1.1,
};

const COR_TRONCO: Record<Especie, string> = {
  mata: '#6e5134',
  tilia: '#5e4c3c',
  betula: '#e2ded2',
  arvoreta: '#6b5338',
  salgueiro: '#6a5a44',
};

const COR_COPA: Record<Especie, string> = {
  mata: '#4fa63a',
  tilia: '#3f8a3a',
  betula: '#84c150',
  arvoreta: '#4a9d43',
  salgueiro: '#7fa646',
};

/** (dx, dy, dz, raioX, raioY, raioZ) no espaço da árvore, acima do topo do tronco. */
type CopaSpec = readonly [number, number, number, number, number, number];

const COPAS: Record<Especie, readonly CopaSpec[]> = {
  mata: [
    [0, 0.55, 0, 1.15, 1.0, 1.15],
    [0.42, 1.25, 0.18, 0.8, 0.72, 0.8],
    [-0.35, 1.45, -0.28, 0.68, 0.62, 0.68],
  ],
  // T2b: a tília (no lugar da figueira) é um domo largo que desce baixo nas bordas.
  tilia: [
    [0, 0.7, 0, 1.6, 1.05, 1.6],
    [0.8, 0.3, 0.3, 0.9, 0.7, 0.9],
    [-0.8, 0.35, -0.3, 0.9, 0.7, 0.9],
    [0, 1.45, 0, 1.0, 0.7, 1.0],
  ],
  // T2b: a bétula (no lugar da emergente) tem a copa estreita e oval no alto do tronco branco.
  betula: [
    [0, 0.6, 0, 0.95, 1.5, 0.95],
    [0.2, 1.9, 0.1, 0.7, 0.95, 0.7],
  ],
  arvoreta: [
    [0, 0.35, 0, 0.72, 0.62, 0.72],
    [0.22, 0.82, 0.08, 0.55, 0.5, 0.55],
  ],
  // T2: o salgueiro (no lugar da palmeira) é um domo largo que desce em cortina.
  salgueiro: [
    [0, 0.2, 0, 1.6, 0.95, 1.6],
    [0, 0.85, 0, 1.0, 0.6, 1.0],
  ],
};

/** Cor da copa de uma árvore, já com tom/matiz do sorteio da sim. */
function corCopa(especie: Especie, a: Arvore, jitter: number): THREE.Color {
  return new THREE.Color(COR_COPA[especie]).offsetHSL(
    a.matiz ?? 0,
    0,
    ((a.tom ?? 1) - 1) * 0.25 + jitter,
  );
}

interface CopaInstancia {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  escala: THREE.Vector3;
  cor: THREE.Color;
}

function contaTriangulos(geo: THREE.BufferGeometry): number {
  const idx = geo.getIndex();
  if (idx) return idx.count / 3;
  const pos = geo.getAttribute('position');
  return pos ? pos.count / 3 : 0;
}

/**
 * A mata simples (sem a flora detalhada). Árvores: um único InstancedMesh de
 * troncos (cilindro de 6 lados) + um único InstancedMesh de copas (icosaedro de
 * 20 triângulos, 2–4 massas por árvore), com posição/escala/rotação/cor vindas
 * da lista de árvores.
 *
 * `folhagem` é opcional para os testes de geometria: sem ele a copa fica só
 * com o vento. `chao` também é opcional, pelo mesmo motivo: são os uniforms
 * VIVOS do `chao_view.ts` (splat, detalhe, canto e tamanho). Com eles, os
 * troncos recebem a neve do chão (`neve_objetos.ts`).
 */
export interface OpcoesMata {
  /** Lista de árvores (a da vegetação da janela). */
  arvores: Arvore[];
  /** Altura do chão em unidades de mundo (relevo contínuo, T2). */
  alturaChao: (x: number, z: number) => number;
}

export function construirMata(
  wind: WindUniforms,
  opcoes: OpcoesMata,
  folhagem?: UniformesFolhagem,
  chao?: ChaoUniforms,
  oclusao?: UniformesOclusao,
): MataGerada {
  const grupo = new THREE.Group();
  grupo.name = 'mata_gerada';

  const lista = opcoes.arvores;
  const troncoGeo = new THREE.CylinderGeometry(0.16, 0.24, 1, 6, 1, false);
  troncoGeo.translate(0, 0.5, 0); // base do cilindro na origem, cresce para +Y
  const copaGeo = new THREE.IcosahedronGeometry(1, 0);

  const matTronco = new THREE.MeshLambertMaterial({ flatShading: true });
  // Neve nos objetos: o mesmo patch do `barkMat` da cena detalhada, lendo o
  // splat do chão por referência (o upload continua um só).
  if (chao) aplicarNeveNoObjeto(matTronco, chao, superficieJson);
  if (oclusao) aplicarOclusao(matTronco, oclusao, 'casca');
  const matCopa = materialCopa(wind, 0.42);
  // Folhagem da copa gerada: rígida, como a da cena detalhada. Este material
  // NÃO tem `vertexColors` (as `setColorAt` dele não viram `USE_COLOR` no three
  // 0.187), então a paleta da estação entra sobre o branco do material — só não
  // recolore a instância, porque a cor de instância não chega ao fragmento.
  if (folhagem) aplicarFolhagem(matCopa, folhagem, true);
  // Oclusão (revisão de 2026-12-01): a copa gerada é folha; o tronco é casca.
  // Aplicada por ÚLTIMO, encadeando o vento e a folhagem.
  if (oclusao) aplicarOclusao(matCopa, oclusao, 'folha');
  const troncos = new THREE.InstancedMesh(troncoGeo, matTronco, lista.length);

  const corTronco = new THREE.Color();
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const escala = new THREE.Vector3();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const eixoInclinacao = new THREE.Vector3();
  const cima = new THREE.Vector3();
  const copas: CopaInstancia[] = [];

  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    const especie: Especie = a.especie ?? 'mata';
    const baseY = baseNaPegada(opcoes.alturaChao, a.x, a.z, 0.25);
    const esc = a.escala ?? 1;
    const alturaArvore = 0.9 + 0.2 * (a.altura ?? 1);
    const larguraArvore = 0.9 + 0.2 * (a.largura ?? 1);
    const hTronco = TRONCO_BASE[especie] * esc * alturaArvore;
    const raio = TRONCO_RAIO[especie] * esc * larguraArvore;

    // Inclinação pequena (até ~5°) em torno de um eixo perpendicular à direção.
    const direcao = a.direcao ?? 0;
    eixoInclinacao.set(Math.cos(direcao + Math.PI / 2), 0, Math.sin(direcao + Math.PI / 2));
    qTilt.setFromAxisAngle(eixoInclinacao, a.inclinacao ?? 0);
    qYaw.setFromAxisAngle(eixoY, a.yaw);
    q.copy(qTilt).multiply(qYaw);

    pos.set(a.x, baseY, a.z);
    escala.set(raio, hTronco, raio);
    m.compose(pos, q, escala);
    troncos.setMatrixAt(i, m);
    corTronco.set(COR_TRONCO[especie]).multiplyScalar(0.84 + 0.16 * (a.tom ?? 1));
    troncos.setColorAt(i, corTronco);

    // Topo do tronco: a origem das massas de copa (segue a inclinação).
    cima.set(0, 1, 0).applyQuaternion(qTilt);
    const topoX = a.x + cima.x * hTronco;
    const topoY = baseY + cima.y * hTronco;
    const topoZ = a.z + cima.z * hTronco;

    const specs = COPAS[especie];
    for (let b = 0; b < specs.length; b++) {
      const s = specs[b];
      const off = new THREE.Vector3(
        s[0] * larguraArvore * esc,
        s[1] * alturaArvore * esc,
        s[2] * larguraArvore * esc,
      )
        .applyQuaternion(qYaw);
      // T2b: a copa encaixa no topo do tronco inclinado, mas fica de pé
      // (alinhada à gravidade); só o tronco inclina.
      copas.push({
        pos: new THREE.Vector3(topoX + off.x, topoY + off.y, topoZ + off.z),
        quat: qYaw.clone(),
        escala: new THREE.Vector3(
          s[3] * larguraArvore * esc,
          s[4] * alturaArvore * esc,
          s[5] * larguraArvore * esc,
        ),
        cor: corCopa(especie, a, (b % 2 === 0 ? 0.012 : -0.01) * (especie === 'tilia' ? 0.7 : 1)),
      });
    }
  }

  troncos.instanceMatrix.needsUpdate = true;
  if (troncos.instanceColor) troncos.instanceColor.needsUpdate = true;
  troncos.castShadow = true;
  troncos.receiveShadow = true;
  troncos.computeBoundingSphere();
  grupo.add(troncos);

  let triangulos = contaTriangulos(troncoGeo) * lista.length;

  if (copas.length > 0) {
    const instCopas = new THREE.InstancedMesh(copaGeo, matCopa, copas.length);
    for (let i = 0; i < copas.length; i++) {
      const c = copas[i];
      m.compose(c.pos, c.quat, c.escala);
      instCopas.setMatrixAt(i, m);
      instCopas.setColorAt(i, c.cor);
    }
    instCopas.instanceMatrix.needsUpdate = true;
    if (instCopas.instanceColor) instCopas.instanceColor.needsUpdate = true;
    instCopas.castShadow = true;
    instCopas.receiveShadow = true;
    instCopas.computeBoundingSphere();
    grupo.add(instCopas);
    triangulos += contaTriangulos(copaGeo) * copas.length;
  }

  return { grupo, triangulos, arvores: lista.length, copas: copas.length };
}

// --- lobo ------------------------------------------------------------------

/**
 * Cópia do `loadWolf` que existia em `world.ts` (saiu com o mundo antigo em
 * 2026-12-02), recebendo o início e o chão do mundo gerado. É o lobo do jogo.
 */
export async function carregarLobo(
  scene: THREE.Scene,
  x: number,
  z: number,
  chao: number,
): Promise<{ wolf: WolfActor; foot: number }> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(urlDoArquivo('models/Lobo.glb'));
  return montarLobo(scene, gltf, x, z, chao);
}

/** O lobo a partir do GLB já lido (o teste das pegadas monta o mesmo lobo no Node). */
export function montarLobo(
  scene: THREE.Object3D,
  gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] },
  x: number,
  z: number,
  chao: number,
): { wolf: WolfActor; foot: number } {
  const root = gltf.scene;
  root.scale.setScalar(0.25);
  root.rotation.y = Math.PI;

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const foot = Number.isFinite(box.min.y) ? box.min.y : 0;
  // L14: o apoio das patas medido aqui, na pose de descanso (antes do mixer).
  const patas = criarLeitorPatas(root, foot);
  root.position.set(x, chao - foot, z);

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });
  // L3.5: o lobo anda e anima todo quadro: a sombra dele entra pelo remendo,
  // por cima do mapa estático guardado (`sombra_cache`).
  root.userData.sombraDinamica = true;

  scene.add(root);

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
  const clips = [...actions.keys()];
  let current: THREE.AnimationAction | null = null;
  const setClip = (name: string) => {
    const next = actions.get(name) ?? actions.get('Idle') ?? actions.values().next().value;
    if (!next || next === current) return;
    next.reset().setEffectiveWeight(1).play();
    // L17: entre passo e galope o clipe novo entra na MESMA fase da passada
    // (o pouso da dianteira esquerda casado): sem isso o cruzamento mistura
    // uma pata no apoio com uma no ar e ela escorrega.
    const fase = current ? faseNaTroca(current.getClip().name, current.time / current.getClip().duration, name) : null;
    if (fase !== null) next.time = fase * next.getClip().duration;
    if (current) current.crossFadeTo(next, 0.18, false);
    current = next;
  };
  // Marcha: o clipe acompanha a velocidade real do corpo (o ritmo vem de
  // `ritmoDoLobo`, L17: a pata no apoio fica parada no chão).
  let marcha = 1;
  const setMarcha = (fator: number) => {
    marcha = Number.isFinite(fator) && fator > 0 ? Math.min(RITMO_MAX, Math.max(RITMO_MIN, fator)) : 1;
    if (current) current.setEffectiveTimeScale(marcha);
  };
  const trocar = (name: string) => {
    setClip(name);
    if (current) current.setEffectiveTimeScale(marcha);
  };
  trocar('Idle');
  // AU1b: a fase (0..1) do clipe que toca agora; o passo do som segue a passada.
  const faseMarcha = (): { clipe: string; fase: number } | null => {
    const d = current?.getClip().duration ?? 0;
    return current && d > 0 ? { clipe: current.getClip().name, fase: (((current.time % d) + d) % d) / d } : null;
  };

  // O comprimento do corpo (u) na escala de nascença: o pontilhado do
  // caminho começa à frente dele (`path_view.inicioDoPontilhado`).
  const comprimento = Number.isFinite(box.min.x) ? Math.max(box.max.x - box.min.x, box.max.z - box.min.z) : 0;
  return { wolf: { root, mixer, setClip: trocar, setMarcha, faseMarcha, clips, foot, patas, comprimento, escalaNascenca: root.scale.x }, foot };
}
