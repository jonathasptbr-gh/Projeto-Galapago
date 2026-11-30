import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Cena, MeshData } from './types';
import { MAP, larguraRio, rioX, startLocal } from './data';
import { criarNuvens, comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { criarChao, type Chao } from './chao_view';
import { criarGrama, type Grama } from './grama_view';
import { criarRelevo, type Relevo } from './relevo_view';
import { aplicarFolhagem, criarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { aplicarOclusao, criarOclusao, type TipoOclusao, type UniformesOclusao } from './oclusao_view';
import superficieJson from './data/superficie.json';
import terrenosJson from './data/terrenos.json';
import folhagemJson from './data/folhagem.json';
import camera3dJson from './data/camera3d.json';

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
  clips: string[];
  /** Altura local do ponto mais baixo do modelo: o root fica em `chão - foot`. */
  foot: number;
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
  /** Oclusão: máscara de polígonos aberta pelo caminho câmera→animal (copa/casca). */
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

function makeGeometry(data: MeshData): THREE.BufferGeometry {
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
 * lado da sua própria rotação). Vale para a cena detalhada (`world.ts`); o
 * gerador (`world_gen.ts`) ainda desenha tronco rígido.
 */
function makeBarkMaterial(wind: WindUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.name = 'casca';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVentoTime = wind.time;
    shader.uniforms.uVentoDir = wind.dir;
    shader.uniforms.uVentoForca = wind.force;
    shader.vertexShader =
      'uniform float uVentoTime;\nuniform vec2 uVentoDir;\nuniform float uVentoForca;\n' + shader.vertexShader;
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
        float ondaVento = 0.75 + 0.25 * sin(uVentoTime * 1.0 + baseArvore.x * 0.45 + baseArvore.z * 0.33);
        transformed.xz += dirVento * (alturaVento * alturaVento) * forcaVento * ondaVento;
      #endif`
    );
  };
  mat.customProgramCacheKey = () => 'casca-vento';
  return mat;
}

function makeLeafMaterial(
  wind: WindUniforms,
  amp: number,
  height: number,
  rigido: boolean
): THREE.MeshLambertMaterial {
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
    shader.vertexShader =
      'uniform float uWindTime;\nuniform vec2 uWindDir;\nuniform float uWindForce;\nuniform float uWindAmp;\nuniform float uWindHeight;\n' +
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
         float ondaCopa = 0.75 + 0.25 * sin(uWindTime * 1.0 + baseCopa.x * 0.45 + baseCopa.z * 0.33);
         float windSway = forcaTronco * hCopa * hCopa * ondaCopa
           + sin(uWindTime * 1.6 + baseCopa.x * 0.5 + baseCopa.z * 0.4) * 0.1 * forcaLimitada;`
      : `float windH = clamp(position.y / uWindHeight, 0.0, 1.0);
         float windSway = sin(uWindTime * 1.8 + windWorld.x * 0.45 + windWorld.z * 0.33) * forcaLimitada * uWindAmp * pow(windH, 1.5);`;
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
      transformed.xz += dirCopa * windSway;`
    );
  };
  mat.customProgramCacheKey = () => `leaf-${amp}-${height}-${rigido ? 'r' : 'f'}`;
  return mat;
}

type Category = 'ground' | 'bark' | 'leafTree' | 'leafUnder' | 'leafGrass';

/**
 * Quais materiais da cena recebem a clareira e de que tipo (2026-12-01).
 *
 * Copa (`leafTree`), casca (`barkMat`) e sub-bosque (`leafUnder`): o CAMINHO
 * de polígonos precisa abrir a vegetação baixa também — só copa/tronco deixava
 * a grama e os arbustos tapando a clareira. A grama (cartões/cerdas/flores) é
 * patcheada dentro de `criarGrama`, porque o material dela nasce lá. A tabela
 * é usada pelo laço de `buildWorld` e é exportada para o teste provar a fiação
 * sem montar a cena.
 */
export const MATERIAIS_OCLUSAO: Readonly<Partial<Record<Category, TipoOclusao>>> = {
  bark: 'casca',
  leafTree: 'folha',
  // O CAMINHO precisa abrir também o sub-bosque: ele não tapa o animal, mas é
  // vegetação em cima da clareira. O capim da cena (`leafGrass`) e a grama
  // volumétrica (cartões/cerdas/flores, patcheada dentro de `criarGrama`)
  // também abrem; sem isso o caminho ficava tapado pela vegetação baixa.
  leafUnder: 'folha',
  leafGrass: 'folha',
};

