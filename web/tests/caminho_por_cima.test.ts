import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PathView } from '../src/path_view';
import { OTIM } from '../src/otim';

/** B33: o pontilhado do caminho por cima de tudo, com contorno escuro. */
describe('caminho por cima (B33)', () => {
  const antes = { porCima: OTIM.caminhoPorCima, contorno: OTIM.caminhoContorno };
  afterEach(() => {
    OTIM.caminhoPorCima = antes.porCima;
    OTIM.caminhoContorno = antes.contorno;
  });
  const traco = [{ x: 0, y: 0 }, { x: 60, y: 0 }];
  const local = (q: { x: number; y: number }) => ({ x: q.x, z: q.y });
  const mat = (o: THREE.Object3D) => (o as THREE.Mesh).material as THREE.MeshBasicMaterial;

  it('por padrão mora na cena de cima, sem profundidade e SEM contorno (2026-12-17)', () => {
    expect(OTIM.caminhoContorno).toBe(false);
    const cena = new THREE.Scene();
    const cima = new THREE.Scene();
    const v = new PathView(cena, cima);
    v.update(traco, 0, local);
    expect(v.contorno.visible).toBe(false);
    // o botão religa: o contorno volta com as mesmas matrizes dos pontos
    OTIM.caminhoContorno = true;
    v.update(traco, 0, local);
    expect(v.dots.parent).toBe(cima);
    expect(v.contorno.parent).toBe(cima);
    expect(v.marker.parent).toBe(cima);
    expect(mat(v.dots).depthTest).toBe(false);
    expect(mat(v.contorno).depthTest).toBe(false);
    expect(mat(v.dots).blending).toBe(THREE.NormalBlending);
    expect(v.contorno.visible).toBe(true);
    expect(v.contorno.count).toBe(v.dots.count);
    expect(v.contorno.instanceMatrix).toBe(v.dots.instanceMatrix);
    // o contorno desenha antes do ponto
    expect(v.contorno.renderOrder).toBeLessThan(v.dots.renderOrder);
  });

  it('desligado volta ao de antes: na cena do jogo, aditivo, com profundidade, sem contorno', () => {
    const cena = new THREE.Scene();
    const cima = new THREE.Scene();
    const v = new PathView(cena, cima);
    OTIM.caminhoPorCima = false;
    OTIM.caminhoContorno = false;
    v.update(traco, 0, local);
    expect(v.dots.parent).toBe(cena);
    expect(v.marker.parent).toBe(cena);
    expect(mat(v.dots).depthTest).toBe(true);
    expect(mat(v.dots).blending).toBe(THREE.AdditiveBlending);
    expect(v.contorno.visible).toBe(false);
    // e religa em tempo real
    OTIM.caminhoPorCima = true;
    OTIM.caminhoContorno = true;
    v.update(traco, 0, local);
    expect(v.dots.parent).toBe(cima);
    expect(v.contorno.visible).toBe(true);
  });
});
