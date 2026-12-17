import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PathView } from '../src/path_view';

/** B33: o pontilhado do caminho por cima de tudo; T1b: sem contorno (escolha do teste guiado do T1). */
describe('caminho por cima (B33)', () => {
  const traco = [{ x: 0, y: 0 }, { x: 60, y: 0 }];
  const local = (q: { x: number; y: number }) => ({ x: q.x, z: q.y });
  const mat = (o: THREE.Object3D) => (o as THREE.Mesh).material as THREE.MeshBasicMaterial;

  it('mora na cena de cima, sem profundidade, sem contorno', () => {
    const cena = new THREE.Scene();
    const cima = new THREE.Scene();
    const v = new PathView(cena, cima);
    v.update(traco, 0, local);
    expect(v.dots.parent).toBe(cima);
    expect(v.marker.parent).toBe(cima);
    expect(mat(v.dots).depthTest).toBe(false);
    expect(mat(v.dots).blending).toBe(THREE.NormalBlending);
    // T1b: só os pontos, o anel e o diamante (saíram o contorno e as cascas escuras).
    expect(cima.children).toHaveLength(2);
    expect(v.marker.children).toHaveLength(2);
    expect(cima.getObjectByName('caminho-contorno')).toBeUndefined();
  });

  it('sem a cena de cima (R19: o por cima é fixo): na cena do jogo, aditivo, com profundidade', () => {
    const cena = new THREE.Scene();
    const v = new PathView(cena);
    v.update(traco, 0, local);
    expect(v.dots.parent).toBe(cena);
    expect(v.marker.parent).toBe(cena);
    expect(mat(v.dots).depthTest).toBe(true);
    expect(mat(v.dots).blending).toBe(THREE.AdditiveBlending);
  });
});