function categoryOf(malha: string): Category {
  if (
    malha.startsWith('Folhas_Mata') ||
    malha.startsWith('Folhas_Figueira') ||
    malha.startsWith('Folhas_Emergente') ||
    malha.startsWith('Folhas_Arvoreta') ||
    malha.startsWith('Folhas_Palmeira') ||
    malha === 'Moldura_folhas'
  ) return 'leafTree';
  if (malha.startsWith('Samambaias') || malha.startsWith('Sub_bosque')) return 'leafUnder';
  if (malha.startsWith('Gramineas')) return 'leafGrass';
  if (
    malha.startsWith('Troncos') ||
    malha === 'Moldura_troncos' ||
    malha.startsWith('Rochas')
  ) return 'bark';
  return 'ground';
}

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
        positions[o + 1] = 0.07;
        positions[o + 2] = p.z + nz;
        positions[o + 3] = p.x - nx;
        positions[o + 4] = 0.07;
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

function makeWater(scene: THREE.Scene): {
  uniforms: {
    uTime: { value: number };
    uLuz: { value: THREE.Color };
    uNeblina: { value: number };
    uNeblinaCor: { value: THREE.Color };
  };
} {
  const z0 = MAP.Z0;
  const z1 = MAP.Z0 + MAP.H;
  const step = 0.5;
  const n = Math.ceil((z1 - z0) / step);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const z = z0 + (i / n) * (z1 - z0);
    const c = rioX(z);
    const w = larguraRio(z) + 0.02;
    positions.push(c - w, -0.12, z, c + w, -0.12, z);
    uvs.push(0, i / n, 1, i / n);
    if (i < n) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    // Luz vinda do relógio (`ceu_view.ts`): o rio não é Lambert, então sem
    // isso ele ficaria 100% aceso de noite.
    uLuz: { value: new THREE.Color(1, 1, 1) },
    // Neblina do clima: além da névoa por distância, a água se dissolve na
    // cor da névoa — senão ela continua sendo a faixa mais clara da cena.
    uNeblina: { value: 0 },
    uNeblinaCor: { value: new THREE.Color(0xffffff) },
    // Névoa: o shader da água não é Lambert, então ela entra por chunks.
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
    name: 'agua',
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
      uniform vec3 uNeblinaCor;
      uniform float uNeblina;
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
        col = mix(col * uLuz, uNeblinaCor, clamp(uNeblina * 0.9, 0.0, 0.92));
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  scene.add(mesh);
  return { uniforms };
}

