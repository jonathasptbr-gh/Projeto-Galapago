import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarSistemaPedras } from '../src/chao_pedras_view';

const LOTE = {
  matrizesCartoes: new Float32Array(16), tonsCartoes: new Float32Array(3), cortesCartoes: Uint32Array.of(0, 1, 1),
  matrizesPedras: new Float32Array(16), tonsPedras: new Float32Array(3), alturas: new Float32Array(4),
};

describe('MA3b: o desenho do chão de pedras', () => {
  it('o lote descartado no meio do esmaecer sai também de onde os fantasmas o puseram', () => {
    const solto = criarSistemaPedras({}).malhas(LOTE, [16, 0]);
    new THREE.Group().add(solto.grupo);
    solto.soltar();
    expect(solto.grupo.parent).toBeNull();

  });

  it('só a pedra de malha projeta sombra; todas recebem', () => {
    const { grupo } = criarSistemaPedras({}).malhas(LOTE, [0, 0]);
    expect(grupo.children.map((o) => [o.name, o.castShadow, o.receiveShadow])).toEqual([['pedrisco:0', false, true], ['pedra-chao', true, true]]);
  });
});
