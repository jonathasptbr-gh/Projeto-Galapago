import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WindUniforms, WolfActor } from './world';
import { criarLeitorPatas } from './patas_lobo';
import { faseNaTroca, RITMO_MAX, RITMO_MIN } from './sim/pegadas';
import type { Mundo } from './sim/mundo';
import { Rng } from './sim/rng';
import { baseNaPegada } from './sim/mapa/altura_jogo';
import {
  ALTURA,
  ALTURA_NIVEL,
  COMPRIMENTO_TRONCO,
  NIVEL_CHAO,
  SEMENTE,
  SUPERFICIE_RIO,
  TRONCOS,
  X0,
  Z0,
  arvores,
  celulaLocal,
  centroLocal,
  larguraRio,
  mundoDict,
  rioX,
  trilhaX,
  type Arvore,
  type Especie,
} from './sim/natureza';
import terrenosJson from './data/terrenos.json';
import superficieJson from './data/superficie.json';
import { type ChaoUniforms } from './chao_view';
import { aplicarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, type UniformesOclusao } from './oclusao_view';
import { urlDoArquivo } from './arquivos';

/**
 * PEÇAS DE CENA A PARTIR DA SIM, usadas pela janela em chunks
 * (`mundo_chunks.ts`): cores e malha do terreno (`construirTerreno`), mata,
 * pedras e troncos caídos (`construirMata`) e o lobo (`carregarLobo`). A
 * montagem da cena inteira saiu: o `main` monta a janela em `mundo_chunks.ts`.
 * O mapa fixo NATUREZA (`sim/natureza.ts`) é a origem padrão destas funções
 * e a base dos testes.
 *
 * Escala (a mesma da sim e do `main`):
 * - 1 célula da grade = 1 unidade = 32 px;
 * - altura 3D de um nível = 0.4 (o chão andável do nível 1 fica em y = 0.4);
 * - a água do riacho fica em SUPERFICIE_RIO = −0.12 no espaço local do chão do
 *   Godot; somando o piso do nível 1, a superfície fica em y = 0.28.
 *
 * Sem DOM, sem `Math.random`, sem `cena.json`: o mesmo `mundo` gera a mesma
 * cena em qualquer execução.
 */

/** Piso do chão andável do nível 1 (y = 0.4). */
export const PISO_NIVEL_1 = NIVEL_CHAO * ALTURA_NIVEL;

/** Superfície da água do riacho: −0.12 acima do leito, deslocada pelo piso. */
export const Y_AGUA = PISO_NIVEL_1 + SUPERFICIE_RIO;

/** Fundo do mundo (saia da borda e chão de segurança sob o mapa). */
const Y_FUNDO = -0.8;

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

// Cores temporárias: reaproveitadas para não criar lixo no laço de geometria.
const COR_A = new THREE.Color();
const COR_B = new THREE.Color();
const COR_C = new THREE.Color();
const COR_D = new THREE.Color();
// Temporária das misturas: NUNCA pode ser uma das cores de saída acima, ou o
// `lerp` misturaria a cor com ela mesma e o gradiente sumiria.
const COR_TERRA_PAREDE = new THREE.Color().set('#4b3927');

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

/** Cor das paredes laterais dos desníveis (mais escura e puxada para a terra). */
function corDaParede(chave: string, x: number, z: number, out: THREE.Color): THREE.Color {
  const [a] = coresTopoDe(chave);
  out.copy(a).multiplyScalar(0.46 + 0.10 * ruido(x * 2.1, z * 2.1));
  return out.lerp(COR_TERRA_PAREDE, 0.35);
}

// --- altura ----------------------------------------------------------------

/** Altura 3D (y) do topo de uma célula da sim. */
export function alturaLocal(mundo: Mundo, x: number, z: number): number {
  return mundo.altura(celulaLocal(x, z)) * ALTURA_NIVEL;
}

/**
 * Início local [x,z] do lobo: o centro da célula de início de
 * `natureza.mundoDict()`, a mesma célula que o `main` usa para o corpo.
 */
export function inicioLocal(): [number, number] {
  const ini = mundoDict().inicio;
  const c = centroLocal({ x: ini[0], y: ini[1] });
  return [c.x, c.y];
}

// --- terreno ---------------------------------------------------------------

export interface TerrenoGerado {
  mesh: THREE.Mesh;
  /** Triângulos do terreno (topos + paredes + chão de fundo). */
  triangulos: number;
}

