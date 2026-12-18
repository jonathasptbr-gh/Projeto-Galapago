/**
 * Peças compartilhadas da cena: o contrato `World` que o `main` e o céu
 * consomem, a geometria das malhas exportadas (`makeGeometry`) e os materiais
 * de casca e folha com vento (`makeBarkMaterial`, `makeLeafMaterial`), usados
 * pela flora detalhada do mundo em chunks (`flora_detalhada.ts`).
 *
 * O construtor da cena antiga (que lia `cena.json` em `?mundo=antigo`) foi
 * removido em 2026-12-02 por decisão do operador; o mundo procedural em chunks
 * é o caminho único.
 */
import * as THREE from 'three';
import type { MeshData } from './types';
import type { LeitorPatas } from './patas_lobo';
import type { NuvensUniforms } from './nuvens';
import type { Chao } from './chao_view';
import type { Grama } from './grama_view';
import type { Relevo } from './relevo_view';
import type { UniformesFolhagem } from './folhagem_view';
import type { TipoOclusao, UniformesOclusao } from './oclusao_view';
import type { UniformesVentoPorte } from './pendulo_view';
import { GLSL_VENTO_PORTE } from './sim/vento_porte';
import { GLSL_VENTO_COPA } from './sim/vento_copa';
import { GLSL_DOBRA_ARVORE } from './sim/dobra_arvore';
import { GLSL_CAMPO_ARVORES } from './sim/vento_arvores';
import { UNIFORME_CAMPO_ARVORES } from './vento_arvores_view';
import { UNIFORME_BATIDA } from './sim/sopro';

/**
 * V3b: o topo do shader que lê a brisa e o vento forte em ondas (as funções
 * do `sim/vento_porte` e do `sim/vento_copa`). Quem já trouxe o
 * `ventoPorte` (o pêndulo do salgueiro) não o repete.
 */
export function topoVentoCopa(vertexShader: string, declaraTempo: boolean): string {
  if (vertexShader.includes('float copaBrisa(')) return '';
  const tempo = declaraTempo ? 'uniform float uVentoTime;\nuniform vec2 uVentoDir;\nuniform float uVentoForca;\n' : '';
  return tempo + GLSL_VENTO_PORTE + GLSL_VENTO_COPA + GLSL_CAMPO_ARVORES + GLSL_DOBRA_ARVORE;
}

/** V3b: liga os uniformes da brisa e do vento forte (os MESMOS objetos da grama). */
export function ligarVentoCopa(uniforms: Record<string, THREE.IUniform>, wind: WindUniforms, vento: UniformesVentoPorte): void {
  uniforms.uVentoTime = wind.time;
  uniforms.uVentoDir = wind.dir;
  uniforms.uVentoForca = wind.force;
  uniforms.uRajadas = vento.uRajadas;
  uniforms.uBrisas = vento.uBrisas;
  uniforms.uVentoBase = vento.uVentoBase;
  uniforms.uSopro = vento.uSopro ?? { value: new Float32Array(8) };
  uniforms.uBatida = UNIFORME_BATIDA; // B48: a batida na árvore (só a copa e o tronco)
  uniforms.uCampoArvores = UNIFORME_CAMPO_ARVORES; // B50c: o vento por árvore (sim/vento_arvores), calculado na CPU
}

export interface WindUniforms {
  time: { value: number };
  dir: { value: THREE.Vector2 };
  force: { value: number };
}

export interface PathRibbon {
  mesh: THREE.Mesh;
  update(points: THREE.Vector3[]): void;
  clear(): void;
}

export interface WolfActor {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  setClip(name: string): void;
  /** Velocidade do clipe de marcha ATUAL (1 = passada do clipe na velocidade nominal). */
  setMarcha(fator: number): void;
  /** AU1b: o clipe que toca e a fase (0..1) do ciclo dele (o passo do som segue a passada). */
  faseMarcha?(): { clipe: string; fase: number } | null;
  clips: string[];
  /** Altura local do ponto mais baixo do modelo: o root fica em `chão - foot`. */
  foot: number;
  /** L14: os ossos dos pés, para a pegada nascer no toque da pata (`null` sem esqueleto). */
  patas?: LeitorPatas | null;
  /** Comprimento do corpo (u) na escala `escalaNascenca`; o atual segue `root.scale` (fases do E5). */
  comprimento?: number;
  escalaNascenca?: number;
}

