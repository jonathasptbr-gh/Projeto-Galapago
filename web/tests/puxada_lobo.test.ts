/** O tronco que não sai do lugar: ela chega, a boca fica presa na casca, o corpo puxa e as patas não saem de onde estão. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import DADOS from '../../dados/golpes.json';
import { CorpoView } from '../src/corpo_view';
import { AtorLobo } from '../src/corpos/ator_lobo';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { PERNAS } from '../src/patas_lobo';
import { Rng } from '../src/sim/rng';
import { v2 } from '../src/sim/vec';
import type { FaceDoChao } from '../src/sistemas/tipos';
import { montarLobo } from '../src/world_gen';
import { DT, Mesa } from './apoio/mesa';

const SEMENTES = [1, 7, 23, 42], PX = 32, PES = ['FFL', 'FFR', 'FFBL', 'FFBR'], MORDIDA = DADOS.animais.lobo.toque;
let lobo: GLTF;
beforeAll(async () => {
  const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  lobo = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
});

/** Ela diante de um tronco deitado de través, a `longe` m do eixo e no rumo `ang` dela, que cede `cede` m à força toda e está `baixo` m mais baixo que as patas. */
function palco(longe: number, ang: number, raio: number, cede: number, baixo = 0) {
  const { wolf } = montarLobo(new THREE.Scene(), { ...lobo, scene: clone(lobo.scene) as THREE.Group }, 0, 0, 0);
  const m = new Mesa(), vista = new CorpoView(), ator = new AtorLobo(wolf), de = { x: m.corpo.pos.x / PX, z: m.corpo.pos.y / PX };
  const face = {
    local: (p: { x: number; y: number }) => v2(p.x / PX, p.y / PX), cena: (p: { x: number; y: number }) => ({ x: p.x / PX, z: p.y / PX }),
    doCorpo: () => 0, doCorpoSemApoio: () => 0, apoioAlto: () => null, lamina: () => -Infinity, funduraSentida: () => 0, lajes: { sob: () => null, topo: () => -Infinity },
  } as unknown as FaceDoChao;
  const cx = Math.cos(ang), cz = Math.sin(ang), eixo = { x: de.x + cx * longe, z: de.z + cz * longe }, forcas: number[] = [], pos = v2(0, 0);
  const tronco: AlvoDeGolpe = {
    id: 't', tipo: 'tronco', pos, raio, kg: Infinity, alto: 0, y: raio - baixo, segura: true, miudo: false, caido: false,
    empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {}, ceder: (_d, f) => (forcas.push(f), cede * f),
  };
  // A ponta da canela, no osso dela: até onde ela sai do pé, a perna não chegou a ele.
  wolf.root.updateMatrixWorld(true);
  const no = (n: string): THREE.Object3D => wolf.root.getObjectByName(n)!, pontas = PERNAS.map(([, baixo, pe]) => no(baixo).worldToLocal(no(pe).getWorldPosition(new THREE.Vector3())));
  const osso = (n: string): THREE.Vector3 => wolf.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
  function quadro() {
    const { corpo } = m;
    m.quadro();
    const x = corpo.pos.x / PX, z = corpo.pos.y / PX, l = Math.hypot(corpo.olhar.x, corpo.olhar.y), dir = v2(0, 0);
    // O eixo é uma reta: o ponto mais perto dela.
    const s = (x - eixo.x) * -cz + (z - eixo.z) * cx;
    pos.x = eixo.x - cz * s;
    pos.y = eixo.z + cx * s;
    corpo.golpes.passo(DT, 'lobo', { x, z, rx: corpo.olhar.x / l, rz: corpo.olhar.y / l, adiante: ator.adiante(), alto: 0, parado: !corpo.emDeslocamento(), corre: false, bote: false, pousou: false, boca: { x, z, alto: 0 }, alcanca: () => true }, (_x, _z, _r, _t, visita) => visita(tronco));
    if (corpo.golpes.encara(dir)) corpo.encarar(dir, DT);
    vista.quadro({ dt: DT, corpo, ator, chao: face, fracao: 1, naLamina: false, folga: () => 1 });
    wolf.root.updateMatrixWorld(true);
    return { boca: osso('Head_end'), pes: PES.map(osso), canela: Math.max(...PERNAS.map(([, baixo, pe], i) => no(baixo).localToWorld(pontas[i].clone()).distanceTo(osso(pe)))), corpo: osso('Body'), garupa: osso(PERNAS[2][0]).y, puxada: corpo.golpes.puxada && { ...corpo.golpes.puxada } };
  }
  return { m, eixo, cx, cz, forcas, quadro };
}