export interface OpcoesTerreno {
  /** Canto de MUNDO do canto local `[0,0]`. Padrão: o mapa fixo (`X0, Z0`). */
  origem?: [number, number];
  /** Material a usar (o `chao_view` precisa do mesmo material do chão). */
  material?: THREE.Material;
  /**
   * Desce parede na BORDA da grade até o fundo? No mapa fixo, sim (fecha o
   * mundo). Na janela procedural, não: a borda é corte de streaming, não
   * falésia, e o mar/névoa escondem o fim.
   */
  saia?: boolean;
  /** Chão de fundo sob a grade (idem: o mapa fixo fecha por baixo). */
  fundo?: boolean;
  /**
   * Recorte da grade, em coordenadas LOCAIS `[0..largura)` — o streaming em
   * chunks constrói um pedaço por vez (1 chunk = 16×16) para fatiar o custo.
   * As paredes continuam consultando o mapa INTEIRO e as bordas do mapa, não
   * as do recorte: pedaços vizinhos encaixam sem emenda.
   */
  regiao?: { x0: number; z0: number; largura: number; altura: number };
}

/**
 * Terreno em blocos: um topo plano por célula na altura do nível + paredes
 * verticais em cada aresta onde o vizinho é mais baixo (ou onde acaba o mapa).
 * Não há buraco: as faces de topo cobrem 46×62 células e a saia da borda desce
 * até o chão de fundo, que fecha o mapa por baixo.
 *
 * Tudo entra numa única malha com cores por vértice (uma draw call; sem
 * material por terreno). A cor do topo é calculada na posição do vértice, então
 * células vizinhas compartilham a cor da aresta e o chão não vira xadrez.
 */
export function construirTerreno(mundo: Mundo, opcoes: OpcoesTerreno = {}): TerrenoGerado {
  const origem = opcoes.origem ?? [X0, Z0];
  const ox = origem[0];
  const oz = origem[1];
  const saia = opcoes.saia !== false;
  const fundo = opcoes.fundo !== false;
  const regiao = opcoes.regiao;
  const rx0 = regiao ? Math.max(0, Math.floor(regiao.x0)) : 0;
  const rz0 = regiao ? Math.max(0, Math.floor(regiao.z0)) : 0;
  const rx1 = regiao ? Math.min(mundo.largura, rx0 + Math.max(0, Math.floor(regiao.largura))) : mundo.largura;
  const rz1 = regiao ? Math.min(mundo.alturaGrade, rz0 + Math.max(0, Math.floor(regiao.altura))) : mundo.alturaGrade;
  const pos: number[] = [];
  const nor: number[] = [];
  const cor: number[] = [];
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vn = new THREE.Vector3();

  const tri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    ca: THREE.Color, cb: THREE.Color, cc: THREE.Color,
  ): void => {
    va.set(bx - ax, by - ay, bz - az);
    vb.set(cx - ax, cy - ay, cz - az);
    vn.crossVectors(va, vb);
    const l = vn.length();
    if (l > 1e-9) vn.multiplyScalar(1 / l);
    else vn.set(0, 1, 0);

    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let i = 0; i < 3; i++) nor.push(vn.x, vn.y, vn.z);
    cor.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };

  // Altura do topo de uma célula vizinha; fora do mapa, desce até o fundo.
  const alturaVizinha = (cx: number, cz: number): number => {
    if (cx < 0 || cz < 0 || cx >= mundo.largura || cz >= mundo.alturaGrade) return Y_FUNDO;
    return mundo.altura({ x: cx, y: cz }) * ALTURA_NIVEL;
  };

  for (let cz = rz0; cz < rz1; cz++) {
    const linha = mundo.celulas[cz] ?? '';
    for (let cx = rx0; cx < rx1; cx++) {
      const chave = linha[cx] ?? ',';
      const h = mundo.altura({ x: cx, y: cz }) * ALTURA_NIVEL;
      const x0 = ox + cx;
      const x1 = x0 + 1;
      const z0 = oz + cz;
      const z1 = z0 + 1;

      // Topo: dois triângulos, cor por canto (suave entre células).
      corDoTopo(chave, x0, z0, COR_A);
      corDoTopo(chave, x0, z1, COR_B);
      corDoTopo(chave, x1, z1, COR_C);
      corDoTopo(chave, x1, z0, COR_D);
      tri(x0, h, z0, x0, h, z1, x1, h, z1, COR_A, COR_B, COR_C);
      tri(x0, h, z0, x1, h, z1, x1, h, z0, COR_A, COR_C, COR_D);

      // Parede da aresta SUL (z = z0), quando o vizinho de trás é mais baixo.
      const hSul = alturaVizinha(cx, cz - 1);
      if ((saia || cz > 0) && hSul < h - 1e-6) {
        corDaParede(chave, x0 + 0.5, z0, COR_A);
        tri(x0, hSul, z0, x0, h, z0, x1, hSul, z0, COR_A, COR_A, COR_A);
        tri(x0, hSul, z0, x1, h, z0, x1, hSul, z0, COR_A, COR_A, COR_A);
      }
      // Parede da aresta NORTE (z = z1).
      const hNorte = alturaVizinha(cx, cz + 1);
      if ((saia || cz + 1 < mundo.alturaGrade) && hNorte < h - 1e-6) {
        corDaParede(chave, x0 + 0.5, z1, COR_A);
        tri(x1, hNorte, z1, x1, h, z1, x0, hNorte, z1, COR_A, COR_A, COR_A);
        tri(x1, hNorte, z1, x0, h, z1, x0, hNorte, z1, COR_A, COR_A, COR_A);
      }
      // Parede da aresta OESTE (x = x0).
      const hOeste = alturaVizinha(cx - 1, cz);
      if ((saia || cx > 0) && hOeste < h - 1e-6) {
        corDaParede(chave, x0, z0 + 0.5, COR_A);
        tri(x0, hOeste, z1, x0, h, z1, x0, hOeste, z0, COR_A, COR_A, COR_A);
        tri(x0, hOeste, z1, x0, h, z0, x0, hOeste, z0, COR_A, COR_A, COR_A);
      }
      // Parede da aresta LESTE (x = x1).
      const hLeste = alturaVizinha(cx + 1, cz);
      if ((saia || cx + 1 < mundo.largura) && hLeste < h - 1e-6) {
        corDaParede(chave, x1, z0 + 0.5, COR_A);
        tri(x1, hLeste, z0, x1, h, z0, x1, hLeste, z1, COR_A, COR_A, COR_A);
        tri(x1, hLeste, z0, x1, h, z1, x1, hLeste, z1, COR_A, COR_A, COR_A);
      }
    }
  }

  // Chão de fundo: se alguma aresta deixar ver por baixo, aparece terra, não o céu.
  if (fundo) {
    const bx0 = ox;
    const bx1 = ox + mundo.largura;
    const bz0 = oz;
    const bz1 = oz + mundo.alturaGrade;
    COR_A.set('#3a2c1d');
    tri(bx0, Y_FUNDO, bz0, bx0, Y_FUNDO, bz1, bx1, Y_FUNDO, bz1, COR_A, COR_A, COR_A);
    tri(bx0, Y_FUNDO, bz0, bx1, Y_FUNDO, bz1, bx1, Y_FUNDO, bz0, COR_A, COR_A, COR_A);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cor, 3));
  geo.computeBoundingSphere();

  const material = opcoes.material ?? new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'terreno_gerado';
  mesh.receiveShadow = true;
  mesh.castShadow = false;

  return { mesh, triangulos: pos.length / 9 };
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

