/** B135: na bocada a boca do modelo está na fruta, de qualquer lado e altura em que o ícone acende. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PoseDoCorpo } from '../src/pose_corpo';
import { colisoresDe } from '../src/sim/contato';
import { INTERAGIR } from '../src/sim/interagir';
import { distance, type Vec2, v2 } from '../src/sim/vec';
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

  it('com a fruta já na boca ela não sai do lugar', () => {
    expect(bocada(COMER.boca_m, 0, 0.5).andou).toBe(0);
  });

  /** Os passos dela até a fruta a `d` m, no rumo `rumo`, com `arvore` em pé a tantos m no mesmo rumo. */
  function passos(d: number, rumo: number, arvore?: number) {
    const m = new Mesa(), de = { ...m.corpo.pos }, ir = (r: number): Vec2 => v2(de.x + Math.cos(rumo) * r * PX, de.y + Math.sin(rumo) * r * PX);
    if (arvore !== undefined) colisoresDe(m.mundo).definir('flora', [{ tipo: 'arvore', a: ir(arvore), b: ir(arvore), raio: 0.25 * PX, altura: 5 }]);
    m.comandos.interagir('comer', { ...ir(d), alto: 0.3 });
    let deLado = 0, perto = Infinity;
    for (let k = 0; k < 240 && !m.eventos.includes('fez:comer'); k += 1) {
      const { pos, olhar } = m.corpo, x = pos.x, y = pos.y;
      m.quadro();
      const dx = m.corpo.pos.x - x, dy = m.corpo.pos.y - y, l = Math.hypot(dx, dy);
      if (l > 1e-6) deLado = Math.max(deLado, Math.abs(dx * olhar.y - dy * olhar.x) / l);
      if (arvore !== undefined) perto = Math.min(perto, distance(m.corpo.pos, ir(arvore)) / PX);
    }
    expect(m.eventos).toContain('fez:comer');
    return { deLado, perto };
  }

  it('ela só anda de frente ou de costas para a fruta, de qualquer rumo', () => {
    for (let k = 0; k < 8; k++) for (const d of [0.15, 0.4, 1.2]) expect(passos(d, (k * Math.PI) / 4).deLado, `${k} ${d}`).toBeLessThan(0.3);
  });

  it('a árvore no meio, ou atrás quando ela recua, a segura: não a atravessa, e come dali', () => {
    expect(passos(1.6, 0.7, 0.9).perto).toBeGreaterThan(0.4);
    expect(passos(0.1, 0, -0.55).perto).toBeGreaterThan(0.4);
  });
});
