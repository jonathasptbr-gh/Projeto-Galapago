import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { construirMata } from '../src/world_gen';
import { ESPECIES } from '../src/sim/natureza';

function vento(): { time: { value: number }; dir: { value: THREE.Vector2 }; force: { value: number } } {
  return {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };
}

describe('gerador da cena (world_gen)', () => {
  it('gera a mata inteira, com mais copas que árvores e o tronco no chão', () => {
    const lista = [...ESPECIES, undefined].map((especie, i) => ({ x: i * 4, z: -i * 3, yaw: i, escala: 0.8 + i * 0.08, especie }));
    const mata = construirMata(vento(), { arvores: lista, alturaChao: () => 0.4 });

    expect(mata.arvores).toBe(lista.length);
    expect(mata.copas).toBeGreaterThan(mata.arvores);
    expect(mata.triangulos).toBeGreaterThan(0);
    expect(mata.grupo.children.length).toBe(2);

    const instanciadas = mata.grupo.children.filter(
      (o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh === true,
    );
    expect(instanciadas.length).toBe(2);
    expect(instanciadas[0].count).toBe(lista.length);
    expect(instanciadas.every((o) => o.castShadow)).toBe(true);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    instanciadas[0].getMatrixAt(0, m);
    p.setFromMatrixPosition(m);
    expect(p.y).toBeCloseTo(0.4);
  });
});