// --- mata, pedras e troncos caídos -----------------------------------------

export interface MataGerada {
  grupo: THREE.Group;
  triangulos: number;
  arvores: number;
  copas: number;
  rochas: number;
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
 * Mata, pedras de margem e os troncos caídos que a sim usa como obstáculo.
 * Árvores: um único InstancedMesh de troncos (cilindro de 6 lados) + um único
 * InstancedMesh de copas (icosaedro de 20 triângulos, 2–4 massas por árvore),
 * com posição/escala/rotação/cor vindas de `natureza.arvores()`.
 *
 * `folhagem` é opcional para os testes de geometria: sem ele a copa fica só
 * com o vento, como antes desta fatia. A cena completa (`buildWorldGenerated`)
 * sempre passa o conjunto de uniforms.
 *
 * `chao` também é opcional, pelo mesmo motivo: são os uniforms VIVOS do
 * `chao_view.ts` (splat, detalhe, canto e tamanho). Com eles, troncos, pedras
 * e troncos caídos recebem a neve do chão (`neve_objetos.ts`); sem eles o
 * material fica exatamente como era antes desta fatia.
 */
export interface OpcoesMata {
  /** Lista de árvores; padrão = a mata fixa de `natureza.arvores()`. */
  arvores?: Arvore[];
  /** Canto de MUNDO do mapa (para achar a célula da árvore). */
  origem?: [number, number];
  /** Pedras de margem do rio (mapa fixo). */
  rochas?: boolean;
  /** Troncos caídos fixos do mapa NATUREZA. */
  troncosCaidos?: boolean;
  /** Altura do chão em unidades de mundo (relevo contínuo, T2); vence o nível. */
  alturaChao?: (x: number, z: number) => number;
}

export function construirMata(
  mundo: Mundo,
  wind: WindUniforms,
  folhagem?: UniformesFolhagem,
  chao?: ChaoUniforms,
  oclusao?: UniformesOclusao,
  opcoes: OpcoesMata = {}
): MataGerada {
  const grupo = new THREE.Group();
  grupo.name = 'mata_gerada';

  const lista = opcoes.arvores ?? arvores(SEMENTE);
  const origem = opcoes.origem ?? [X0, Z0];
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
  // Oclusão (revisão de 2026-12-01): a copa gerada é folha; troncos, pedras e
  // caídos são casca. Aplicada por ÚLTIMO, encadeando o vento e a folhagem. A
  // pedra e o tronco caído recebem o CONE (como toda casca), mas o CORREDOR só
  // vale acima de `tronco_min_y` no fragmento — eles ficam rentes ao chão.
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
    const baseY = opcoes.alturaChao
      ? baseNaPegada(opcoes.alturaChao, a.x, a.z, 0.25)
      : typeof a.nivel === 'number' && Number.isFinite(a.nivel)
        ? a.nivel * ALTURA_NIVEL
        : mundo.altura({ x: Math.floor(a.x - origem[0]), y: Math.floor(a.z - origem[1]) }) * ALTURA_NIVEL;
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

  // Pedras pequenas nas margens do rio (determinísticas; nenhuma no leito).
  const rochas: { x: number; y: number; z: number; sx: number; sy: number; sz: number; cor: THREE.Color }[] = [];
  if (opcoes.rochas !== false) {
    const rng = new Rng(SEMENTE + 907);
    for (let tentativa = 0; tentativa < 60 && rochas.length < 26; tentativa++) {
      const z = rng.range(Z0 + 4, Z0 + ALTURA - 4);
      const lado = rng.chance(0.5) ? -1 : 1;
      const x = rioX(z) + lado * rng.range(larguraRio(z) + 0.35, larguraRio(z) + 1.7);
      if (Math.abs(x - trilhaX(z)) < 1.3) continue;
      const cel = celulaLocal(x, z);
      if (cel.x < 0 || cel.y < 0 || cel.x >= mundo.largura || cel.y >= mundo.alturaGrade) continue;
      if (mundo.celulas[cel.y]?.[cel.x] === '~') continue;
      const baseY = mundo.altura(cel) * ALTURA_NIVEL;
      const sx = rng.range(0.18, 0.36);
      const sy = sx * rng.range(0.6, 0.85);
      const sz = sx * rng.range(0.8, 1.2);
      rochas.push({
        x,
        y: baseY + sy * 0.4,
        z,
        sx,
        sy,
        sz,
        cor: new THREE.Color('#8a8578').multiplyScalar(rng.range(0.82, 1.08)),
      });
    }

    if (rochas.length > 0) {
      const matRocha = new THREE.MeshLambertMaterial({ flatShading: true });
      if (chao) aplicarNeveNoObjeto(matRocha, chao, superficieJson);
      if (oclusao) aplicarOclusao(matRocha, oclusao, 'casca');
      const instRochas = new THREE.InstancedMesh(copaGeo, matRocha, rochas.length);
      for (let i = 0; i < rochas.length; i++) {
        const r = rochas[i];
        pos.set(r.x, r.y, r.z);
        q.setFromAxisAngle(eixoY, rng.range(0, Math.PI * 2));
        escala.set(r.sx, r.sy, r.sz);
        m.compose(pos, q, escala);
        instRochas.setMatrixAt(i, m);
        instRochas.setColorAt(i, r.cor);
      }
      instRochas.instanceMatrix.needsUpdate = true;
      if (instRochas.instanceColor) instRochas.instanceColor.needsUpdate = true;
      instRochas.castShadow = true;
      instRochas.receiveShadow = true;
      instRochas.computeBoundingSphere();
      grupo.add(instRochas);
      triangulos += contaTriangulos(copaGeo) * rochas.length;
    }
  }

  // Troncos caídos: os mesmos do bloqueio da sim (TRONCOS), visíveis no chão.
  if (opcoes.troncosCaidos !== false) {
    const logGeo = new THREE.CylinderGeometry(0.18, 0.22, 1, 6, 1, false);
    const matLog = new THREE.MeshLambertMaterial({ color: '#5e4630', flatShading: true });
    if (chao) aplicarNeveNoObjeto(matLog, chao, superficieJson);
    if (oclusao) aplicarOclusao(matLog, oclusao, 'casca');
    for (const t of TRONCOS) {
      const [x, z, yaw, esc] = t;
      const comp = COMPRIMENTO_TRONCO * esc;
      const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const baseY = alturaLocal(mundo, x, z);
      const centro = new THREE.Vector3(x, baseY + 0.22, z).addScaledVector(dir, comp / 2);
      const log = new THREE.Mesh(logGeo, matLog);
      log.position.copy(centro);
      log.quaternion.setFromUnitVectors(eixoY, dir);
      log.scale.set(1, comp, 1);
      log.castShadow = true;
      log.receiveShadow = true;
      grupo.add(log);
      triangulos += contaTriangulos(logGeo);
    }
  }

  return { grupo, triangulos, arvores: lista.length, copas: copas.length, rochas: rochas.length };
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