export interface World {
  group: THREE.Group;
  wolf: WolfActor;
  waterUniforms: {
    uTime: { value: number };
    uLuz?: { value: THREE.Color };
    uNeblina?: { value: number };
    uNeblinaCor?: { value: THREE.Color };
  };
  wind: WindUniforms;
  path: PathRibbon;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Direção de onde vem a luz (sol de dia, lua de noite); o `updateSun` usa. */
  sunDir: THREE.Vector3;
  /** Máscara de nuvem compartilhada com o céu (sombra de nuvem no chão). */
  nuvens: NuvensUniforms;
  /** Chão: textura de detalhe + splat da superfície + tinta da estação. */
  chao: Chao;
  /** Grama volumétrica: tufos 3D que abrem caminho na pegada e flores da primavera. */
  grama: Grama;
  /** Folhagem: paleta da estação + neve nas copas + brilho de chuva. */
  folhagem: UniformesFolhagem;
  /** Oclusão: um cone no eixo da câmera, até ela em qualquer zoom (copa/casca). */
  oclusao: UniformesOclusao;
  /** Casca de relevo: cópia do chão levantada pela neve e pela lama. */
  relevo?: Relevo;
  start: [number, number];
  updateSun(focus: THREE.Vector3): void;
  setWolfAt(x: number, z: number): void;
}

const COLOR_CACHE = new Map<string, [number, number, number]>();

function hexToLinear(hex: string): [number, number, number] {
  const hit = COLOR_CACHE.get(hex);
  if (hit) return hit;
  const n = parseInt(hex.slice(1), 16);
  const srgb = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const lin = srgb.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  const out: [number, number, number] = [lin[0], lin[1], lin[2]];
  COLOR_CACHE.set(hex, out);
  return out;
}

function fixGodotWinding(data: MeshData): void {
  // Godot usa frente HORÁRIA; three.js usa ANTI-HORÁRIA. Sem inverter, o
  // terreno e os troncos (FrontSide) somem e só as folhas DoubleSide ficam.
  const v = data.v;
  const n = data.n;
  for (let t = 0; t < v.length; t += 9) {
    for (let k = 0; k < 3; k++) {
      const a = t + 3 + k;
      const b = t + 6 + k;
      const tv = v[a];
      v[a] = v[b];
      v[b] = tv;
      if (n.length) {
        const tn = n[a];
        n[a] = n[b];
        n[b] = tn;
      }
    }
    const vi = t / 3;
    if (data.c.length) {
      const tc = data.c[vi + 1];
      data.c[vi + 1] = data.c[vi + 2];
      data.c[vi + 2] = tc;
    }
  }
  for (let i = 0; i < data.i.length; i += 3) {
    const ti = data.i[i + 1];
    data.i[i + 1] = data.i[i + 2];
    data.i[i + 2] = ti;
  }
}

