import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PathRibbon, WindUniforms, WolfActor, World } from './world_types';
import type { Mundo } from './sim/mundo';
import { Rng } from './sim/rng';
import { baseNaPegada } from './sim/mapa/altura_jogo';
import {
  ALTURA,
  ALTURA_NIVEL,
  COMPRIMENTO_TRONCO,
  FOLGA_AGUA,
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
import folhagemJson from './data/folhagem.json';
import { criarChao, type ChaoUniforms } from './chao_view';
import { criarGrama } from './grama_view';
import { criarRelevo } from './relevo_view';
import { aplicarFolhagem, criarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, criarOclusao, type UniformesOclusao } from './oclusao_view';
import camera3dJson from './data/camera3d.json';

/**
 * CONSTRUTOR DA CENA A PARTIR DA SIM (substitui `public/data/cena.json`).
 *
 * A malha do Godot exportada (8 MB, 621 mil triângulos instanciados) sai; aqui
 * o terreno, a água, a mata, o lobo e o caminho nascem de `sim/mundo.ts` e
 * `sim/natureza.ts`, com semente fixa. É uma leitura estilizada, low-poly e
 * legível do mapa NATUREZA — não tenta ser idêntica à cena do Godot.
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

/** Altura da fita do caminho: um tico acima do chão, como no `world.ts`. */
const Y_CAMINHO = PISO_NIVEL_1 + 0.07;

/** Fundo do mundo (saia da borda e chão de segurança sob o mapa). */
const Y_FUNDO = -0.8;

/** Resolução vertical da fita de água (mesma do `world.ts`). */
const PASSO_AGUA = 0.5;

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

// Cores temporárias: reaproveitadas para não criar lixo no laço de geometria.
const COR_A = new THREE.Color();
const COR_B = new THREE.Color();
const COR_C = new THREE.Color();
const COR_D = new THREE.Color();
// Temporária das misturas: NUNCA pode ser uma das cores de saída acima, ou o
// `lerp` misturaria a cor com ela mesma e o gradiente sumiria.
const COR_MIX = new THREE.Color();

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
  const [a, b] = coresDe(chave);
  const t = 0.12 + 0.76 * ruido(x, z);
  out.set(a).lerp(COR_MIX.set(b), t);
  const luz = 0.9 + 0.18 * ruido(x * 1.7 + 11.3, z * 1.7 - 7.1);
  out.multiplyScalar(luz);
  if (chave === '~') out.multiplyScalar(0.55); // leito do rio, visto sob a água
  return out;
}

