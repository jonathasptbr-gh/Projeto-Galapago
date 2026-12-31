/** O lado da página de `corpos.mjs`: os corpos numa bancada vazia, para acertar a forma sem abrir o mundo. */
import * as THREE from 'three';
import { CorpoAnimal, dadosDoCorpo, marchaDe, poseDe, sobeNaNeve, type CodigoCorpo, type NomePele } from '../src/corpos/corpo_animal';
import { misturarPoses, type NomePose } from '../src/corpos/pose';
import { criarEstiloCriatura } from '../src/criatura_estilo';
import { ESTILO_PADRAO, type EstiloCriatura } from '../src/estilo';
import { ritmoDoLobo } from '../src/patas_lobo';
import { LUZ_DOS_ELEMENTOS } from '../src/luz_dos_elementos';
import type { WolfActor } from '../src/world';
import { carregarLobo } from '../src/world_gen';
import superficieJson from '../../dados/superficie.json';
import { lerVolume } from '../src/sim/relevo';
import { alturaVisivelPeloTeto } from '../src/sim/mapa/estatico_janela';
import type { MapaGerado } from '../src/sim/mapa/janela';

export interface Peca { codigo: CodigoCorpo; pele?: NomePele; pose?: NomePose; fase?: number; x?: number; z?: number; rumo?: number; pontos?: boolean; /** A mistura com outra pose: `quanto` de `para`, na fase `faseDe`. */ para?: NomePose; quanto?: number; faseDe?: number; /** Quanto o tamanho muda, só na foto. */ escala?: number }
export interface Vista { pecas: Peca[]; w: number; h: number; altura: number; pitch: number; yaw?: number; foco?: [number, number, number]; fundo?: string; chao?: string; /** Risca o chão de meio em meio metro: no filme, mostra se o pé desliza. */ grade?: boolean }

const MARCADOR = new THREE.SphereGeometry(0.045, 8, 6), PINO = new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5).rotateX(Math.PI / 2).translate(0, 0, 0.11);

/** Uma esfera e um pino em cada ponto de adereço. */
export function marcarPontos(corpo: CorpoAnimal): void {
  Object.values(corpo.pontos).forEach((o, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / 7, 0.9, 0.45), depthTest: false, transparent: true });
    for (const g of [MARCADOR, PINO]) { const m = new THREE.Mesh(g, mat); m.renderOrder = 999; o.add(m); }
  });
}

/** A pose e o tamanho que a peça pede. */
function arrumar(c: CorpoAnimal, p: Omit<Peca, 'codigo' | 'pele'>): void {
  const de = p.pose ?? 'parado', fase = p.fase ?? 0;
  c.root.scale.multiplyScalar(p.escala ?? 1);
  if (p.para) c.aplicar(misturarPoses(poseDe(c.codigo, de, fase), poseDe(c.codigo, p.para, p.faseDe ?? 0), p.quanto ?? 0));
  else c.posar(de, fase);
}

let desenho: THREE.WebGLRenderer | null = null;

export function bancada(v: Vista): { url: string; triangulos: Record<string, number>; chamadas: number } {
  desenho ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  desenho.setSize(v.w, v.h, false);
  desenho.shadowMap.enabled = true;
  const cena = new THREE.Scene();
  cena.background = new THREE.Color(v.fundo ?? '#7f9a5a');
  const sol = new THREE.DirectionalLight('#fff2dd', 1.7);
  sol.position.set(-4, 7, 3);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.normalBias = 0.02;
  Object.assign(sol.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  cena.add(sol, new THREE.HemisphereLight('#cfe2ff', '#6b6a4a', 1.15));
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: v.chao ?? v.fundo ?? '#7f9a5a', roughness: 1 }));
  chao.receiveShadow = true;
  cena.add(chao);
  // No jogo o quadro mede a luz do céu; aqui ela sairia cheia e o branco perderia o volume.
  LUZ_DOS_ELEMENTOS.uElCeu.value.setScalar(0.42);
  if (v.grade) {
    const g = new THREE.GridHelper(60, 120, '#3f5a30', '#3f5a30');
    g.position.y = 0.004;
    cena.add(g);
  }
  const triangulos: Record<string, number> = {};
  for (const p of v.pecas) {
    const c = new CorpoAnimal(p.codigo, p.pele);
    c.root.position.set(p.x ?? 0, 0, p.z ?? 0);
    c.root.rotation.y = p.rumo ?? 0;
    arrumar(c, p);
    if (p.pontos) marcarPontos(c);
    cena.add(c.root);
    triangulos[p.codigo] = c.triangulos;
  }
  const a = v.w / v.h, cam = new THREE.OrthographicCamera((-v.altura * a) / 2, (v.altura * a) / 2, v.altura / 2, -v.altura / 2, 0.1, 100);
  cam.position.setFromSphericalCoords(30, Math.PI / 2 - (v.pitch * Math.PI) / 180, v.yaw ?? 0).add(new THREE.Vector3(...(v.foco ?? [0, 0.4, 0])));
  cam.lookAt(...(v.foco ?? [0, 0.4, 0]));
  desenho.render(cena, cam);
  return { url: desenho.domElement.toDataURL('image/png'), triangulos, chamadas: desenho.info.render.calls };
}

