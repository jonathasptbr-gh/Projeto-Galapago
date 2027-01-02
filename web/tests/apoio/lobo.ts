/** O LOBO inteiro no palco da força: o corpo, os golpes, os troncos e as pedras como no jogo, e o modelo com os ossos de verdade. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CorpoView } from '../../src/corpo_view';
import { AtorLobo } from '../../src/corpos/ator_lobo';
import { type Vec2, v2 } from '../../src/sim/vec';
import { criarGolpes } from '../../src/sistemas/golpes';
import type { FaceDoChao, FatosDoCorpo, Quadro } from '../../src/sistemas/tipos';
import { montarLobo } from '../../src/world_gen';
import { criarPalcoDaForca } from './forca';
import { DT } from './mesa';

const PX = 32, PES = ['FFL', 'FFR', 'FFBL', 'FFBR'];
export async function lerLobo(): Promise<GLTF> {
  const b = readFileSync(new URL('../../public/models/Lobo.glb', import.meta.url));
  return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
}
export type QuadroDoLobo = { boca: THREE.Vector3; testa: THREE.Vector3; pes: THREE.Vector3[]; puxada: { x: number; y: number; z: number; firme: number } | null; em: { x: number; z: number }; olhar: Vec2 };

export function criarPalcoDoLobo(flora: Parameters<typeof criarPalcoDaForca>[0], lobo: GLTF, opcoes: Parameters<typeof criarPalcoDaForca>[1]) {
  const p = criarPalcoDaForca(flora, { ...opcoes, animal: 'lobo' }), { m, corpo, jogo } = p, alto = opcoes.chao ?? (() => 0), vista = new CorpoView(), local = (q: Vec2): { x: number; z: number } => ({ x: q.x / PX, z: q.y / PX });
  const { wolf } = montarLobo(new THREE.Scene(), { ...lobo, scene: clone(lobo.scene) as THREE.Group }, 0, 0, 0), ator = new AtorLobo(wolf);
  Object.assign(jogo.fauna, { alvos: () => {} });
  Object.assign(jogo.criatura, { sobra: () => 0, nado: () => 0.6, medidas: () => ({ meio_m: 0.5 }), ator: () => ator });
  const golpes = criarGolpes(jogo), face = {
    local: (q: Vec2) => v2(q.x / PX, q.y / PX), cena: local, doCorpo: (x: number, z: number) => alto(x, z), doCorpoSemApoio: (x: number, z: number) => alto(x, z), apoioAlto: () => null, lamina: () => -Infinity, funduraSentida: () => 0, lajes: { sob: () => null, topo: () => -Infinity },
  } as unknown as FaceDoChao;
  const osso = (n: string): THREE.Vector3 => wolf.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
  function quadro(rumo: number | null = null): QuadroDoLobo {
    if (rumo !== null) m.comandos.dirigir(v2(Math.cos(rumo), Math.sin(rumo)), 'trote');
    m.quadro();
    p.eventos.push(...m.eventos.splice(0), ...corpo.drenarEventos());
    p.troncos.passo({ dt: DT } as Quadro);
    p.pedras.passo({ dt: DT } as Quadro);
    golpes.passo({ dt: DT, tempo: 0 } as Quadro, { corpo, eventos: [] } as unknown as FatosDoCorpo);
    vista.quadro({ dt: DT, corpo, ator, chao: face, fracao: 1, naLamina: false, folga: () => 1 });
    wolf.root.updateMatrixWorld(true);
    return { boca: osso('Head_end'), testa: osso('Head'), pes: PES.map(osso), puxada: corpo.golpes.puxada && { ...corpo.golpes.puxada }, em: local(corpo.pos), olhar: { ...corpo.olhar } };
  }
  return { ...p, ator, quadro };
}