export function makeGeometry(data: MeshData): THREE.BufferGeometry {
  fixGodotWinding(data);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(data.v, 3));
  if (data.n.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(data.n, 3));
  if (data.c.length) {
    const colors = new Float32Array(data.c.length * 3);
    for (let i = 0; i < data.c.length; i++) {
      const [r, gg, b] = hexToLinear(data.c[i]);
      colors[i * 3] = r;
      colors[i * 3 + 1] = gg;
      colors[i * 3 + 2] = b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  if (data.i.length) g.setIndex(data.i);
  if (!data.n.length) g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Casca (troncos): parada até o vento passar de um limiar; daí o tronco se
 * curva no topo, na direção do vento. A direção vem do mundo e é levada para o
 * espaço local pela matriz da instância (senão cada tronco curvaria para o
 * lado da sua própria rotação). Vale para a flora detalhada
 * (`flora_detalhada.ts`); o gerador (`world_gen.ts`) ainda desenha tronco rígido.
 */
export function makeBarkMaterial(wind: WindUniforms, vento?: UniformesVentoPorte): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.name = 'casca';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVentoTime = wind.time;
    shader.uniforms.uVentoDir = wind.dir;
    shader.uniforms.uVentoForca = wind.force;
    if (vento) ligarVentoCopa(shader.uniforms, wind, vento);
    shader.vertexShader =
      'uniform float uVentoTime;\nuniform vec2 uVentoDir;\nuniform float uVentoForca;\n' +
      (vento ? topoVentoCopa(shader.vertexShader, false) : '') + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        mat3 rotBase = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        vec3 dMundo = vec3(uVentoDir.x, 0.0, uVentoDir.y);
        vec3 local = vec3(dot(rotBase[0], dMundo), dot(rotBase[1], dMundo), dot(rotBase[2], dMundo));
        vec2 dirVento = length(local.xz) > 0.0001 ? normalize(local.xz) : vec2(0.0);
        float alturaVento = clamp(position.y / 6.0, 0.0, 1.0);
        // Curva saturante: rajada forte inclina, rajada absurda não arranca.
        float forcaVento = clamp((uVentoForca - 0.35) / 1.2, 0.0, 1.0) * 0.85;
        // Mesma frequência e mesma fase das copas (posição da árvore), para o
        // tronco e a folhagem balançarem juntos.
        vec3 baseArvore = instanceMatrix[3].xyz;
        ${vento
          ? `// B50: a árvore dobra em parábola (sim/dobra_arvore): o termo por
        // árvore (vento forte com a rajada no lugar, ondas, brisa, sopro, a
        // rigidez pela espessura) e, no vértice, só o peso (h/H)² — a mesma
        // conta da copa, então tronco e copa nunca se separam.
        vec3 baseArvoreMundo = (modelMatrix * vec4(baseArvore, 1.0)).xyz;
        vec4 dobraArv = dobraDaArvore(baseArvoreMundo, rotBase);
        transformed += dobraNoVertice(position, position.y, dobraArv, rotBase);`
          : `float ondaVento = 0.75 + 0.25 * sin(uVentoTime * 1.0 + baseArvore.x * 0.45 + baseArvore.z * 0.33);
        transformed.xz += dirVento * ((alturaVento * alturaVento) * forcaVento * ondaVento);`}
      #endif`
    );
  };
  mat.customProgramCacheKey = () => (vento ? 'casca-vento-copa' : 'casca-vento');
  return mat;
}