/** Cor das paredes laterais dos desníveis (mais escura e puxada para a terra). */
function corDaParede(chave: string, x: number, z: number, out: THREE.Color): THREE.Color {
  const [a] = coresDe(chave);
  out.set(a).multiplyScalar(0.46 + 0.10 * ruido(x * 2.1, z * 2.1));
  return out.lerp(COR_MIX.set('#4b3927'), 0.35);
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

// --- água ------------------------------------------------------------------

/**
 * Fita do rio no nível da água: segue `rioX(z)` e `larguraRio(z)` da sim, com a
 * mesma linguagem visual da água do `world.ts` (shader com uTime). É mais larga
 * que a faixa contínua do rio para cobrir também a beirada das células d'água
 * (a faixa da sim é quantizada em células); o excedente escorre sob o barranco
 * (y = 0.28 < topo do nível 1 em 0.4) e fica escondido. Nos vaus, o cascalho do
 * nível 1 cobre a fita.
 */
function construirAgua(scene: THREE.Scene): { uniforms: { uTime: { value: number } }; triangulos: number } {
  const z0 = Z0;
  const z1 = Z0 + ALTURA;
  const n = Math.ceil((z1 - z0) / PASSO_AGUA);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const meia = (z: number): number => larguraRio(z) + FOLGA_AGUA + 0.55;

  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n;
    const c = rioX(z);
    const w = meia(z);
    pos.push(c - w, Y_AGUA, z, c + w, Y_AGUA, z);
    uv.push(0, i / n, 1, i / n);
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    // Luz do relógio (`ceu_view.ts`): o shader não é iluminado sozinho.
    uLuz: { value: new THREE.Color(1, 1, 1) },
    fogColor: { value: new THREE.Color(0xffffff) },
    fogNear: { value: 1 },
    fogFar: { value: 1000 },
    uShallow: { value: new THREE.Color('#79e0cf') },
    uDeep: { value: new THREE.Color('#147a8c') },
    uFoam: { value: new THREE.Color('#e0f7ee') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform vec3 uLuz;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uFoam;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        float edge = 1.0 - smoothstep(0.0, 0.22, min(vUv.x, 1.0 - vUv.x));
        float flow = sin(vWorld.z * 3.2 - uTime * 2.4 + sin(vWorld.x * 2.0) * 0.6);
        float ripple = smoothstep(0.55, 1.0, flow);
        vec3 col = mix(uDeep, uShallow, 0.45 + 0.25 * sin(vWorld.z * 0.7 + uTime * 0.4));
        col = mix(col, uFoam, edge * 0.55 + ripple * 0.10);
        gl_FragColor = vec4(col * uLuz, 1.0);
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'agua_rio_gerada';
  mesh.renderOrder = 1;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  scene.add(mesh);

  return {
    uniforms: uniforms as unknown as {
      uTime: { value: number };
      uLuz: { value: THREE.Color };
    },
    triangulos: idx.length / 3,
  };
}

// --- caminho ---------------------------------------------------------------

/**
 * Cópia enxuta do `makePath` que existia em `world.ts` (saiu com o mundo antigo
 * em 2026-12-02), com o y do chão gerado (0.47).
 */
function makePath(scene: THREE.Scene): PathRibbon {
  const MAX = 256;
  const positions = new Float32Array(MAX * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < MAX - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  return {
    mesh,
    update(points: THREE.Vector3[]) {
      const n = Math.min(points.length, MAX);
      if (n < 2) {
        geo.setDrawRange(0, 0);
        return;
      }
      const half = 0.14;
      for (let i = 0; i < n; i++) {
        const p = points[i];
        const prev = points[Math.max(0, i - 1)];
        const next = points[Math.min(n - 1, i + 1)];
        let dx = next.x - prev.x;
        let dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        const nx = -dz * half;
        const nz = dx * half;
        const o = i * 6;
        positions[o] = p.x + nx;
        positions[o + 1] = Y_CAMINHO;
        positions[o + 2] = p.z + nz;
        positions[o + 3] = p.x - nx;
        positions[o + 4] = Y_CAMINHO;
        positions[o + 5] = p.z - nz;
      }
      geo.setDrawRange(0, (n - 1) * 6);
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
      geo.computeBoundingSphere();
    },
    clear() {
      geo.setDrawRange(0, 0);
    },
  };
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
  figueira: 2.4,
  emergente: 4.8,
  arvoreta: 1.4,
  palmeira: 3.4,
};

const TRONCO_RAIO: Record<Especie, number> = {
  mata: 1.0,
  figueira: 1.45,
  emergente: 1.15,
  arvoreta: 0.7,
  palmeira: 0.8,
};

const COR_TRONCO: Record<Especie, string> = {
  mata: '#6e5134',
  figueira: '#6a4d33',
  emergente: '#70543a',
  arvoreta: '#6b5338',
  palmeira: '#7a6748',
};

const COR_COPA: Record<Especie, string> = {
  mata: '#4fa63a',
  figueira: '#2f7c38',
  emergente: '#6ab846',
  arvoreta: '#4a9d43',
  palmeira: '#3f9a3c',
};

/** (dx, dy, dz, raioX, raioY, raioZ) no espaço da árvore, acima do topo do tronco. */
type CopaSpec = readonly [number, number, number, number, number, number];

const COPAS: Record<Especie, readonly CopaSpec[]> = {
  mata: [
    [0, 0.55, 0, 1.15, 1.0, 1.15],
    [0.42, 1.25, 0.18, 0.8, 0.72, 0.8],
    [-0.35, 1.45, -0.28, 0.68, 0.62, 0.68],
  ],
  figueira: [
    [0, 0.75, 0, 1.5, 0.85, 1.4],
    [0.85, 0.35, 0.25, 0.85, 0.7, 0.85],
    [-0.8, 0.5, -0.35, 0.9, 0.75, 0.9],
    [0.05, 1.35, -0.1, 0.85, 0.75, 0.85],
  ],
  emergente: [
    [0, 0.9, 0, 1.3, 1.15, 1.3],
    [0.45, 1.9, 0.2, 0.9, 0.85, 0.9],
  ],
  arvoreta: [
    [0, 0.35, 0, 0.72, 0.62, 0.72],
    [0.22, 0.82, 0.08, 0.55, 0.5, 0.55],
  ],
  palmeira: [
    [0, 0.22, 0, 1.5, 0.42, 1.5],
    [0, 0.55, 0, 0.95, 0.35, 0.95],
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
        .applyQuaternion(qYaw)
        .applyQuaternion(qTilt);
      copas.push({
        pos: new THREE.Vector3(topoX + off.x, topoY + off.y, topoZ + off.z),
        quat: new THREE.Quaternion().copy(qTilt).multiply(qYaw),
        escala: new THREE.Vector3(
          s[3] * larguraArvore * esc,
          s[4] * alturaArvore * esc,
          s[5] * larguraArvore * esc,
        ),
        cor: corCopa(especie, a, (b % 2 === 0 ? 0.012 : -0.01) * (especie === 'figueira' ? 0.7 : 1)),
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
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/Lobo.glb`);
  const root = gltf.scene;
  root.scale.setScalar(0.25);
  root.rotation.y = Math.PI;

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const foot = Number.isFinite(box.min.y) ? box.min.y : 0;
  root.position.set(x, chao - foot, z);

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });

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
    if (current) current.crossFadeTo(next, 0.18, false);
    current = next;
  };
  // Marcha: o clipe acompanha a velocidade real do corpo.
  let marcha = 1;
  const setMarcha = (fator: number) => {
    marcha = Number.isFinite(fator) && fator > 0 ? Math.min(2.5, Math.max(0.25, fator)) : 1;
    if (current) current.setEffectiveTimeScale(marcha);
  };
  const trocar = (name: string) => {
    setClip(name);
    if (current) current.setEffectiveTimeScale(marcha);
  };
  trocar('Idle');

  return { wolf: { root, mixer, setClip: trocar, setMarcha, clips, foot }, foot };
}

// --- cena completa ---------------------------------------------------------

/**
 * Monta a cena inteira a partir da sim. Interface compatível com `World` de
 * `world.ts` (o contrato que a cena antiga do `cena.json` também cumpria até
 * ser removida, em 2026-12-02). Hoje o `main` monta a janela em chunks
 * (`mundo_chunks.ts`) e não chama esta função.
 */
export async function buildWorldGenerated(scene: THREE.Scene, mundo: Mundo): Promise<World> {
  scene.background = new THREE.Color('#9fd3e6');

  const hemi = new THREE.HemisphereLight(0xb8dcc8, 0x3a2a1a, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0cf, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 46;
  sun.shadow.camera.bottom = -46;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 180;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  scene.add(sun);
  scene.add(sun.target);

  const wind: WindUniforms = {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };

  const group = new THREE.Group();
  group.name = 'mundo_gerado';
  scene.add(group);

  const terreno = construirTerreno(mundo);
  group.add(terreno.mesh);
  // Mesmo chão da cena detalhada (detalhe + splat + tinta sazonal), agora no
  // material do terreno gerado: sem nuvens aqui, um patch só.
  const chao = criarChao(terreno.mesh.material as THREE.Material, superficieJson);
  // Relevo volumétrico (C6): cópia da malha do terreno com o material próprio
  // que levanta neve e lama; compartilha os uniforms vivos do chão (splat,
  // detalhe, canto e tamanho), então o upload continua sendo um só.
  const relevo = criarRelevo(terreno.mesh, chao.uniforms, superficieJson);
  group.add(relevo.mesh);
  // Grama volumétrica da cena gerada (mesma fatia da cena detalhada): mesmos
  // uniforms do chão e o vento das árvores geradas.
  // A legenda + o piso do nível 1 (0,4 aqui; 0 na cena detalhada) dão a altura
  // certa do plantio no terreno gerado (2026-11-30).
  // Folhagem da copa gerada (mesma fatia da cena detalhada). O `main` atualiza
  // este conjunto no laço; aqui a mata já nasce com ele aplicado.
  const folhagem = criarFolhagem(folhagemJson);
  // Oclusão: um cone no eixo da câmera, até ela em qualquer zoom. Nada de
  // máscara nem de malha — só os números de `camera3d.json` → `clareira`.
  const oclusao = criarOclusao(camera3dJson);
  const grama = criarGrama(mundo.celulas, chao.uniforms, superficieJson, undefined, {
    terrenos: TERRENOS,
    yNivel1: PISO_NIVEL_1,
  });
  grama.uniforms.uVentoTime = wind.time;
  grama.uniforms.uVentoDir = wind.dir;
  grama.uniforms.uVentoForca = wind.force;
  group.add(grama.mesh);

  const mata = construirMata(mundo, wind, folhagem, chao.uniforms, oclusao);
  group.add(mata.grupo);

  const agua = construirAgua(scene);
  const path = makePath(scene);

  const [sx, sz] = inicioLocal();
  const chaoInicio = alturaLocal(mundo, sx, sz);
  const { wolf, foot } = await carregarLobo(scene, sx, sz, chaoInicio);

  const sunDir = new THREE.Vector3(-34, 58, 26).normalize();
  const target = new THREE.Vector3(sx, 0, sz);
  const updateSun = (focus: THREE.Vector3) => {
    target.copy(focus);
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(sunDir, 70);
    sun.target.updateMatrixWorld();
    sun.shadow.camera.updateMatrixWorld();
  };
  updateSun(new THREE.Vector3(sx, 0, sz));

  return {
    group,
    wolf,
    waterUniforms: agua.uniforms,
    wind,
    path,
    sun,
    hemi,
    sunDir,
    chao,
    grama,
    folhagem,
    oclusao,
    relevo,
    start: [sx, sz],
    updateSun,
    setWolfAt(x: number, z: number) {
      wolf.root.position.set(x, alturaLocal(mundo, x, z) - foot, z);
    },
  };
}
