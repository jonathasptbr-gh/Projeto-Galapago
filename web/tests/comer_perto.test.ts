/** B135: na bocada a boca do modelo está na fruta, de qualquer lado e altura em que o ícone acende. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PoseDoCorpo } from '../src/pose_corpo';
import { INTERAGIR } from '../src/sim/interagir';
import { v2 } from '../src/sim/vec';
import { montarLobo } from '../src/world_gen';
import { DT, Mesa } from './apoio/mesa';

const PX = 32, COMER = INTERAGIR.fazer.comer, LONGE_M = 0.35;
let wolf: ReturnType<typeof montarLobo>['wolf'];
/** O vértice da ponta do focinho. */
let focinho: [THREE.SkinnedMesh, number];
const p = new THREE.Vector3();
const lugar = ([m, i]: [THREE.SkinnedMesh, number]): THREE.Vector3 => m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);

beforeAll(async () => {
  const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  const g = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
  ({ wolf } = montarLobo(new THREE.Scene(), g as never, 0, 0, 0));
  wolf.root.updateMatrixWorld(true);
  let frente = Infinity;
  wolf.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.skeleton.update();
    for (let i = 0; i < m.geometry.getAttribute('position').count; i += 1) if (lugar([m, i]).z < frente) { frente = p.z; focinho = [m, i]; }
  });
});

/** Ela come a fruta a `d` m, no rumo `rumo` do olhar dela e a `alto` m do chão: a que distância fica o focinho na bocada, e quanto andou (m). */
function bocada(d: number, rumo: number, alto: number, subida = 0) {
  const m = new Mesa(), pose = new PoseDoCorpo(), de = { ...m.corpo.pos }, { root } = wolf;
  const fruta = v2(de.x + Math.cos(rumo) * d * PX, de.y + Math.sin(rumo) * d * PX), chao = (x: number): number => (x - fruta.x / PX) * Math.tan(subida);
  expect(m.comandos.interagir('comer', { ...fruta, alto })).toBe('ok: comer');
  let quanto = 0;
  for (let k = 0; k < 240 && !m.eventos.includes('fez:comer'); k += 1) {
    pose.soltar(root, DT, m.corpo);
    const { pos, olhar } = m.corpo, x = pos.x / PX;
    root.position.set(x, chao(x) - wolf.foot, pos.y / PX);
    root.rotation.set(-subida * olhar.x, Math.PI + Math.atan2(-olhar.x, -olhar.y), 0, 'YXZ');
    wolf.mixer.update(DT);
    pose.aplicar(root);
    root.updateMatrixWorld(true);
    focinho[0].skeleton.update();
    quanto = lugar(focinho).distanceTo(new THREE.Vector3(fruta.x / PX, alto, fruta.y / PX));
    m.quadro();
  }
  expect(m.eventos).toContain('fez:comer');
  return { boca: quanto, andou: Math.hypot(m.corpo.pos.x - de.x, m.corpo.pos.y - de.y) / PX };
}

describe('come de perto', () => {
  const ALTURAS = [0, 0.2, 0.4, 0.6, 0.8, COMER.alto_m], ATE = COMER.alcance_m + INTERAGIR.folga_m;
  it.each(ALTURAS)('a %f m do chão, de frente, de lado e de trás, perto ou no fim do alcance', (alto) => {
    const longe = [0, 1, 2, 3, 4, 5].flatMap((k) => [0.1, 0.5, 1, ATE].map((d) => bocada(d, (k * Math.PI) / 3, alto).boca));
    expect(Math.max(...longe)).toBeLessThan(LONGE_M);
  });

  it('na encosta, para cima e para baixo', () => {
    // `alto` é do chão da fruta; o alcance se conta do chão dela.
    const longe = [0.4, -0.4].flatMap((s) => [0.05, 0.3, 0.55].map((alto) => bocada(1, 0, alto, s).boca));
    expect(Math.max(...longe)).toBeLessThan(LONGE_M);
  });

  it('da fruta do chão para a do galho, o pescoço não salta', () => {
    const m = new Mesa(), pose = new PoseDoCorpo(), { root } = wolf, frente = v2(m.corpo.pos.x + COMER.boca_m * PX, m.corpo.pos.y);
    let antes: THREE.Vector3 | null = null, maior = 0;
    for (const alto of [0.05, 0.9]) {
      m.comandos.interagir('comer', { ...frente, alto });
      for (let k = 0; k < 20; k += 1) {
        pose.soltar(root, DT, m.corpo);
        root.position.set(0, -wolf.foot, 0);
        root.rotation.set(0, Math.PI, 0);
        wolf.mixer.update(DT);
        pose.aplicar(root);
        root.updateMatrixWorld(true);
        focinho[0].skeleton.update();
        const agora = lugar(focinho).clone();
        if (antes) maior = Math.max(maior, agora.distanceTo(antes));
        antes = agora;
        m.quadro();
      }
    }
    expect(antes!.y).toBeGreaterThan(0.6);
    expect(maior).toBeLessThan(0.2);
  });

  it('com a fruta já na boca ela não sai do lugar', () => {
    expect(bocada(COMER.boca_m, 0, 0.5).andou).toBe(0);
  });
});