describe('o tronco que não sai do lugar', () => {
  it.each(SEMENTES)('a boca não larga a casca, o corpo vai para trás e as patas ficam; semente %i', (sem) => {
    const r = new Rng(sem);
    for (let k = 0; k < 4; k++) {
      const raio = r.range(0.16, 0.4), longe = raio + r.range(0.3, 1.3), ang = r.range(-3.1, 3.1), cede = k % 2 ? 0.1 : 0, p = palco(longe, ang, raio, cede), onde = `${k} ${longe} ${ang} ${raio}`;
      for (let i = 0; i < 20; i++) p.quadro();
      p.m.corpo.golpear({ x: p.eixo.x, z: p.eixo.z });
      let q = p.quadro(), antes = q, n = 0;
      for (; n < 200 && !(q.puxada && q.puxada.firme === 1); n++) q = p.quadro();
      expect(n, onde).toBeLessThan(140);
      const meio = q.corpo;
      let pes = q.pes;
      let recuou = 0, canela = 0;
      for (n = 0; q.puxada?.firme === 1; n++) {
        const { puxada } = q;
        expect(q.boca.distanceTo(new THREE.Vector3(puxada.x, puxada.y, puxada.z)), onde).toBeLessThan(0.02);
        // (a passada que a trouxe acaba de pousar)
        if (n === 8) pes = q.pes;
        if (n > 8) q.pes.forEach((v, i) => expect(v.distanceTo(pes[i]), `${onde} pé ${i}`).toBeLessThan(0.01));
        canela = Math.max(canela, q.canela);
        recuou = Math.max(recuou, (meio.x - q.corpo.x) * p.cx + (meio.z - q.corpo.z) * p.cz);
        antes = q;
        q = p.quadro();
      }
      expect(n * DT, onde).toBeCloseTo(MORDIDA.puxa_s, 1);
      // Parada no meio da passada, as pernas esticadas a seguram: recua menos, e nenhuma larga o pé.
      expect(recuou, onde).toBeGreaterThan(0.04);
      expect(canela, onde).toBeLessThan(0.06);
      expect(p.forcas.at(-1), onde).toBe(0);
      expect(antes).toBeTruthy();
    }
  });
  it.each(SEMENTES)('mais baixo que as patas, ela desce o peito, e não a garupa; semente %i', (sem) => {
    const r = new Rng(sem);
    for (let k = 0; k < 4; k++) {
      const raio = r.range(0.13, 0.2), baixo = r.range(0.22, 0.38), longe = raio + r.range(0.3, 0.9), p = palco(longe, r.range(-3.1, 3.1), raio, 0, baixo), onde = `${k} ${longe} ${raio} ${baixo}`;
      for (let i = 0; i < 20; i++) p.quadro();
      const dePe = p.quadro().garupa;
      p.m.corpo.golpear({ x: p.eixo.x, z: p.eixo.z });
      let q = p.quadro(), puxou = 0, menor = Infinity, pior = 0;
      for (let n = 0; n < 300; n++, q = p.quadro()) {
        if (q.puxada?.firme !== 1) continue;
        puxou++;
        menor = Math.min(menor, q.garupa);
        pior = Math.max(pior, q.boca.distanceTo(new THREE.Vector3(q.puxada.x, q.puxada.y, q.puxada.z)));
      }
      expect(puxou, onde).toBeGreaterThan(30);
      expect(pior, onde).toBeLessThan(0.02);
      expect(dePe - menor, onde).toBeLessThan(0.12);
    }
  });
});