/** Um corpo posto no jogo aberto: `x` e `z` a partir do meio da cena; `lobo` é o do jogo, na cor de `pele`. */
export interface NoJogo extends Omit<Peca, 'codigo' | 'pele'> { codigo: CodigoCorpo | 'lobo'; pele?: NomePele | 'hoje'; clipe?: string; /** No filme, quanto anda (m/s). */ vel?: number }
interface Jogo {
  scene: THREE.Scene; janela: MapaGerado; corpo: { pos: { x: number; y: number } };
  world: { wolf: WolfActor };
  superficie: { pisar(x: number, z: number): void; amostrar(x: number, z: number): { neve: number } };
}

interface Posto { readonly p: NoJogo; readonly root: THREE.Object3D; readonly corpo: CorpoAnimal | null; readonly lobo: WolfActor | null }
const postos: Posto[] = [];
/** `hoje` é o lobo como está no jogo; as outras duas são proposta de cor, sem mexer nele. */
const COR_DO_LOBO: Record<NomePele | 'hoje', EstiloCriatura> = {
  hoje: ESTILO_PADRAO.criatura,
  albino: { escuro: '#a5807d', claro: '#ffffff', claroNeve: '#fdfdff', realce: 1, mancha: 0.16, rugosidade: 1 },
  selvagem: { escuro: '#4b4038', claro: '#b8ab98', claroNeve: '#b8ab98', realce: 1, mancha: 0.3, rugosidade: 1 },
};

/** Onde o lobo pisa, ao longo do corpo (m); os outros dizem pelos `contatos`. */
const PISA_DO_LOBO = [-0.3, 0.3], VOLUME = lerVolume(superficieJson.visual.volume);

/** Tira os corpos da foto anterior e põe os desta em volta de (`cx`, `cz`), cada um no chão dele. */
export async function porNoJogo(pecas: NoJogo[], cx: number, cz: number): Promise<Record<string, number>> {
  const G = (window as unknown as { __GALAPAGO__: Jogo }).__GALAPAGO__, triangulos: Record<string, number> = {};
  for (const o of postos.splice(0)) o.root.removeFromParent();
  for (const p of pecas) {
    const x = cx + (p.x ?? 0), z = cz + (p.z ?? 0), y = alturaVisivelPeloTeto(G.janela, x, z), neve = G.superficie.amostrar(x, z).neve;
    let root: THREE.Object3D, corpo: CorpoAnimal | null = null, lobo: WolfActor | null = null;
    if (p.codigo === 'lobo') {
      const { wolf } = await carregarLobo(G.scene, x, z, y);
      criarEstiloCriatura(wolf.root, COR_DO_LOBO[p.pele ?? 'hoje'])(neve, 0);
      wolf.setClip(p.clipe ?? 'Idle');
      wolf.mixer.update((p.fase ?? 0) * 1.2);
      root = wolf.root;
      lobo = wolf;
    } else {
      const c = new CorpoAnimal(p.codigo, p.pele === 'hoje' ? 'albino' : p.pele);
      arrumar(c, p);
      c.pelo(neve, 0);
      if (p.pontos) marcarPontos(c);
      c.root.position.set(x, y + sobeNaNeve(p.codigo, neve, VOLUME), z);
      G.scene.add(c.root);
      triangulos[p.codigo] = c.triangulos;
      root = c.root;
      corpo = c;
    }
    root.rotation.y = p.rumo ?? 0;
    root.updateMatrixWorld(true);
    // A grama se abre como sob quem joga: a trilha do jogo, carimbada ao longo do corpo.
    if (corpo) for (const c of corpo.contatos(p.pose ?? 'parado')) G.superficie.pisar(c.x, c.z);
    else for (const u of PISA_DO_LOBO) G.superficie.pisar(x + Math.sin(p.rumo ?? 0) * u, z + Math.cos(p.rumo ?? 0) * u);
    postos.push({ p, root, corpo, lobo });
  }
  return triangulos;
}

/** O instante `t` (s) do filme: cada um anda `vel` para onde olha, com a fase da marcha pela distância. `dt` move o clipe do lobo. */
export function filmar(cx: number, cz: number, t: number, dt: number): void {
  const G = (window as unknown as { __GALAPAGO__: Jogo }).__GALAPAGO__;
  for (const { p, root, corpo, lobo } of postos) {
    const anda = (p.vel ?? 0) * t, rumo = p.rumo ?? 0, x = cx + (p.x ?? 0) + Math.sin(rumo) * anda, z = cz + (p.z ?? 0) + Math.cos(rumo) * anda;
    root.position.set(x, alturaVisivelPeloTeto(G.janela, x, z) - (lobo?.foot ?? 0), z);
    if (corpo) {
      const nome = p.pose ?? 'parado', m = marchaDe(corpo.codigo, nome), d = dadosDoCorpo(corpo.codigo);
      corpo.posar(nome, (p.fase ?? 0) + (m ? anda / (m.passada * d.porte) : t / (d.tempos[nome] ?? 1)));
    } else if (lobo) {
      lobo.setMarcha(p.vel ? ritmoDoLobo(p.clipe ?? 'Walk', p.vel) : 1);
      lobo.mixer.update(dt);
    }
    root.updateMatrixWorld(true);
  }
}
