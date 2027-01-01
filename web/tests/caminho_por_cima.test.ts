import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PathView } from '../src/path_view';

/** B33: o pontilhado do caminho por cima de tudo; T1b: sem contorno (escolha do teste guiado do T1). */
describe('caminho por cima', () => {
  const traco = [{ x: 0, y: 0 }, { x: 60, y: 0 }];
  const local = (q: { x: number; y: number }) => ({ x: q.x, z: q.y });
  const mat = (o: THREE.Object3D) => (o as THREE.Mesh).material as THREE.MeshBasicMaterial;

  it('mora na cena de cima, sem profundidade, sem contorno', () => {
    const cima = new THREE.Scene();
    const v = new PathView(cima);
    v.update(traco, 0, local);
    expect(v.dots.parent).toBe(cima);
    expect(v.marker.parent).toBe(cima);
    expect(mat(v.dots).depthTest).toBe(false);
    expect(mat(v.dots).blending).toBe(THREE.NormalBlending);
    for (const filho of v.marker.children) {
      expect(mat(filho).depthTest).toBe(false);
      expect(mat(filho).blending).toBe(THREE.NormalBlending);
    }
    // T1b: só os pontos, o anel e o diamante (saíram o contorno e as cascas escuras).
    expect(cima.children).toHaveLength(2);
    expect(v.marker.children).toHaveLength(2);
    expect(cima.getObjectByName('caminho-contorno')).toBeUndefined();
  });

  it('a mira é só a marca, à altura do chão dali, e apaga o pontilhado que havia', () => {
    const v = new PathView(new THREE.Scene());
    v.update(traco, 0, local);
    expect(v.dots.count).toBeGreaterThan(0);
    v.marcar({ x: 30, y: 40 }, local, () => 2);
    expect([v.dots.count, v.dots.visible, v.marker.visible]).toEqual([0, false, true]);
    expect(v.marker.position.toArray()).toEqual([30, 2.1, 40]);
    v.update([], 0, local);
    expect(v.marker.visible).toBe(false);
  });
});