async function loadWolf(scene: THREE.Scene, cena: Cena): Promise<WolfActor> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/Lobo.glb`);
  const root = gltf.scene;
  root.scale.setScalar(0.25);
  root.rotation.y = Math.PI;

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const foot = Number.isFinite(box.min.y) ? box.min.y : 0;
  root.position.y = -foot;

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });

  const [x, z] = startLocal(cena);
  root.position.x = x;
  root.position.z = z;
  scene.add(root);

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) {
    actions.set(clip.name, mixer.clipAction(clip));
  }
  const clips = [...actions.keys()];
  let current: THREE.AnimationAction | null = null;
  const setClip = (name: string) => {
    const next = actions.get(name) ?? actions.get('Idle') ?? actions.values().next().value;
    if (!next || next === current) return;
    next.reset().setEffectiveWeight(1).play();
    if (current) current.crossFadeTo(next, 0.18, false);
    current = next;
  };
  /** Velocidade da marcha: casa a passada do clipe com a velocidade real do corpo. */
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

  return { root, mixer, setClip: trocar, setMarcha, clips, foot };
}

export async function buildWorld(scene: THREE.Scene, cena: Cena): Promise<World> {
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

  const nuvens = criarNuvens();
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  groundMat.name = 'chao';
  // Sombra de nuvem no chão: mancha que anda com o vento, densa com o clima.
  comSombraDeNuvens(groundMat, nuvens);
  // Chão por cima da sombra de nuvem: mesmo material, outro ponto de injeção
  // (`map_fragment`), com a textura de detalhe e o splat da superfície.
  const chao = criarChao(groundMat, superficieJson, nuvens);
  // Neve nos objetos (2026-11-30): o `barkMat` cobre troncos, Rochas e
  // Troncos_caidos, então um patch só resolve os três. Encadeia DEPOIS do
  // vento (o `onBeforeCompile` de antes roda primeiro) e lê o MESMO splat do
  // chão, por referência.
  const barkMat = makeBarkMaterial(wind);
  aplicarNeveNoObjeto(barkMat, chao.uniforms, superficieJson);
  const leafTree = makeLeafMaterial(wind, 0.3, 9, true);
  const leafUnder = makeLeafMaterial(wind, 0.22, 2.2, false);
  const leafGrass = makeLeafMaterial(wind, 0.25, 0.9, false);
  // Folhagem: o mesmo conjunto de uniforms nas três camadas de folha, cada
  // patch encadeado DEPOIS do vento. A copa da árvore é rígida (perde folha
  // inteira no inverno e recebe a paleta cheia); o sub-bosque e o capim não.
  const folhagem = criarFolhagem(folhagemJson);
  aplicarFolhagem(leafTree, folhagem, true);
  aplicarFolhagem(leafUnder, folhagem, false);
  aplicarFolhagem(leafGrass, folhagem, false);
  const mats: Record<Category, THREE.Material> = {
    ground: groundMat,
    bark: barkMat,
    leafTree,
    leafUnder,
    leafGrass,
  };
  // CLAREIRA DE POLÍGONOS (terceiro modelo, 2026-12-01): encadeada por ÚLTIMO,
  // depois do vento, da folhagem e da neve. A tabela decide quem recebe: copa,
  // casca e sub-bosque. A grama (cartões/cerdas/flores) é patcheada dentro de
  // `criarGrama`, que recebe o mesmo conjunto.
  const oclusao = criarOclusao(camera3dJson, {
    largura: Math.max(1, (cena.mundo.celulas[0] ?? '').length),
    altura: cena.mundo.celulas.length,
    origem: [MAP.X0, MAP.Z0],
  });
  for (const [chave, tipo] of Object.entries(MATERIAIS_OCLUSAO) as [Category, TipoOclusao][]) {
    aplicarOclusao(mats[chave], oclusao, tipo);
  }

  const group = new THREE.Group();
  scene.add(group);

  // GRAMA VOLUMÉTRICA (carpete de cartões + cerdas + flores): as três camadas
  // usam os MESMOS uniforms do chão (splat, canto e tamanho do mundo) e o vento
  // das árvores, para a grama abrir caminho na pegada e balançar junto com a
  // copa. A máscara dela desliga a terra da pisada no chão (`chao_view.ts`).
  // `nuvens` entra também aqui: a grama escurece sob a MESMA mancha do chão.
  // A legenda dos terrenos entra para o campo de ALTURA do plantio: a grama
  // nasce no piso da célula (rampa/planalto), não em y=0 (2026-11-30).
  const grama = criarGrama(cena.mundo.celulas, chao.uniforms, superficieJson, nuvens, {
    terrenos: terrenosJson,
    oclusao,
  });
  grama.uniforms.uVentoTime = wind.time;
  grama.uniforms.uVentoDir = wind.dir;
  grama.uniforms.uVentoForca = wind.force;
  group.add(grama.mesh);

  const geoCache = new Map<string, THREE.BufferGeometry>();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  // O chão é o batch `Solo_continuo` (matriz identidade, 1 instância); se a
  // cena não tiver esse nome, o primeiro batch que usa o `groundMat`.
  let chaoMesh: THREE.InstancedMesh | undefined;

  for (const batch of cena.batches) {
    if (!batch.visivel) continue;
    const data = cena.meshes[batch.malha];
    if (!data) continue;
    let geo = geoCache.get(batch.malha);
    if (!geo) {
      geo = makeGeometry(data);
      geoCache.set(batch.malha, geo);
    }
    const cat = categoryOf(batch.malha);
    const mat = mats[cat];
    const count = batch.transformacoes.length;
    const inst = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const t = batch.transformacoes[i];
      matrix.fromArray([
        t[0], t[1], t[2], 0,
        t[3], t[4], t[5], 0,
        t[6], t[7], t[8], 0,
        t[9], t[10], t[11], 1,
      ]);
      inst.setMatrixAt(i, matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (batch.cores.length === count) {
      for (let i = 0; i < count; i++) {
        const c = batch.cores[i];
        color.setRGB(c[0], c[1], c[2]);
        inst.setColorAt(i, color);
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
    inst.castShadow = batch.projeta_sombra && cat !== 'ground';
    inst.receiveShadow = true;
    inst.frustumCulled = true;
    inst.computeBoundingSphere();
    group.add(inst);
    if (cat === 'ground' && mat === groundMat) {
      if (!chaoMesh || batch.malha === 'Solo_continuo') chaoMesh = inst;
    }
  }

  // RELEVO VOLUMÉTRICO (C6): uma CÓPIA da malha do chão (mesma geometria e as
  // mesmas matrizes de instância) com um material próprio que levanta a neve e
  // a lama no vértice e descarta o resto no fragmento. Um draw call; o chão
  // original continua desenhando a cor por baixo.
  const relevo = chaoMesh ? criarRelevo(chaoMesh, chao.uniforms, superficieJson, nuvens) : undefined;
  if (relevo) group.add(relevo.mesh);

  const water = makeWater(scene);
  const path = makePath(scene);
  const wolf = await loadWolf(scene, cena);
  const [sx, sz] = startLocal(cena);

  // A direção da luz vem do relógio (`ceu_view.ts` escreve aqui); o desvio
  // inicial é o do meio-dia da cena antiga.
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
    waterUniforms: water.uniforms as { uTime: { value: number } },
    wind,
    path,
    sun,
    hemi,
    sunDir,
    nuvens,
    chao,
    grama,
    folhagem,
    oclusao,
    relevo,
    start: [sx, sz],
    updateSun,
    setWolfAt(x: number, z: number) {
      wolf.root.position.x = x;
      wolf.root.position.z = z;
    },
  };
}

export function waterTime(world: World, t: number): void {
  world.waterUniforms.uTime.value = t;
}
