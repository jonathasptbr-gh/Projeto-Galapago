/** O lado da página de `corpos.mjs`: os corpos numa bancada vazia, para acertar a forma sem abrir o mundo. */
import * as THREE from 'three';
import { CorpoAnimal, type CodigoCorpo, type NomePele } from '../src/corpos/corpo_animal';
import type { NomePose } from '../src/corpos/pose';
import { criarEstiloCriatura } from '../src/criatura_estilo';
import type { EstiloCriatura } from '../src/estilo';
import type { WolfActor } from '../src/world';
import { carregarLobo } from '../src/world_gen';
import { alturaVisivelPeloTeto } from '../src/sim/mapa/estatico_janela';
import type { MapaGerado } from '../src/sim/mapa/janela';

export interface Peca { codigo: CodigoCorpo; pele?: NomePele; pose?: NomePose; fase?: number; x?: number; z?: number; rumo?: number; pontos?: boolean }
export interface Vista { pecas: Peca[]; w: number; h: number; altura: number; pitch: number; yaw?: number; foco?: [number, number, number]; fundo?: string; chao?: string }

const MARCADOR = new THREE.SphereGeometry(0.045, 8, 6), PINO = new THREE.CylinderGeometry(0.012, 0.012, 0.22, 5).rotateX(Math.PI / 2).translate(0, 0, 0.11);

/** Uma esfera e um pino em cada ponto de adereço. */
export function marcarPontos(corpo: CorpoAnimal): void {
  Object.values(corpo.pontos).forEach((o, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / 7, 0.9, 0.45), depthTest: false, transparent: true });
    for (const g of [MARCADOR, PINO]) { const m = new THREE.Mesh(g, mat); m.renderOrder = 999; o.add(m); }
  });
}

let desenho: THREE.WebGLRenderer | null = null;

export function bancada(v: Vista): { url: string; triangulos: Record<string, number>; chamadas: number } {
  desenho ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  desenho.setSize(v.w, v.h, false);
  desenho.shadowMap.enabled = true;
  const cena = new THREE.Scene();
  cena.background = new THREE.Color(v.fundo ?? '#7f9a5a');
  const sol = new THREE.DirectionalLight('#fff2dd', 2.6);
  sol.position.set(-4, 7, 3);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  cena.add(sol, new THREE.HemisphereLight('#cfe2ff', '#6b6a4a', 1.5));
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: v.chao ?? v.fundo ?? '#7f9a5a', roughness: 1 }));
  chao.receiveShadow = true;
  cena.add(chao);
  const triangulos: Record<string, number> = {};
  for (const p of v.pecas) {
    const c = new CorpoAnimal(p.codigo, p.pele);
    c.root.position.set(p.x ?? 0, 0, p.z ?? 0);
    c.root.rotation.y = p.rumo ?? 0;
    c.posar(p.pose ?? 'parado', p.fase ?? 0);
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
export interface NoJogo extends Omit<Peca, 'codigo'> { codigo: CodigoCorpo | 'lobo'; clipe?: string }
interface Jogo {
  scene: THREE.Scene; janela: MapaGerado; corpo: { pos: { x: number; y: number } };
  world: { wolf: WolfActor };
}

const postos: THREE.Object3D[] = [];
const COR_DO_LOBO: Record<NomePele, EstiloCriatura> = {
  albino: { escuro: '#e2a69c', claro: '#fffaf5', claroNeve: '#e3b3ab', realce: 1, mancha: 0.16, rugosidade: 1 },
  selvagem: { escuro: '#2b2622', claro: '#8d8478', claroNeve: '#8d8478', realce: 1, mancha: 0.3, rugosidade: 1 },
};

/** Tira os corpos da foto anterior e põe os desta em volta de (`cx`, `cz`), cada um no chão dele. */
export async function porNoJogo(pecas: NoJogo[], cx: number, cz: number, neve: number): Promise<Record<string, number>> {
  const G = (window as unknown as { __GALAPAGO__: Jogo }).__GALAPAGO__, triangulos: Record<string, number> = {};
  for (const o of postos.splice(0)) o.removeFromParent();
  for (const p of pecas) {
    const x = cx + (p.x ?? 0), z = cz + (p.z ?? 0), y = alturaVisivelPeloTeto(G.janela, x, z);
    let root: THREE.Object3D;
    if (p.codigo === 'lobo') {
      const { wolf } = await carregarLobo(G.scene, x, z, y);
      criarEstiloCriatura(wolf.root, COR_DO_LOBO[p.pele ?? 'albino'])(neve, 0);
      wolf.setClip(p.clipe ?? 'Idle');
      wolf.mixer.update((p.fase ?? 0) * 1.2);
      root = wolf.root;
    } else {
      const c = new CorpoAnimal(p.codigo, p.pele);
      c.posar(p.pose ?? 'parado', p.fase ?? 0);
      c.pelo(neve, 0);
      if (p.pontos) marcarPontos(c);
      c.root.position.set(x, y, z);
      G.scene.add(c.root);
      triangulos[p.codigo] = c.triangulos;
      root = c.root;
    }
    root.rotation.y = p.rumo ?? 0;
    root.updateMatrixWorld(true);
    postos.push(root);
  }
  return triangulos;
}
