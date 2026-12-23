import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarSistemaPedras, mostrarChaoPedras } from '../src/chao_pedras_view';

const LOTE = {
  matrizesCartoes: new Float32Array(16), tonsCartoes: new Float32Array(3), cortesCartoes: Uint32Array.of(0, 1, 1),
  matrizesPedras: new Float32Array(16), tonsPedras: new Float32Array(3), alturas: new Float32Array(4),
};

describe('MA3b: o botão CHÃO DE PEDRAS', () => {
  afterEach(() => mostrarChaoPedras(true));

  it('esconde e mostra na hora o que está na cena, e o lote seguinte nasce como o botão está', () => {
    const sistema = criarSistemaPedras({}), antes = sistema.malhas(LOTE, [0, 0]), solto = sistema.malhas(LOTE, [16, 0]);
    expect(antes.grupo.visible).toBe(true);
    // Descartado no meio do esmaecer, sai também de onde os fantasmas o puseram.
    new THREE.Group().add(solto.grupo);
    solto.soltar();
    expect(solto.grupo.parent).toBeNull();
    mostrarChaoPedras(false);
    expect(antes.grupo.visible).toBe(false);
    // O chunk solto já saiu da lista: ninguém mexe nele.
    expect(solto.grupo.visible).toBe(true);
    const depois = sistema.malhas(LOTE, [32, 0]);
    expect(depois.grupo.visible).toBe(false);
    expect(sistema.aquecer().grupo.visible).toBe(true);
    mostrarChaoPedras(true);
    expect([antes, depois].map((m) => m.grupo.visible)).toEqual([true, true]);
  });

  it('só a pedra de malha projeta sombra; todas recebem', () => {
    const { grupo } = criarSistemaPedras({}).malhas(LOTE, [0, 0]);
    expect(grupo.children.map((o) => [o.name, o.castShadow, o.receiveShadow])).toEqual([['pedrisco:0', false, true], ['pedra-chao', true, true]]);
  });
});