export function makeLeafMaterial(
  wind: WindUniforms,
  amp: number,
  height: number,
  rigido: boolean,
  vento?: UniformesVentoPorte
): THREE.MeshLambertMaterial {
  const comBrisa = rigido && Boolean(vento);
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  mat.name = 'copa';
  mat.shadowSide = THREE.DoubleSide;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wind.time;
    shader.uniforms.uWindDir = wind.dir;
    shader.uniforms.uWindForce = wind.force;
    shader.uniforms.uWindAmp = { value: amp };
    shader.uniforms.uWindHeight = { value: height };
    if (comBrisa && vento) ligarVentoCopa(shader.uniforms, wind, vento);
    shader.vertexShader =
      'uniform float uWindTime;\nuniform vec2 uWindDir;\nuniform float uWindForce;\nuniform float uWindAmp;\nuniform float uWindHeight;\n' +
      (comBrisa ? topoVentoCopa(shader.vertexShader, true) : '') +
      shader.vertexShader;
    // Rigidez escolhida em tempo de compilação (sem `if` com uniform): a copa
    // de árvore anda como peça única; capim e sub-bosque continuam ondulando.
    const balanco = rigido
      ? `vec3 baseCopa = instanceMatrix[3].xyz;
         // A copa acompanha a MESMA curva do tronco na altura dela (h²) mais
         // um tremor pequeno: assim ela fica assentada no tronco em vez de
         // deslizar para o lado.
         float hCopa = clamp(baseCopa.y / 6.0, 0.0, 1.0);
         float forcaTronco = clamp((uWindForce - 0.35) / 1.2, 0.0, 1.0) * 0.85;
         ${comBrisa
           ? `// B50: a copa dobra com o tronco, em parábola (sim/dobra_arvore): o
         // termo por árvore (vento forte com a rajada no lugar, ondas, brisa,
         // sopro do bote com a mola do B41, a rigidez pela espessura) e, no
         // vértice, só pesos: (h/H)², a vibração das pontas com a fase
         // atrasada para fora e a descida do arco. O pêndulo do salgueiro troca
         // a altura pela do galho de onde a cortina pende.
         vec3 baseCopaMundo = (modelMatrix * vec4(baseCopa, 1.0)).xyz;
         float alturaDobra = position.y;
         vec4 dobraArv = dobraDaArvore(baseCopaMundo, rotCopa);
         vec3 dobraCopa = dobraNoVertice(position, alturaDobra, dobraArv, rotCopa);`
           : `float ondaCopa = 0.75 + 0.25 * sin(uWindTime * 1.0 + baseCopa.x * 0.45 + baseCopa.z * 0.33);
         float windSway = forcaTronco * hCopa * hCopa * ondaCopa
           + sin(uWindTime * 1.6 + baseCopa.x * 0.5 + baseCopa.z * 0.4) * 0.1 * forcaLimitada;
         vec3 dobraCopa = vec3(dirCopa.x * windSway, 0.0, dirCopa.y * windSway);`}`
      : `float windH = clamp(position.y / uWindHeight, 0.0, 1.0);
         float windSway = sin(uWindTime * 1.8 + windWorld.x * 0.45 + windWorld.z * 0.33) * forcaLimitada * uWindAmp * pow(windH, 1.5);
         vec3 dobraCopa = vec3(dirCopa.x * windSway, 0.0, dirCopa.y * windSway);`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 windWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
      // A direção do vento é do MUNDO; levar para o espaço local da instância
      // é o que faz a copa balançar no mesmo rumo do tronco (antes cada copa
      // ia para o lado da própria rotação e parecia se soltar da árvore).
      mat3 rotCopa = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
      vec3 ventoMundo = vec3(uWindDir.x, 0.0, uWindDir.y);
      vec3 ventoLocal = vec3(dot(rotCopa[0], ventoMundo), dot(rotCopa[1], ventoMundo), dot(rotCopa[2], ventoMundo));
      vec2 dirCopa = length(ventoLocal.xz) > 0.0001 ? normalize(ventoLocal.xz) : vec2(0.0);
      float forcaLimitada = min(uWindForce, 1.6);
      ${balanco}
      transformed += dobraCopa;`
    );
  };
  mat.customProgramCacheKey = () => `leaf-${amp}-${height}-${rigido ? 'r' : 'f'}${comBrisa ? '-brisa' : ''}`;
  return mat;
}

type Category = 'ground' | 'bark' | 'leafTree' | 'leafUnder' | 'leafGrass';

/**
 * Quais materiais da cena recebem a clareira e de que tipo (2026-12-01).
 *
 * SÓ a copa (`leafTree`) e a casca (`barkMat`). O pedido do operador é
 * explícito: arbustos, sub-bosque, capim e grama NÃO entram — a oclusão é das
 * árvores, troncos e folhas. A tabela era usada pelo laço da cena antiga
 * (removida em 2026-12-02); hoje fica como a referência da regra
 * que `criarMateriaisFlora` (`flora_detalhada.ts`) segue — só casca e copa — e
 * é exportada para o teste provar a fiação sem montar a cena.
 */
export const MATERIAIS_OCLUSAO: Readonly<Partial<Record<Category, TipoOclusao>>> = {
  bark: 'casca',
  leafTree: 'folha',
};
