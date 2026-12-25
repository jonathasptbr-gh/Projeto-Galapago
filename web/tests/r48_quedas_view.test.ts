import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { quedasDoChunk, type QuedaPronta } from '../src/sim/mapa/traco_queda';
import { QuedasView } from '../src/quedas_view';
import { quedasDaMontanha } from './apoio/quedas';

/** Os chunks (só o que o desenho lê) das quedas mais altas da montanha. */
function cena(semente: number): { chunks: THREE.Group; quedas: QuedaPronta[] } {
  const chunks = new THREE.Group(), quedas: QuedaPronta[] = [], feitos = new Set<string>();
  for (const q of quedasDaMontanha(semente, 200).slice(0, 2)) {
    const x = Math.floor(q.linha[0][0] / 16) * 16, z = Math.floor(q.linha[0][1] / 16) * 16;
    if (feitos.has(`${x},${z}`)) continue;
    feitos.add(`${x},${z}`);
    const c = new THREE.Group(), l = quedasDoChunk(x, z, 16, semente);
    c.userData.quedas = l;
    quedas.push(...l);
    chunks.add(c);
  }
  return { chunks, quedas };
}

function camera(alvo: readonly number[], de: number): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-9, 9, 14, -14, 1, 200);
  c.position.set(alvo[0] + de, alvo[1] + 20, alvo[2]);
  c.lookAt(alvo[0], alvo[1], alvo[2]);
  return c;
}

describe('R48: as quedas desenhadas', () => {
  it('duas malhas para todas; sem queda à vista, nenhuma chamada e nada enviado', () => {
    const { chunks, quedas } = cena(2), scene = new THREE.Scene(), v = new QuedasView(scene), luz = new THREE.Color(1, 1, 1);
    expect(quedas.length).toBeGreaterThan(0);
    expect(scene.children).toHaveLength(2);
    const envios = (): number => (v.agua.geometry.getAttribute('position') as THREE.BufferAttribute).version;
    v.atualizar(null, camera([0, 0, 0], 20), 0, luz);
    const longe = camera([quedas[0].centro[0] + 900, 0, 900], 20);
    v.atualizar(chunks, longe, 0, luz);
    expect([v.agua.visible, v.graos.visible, envios()]).toEqual([false, false, 0]);

    const perto = camera(quedas[0].centro, 20);
    v.atualizar(chunks, perto, 1, luz);
    expect([v.agua.visible, v.graos.visible]).toEqual([true, true]);
    expect(v.agua.geometry.drawRange.count).toBeGreaterThanOrEqual(quedas[0].indices.length);
    // Parada na mesma vista, nada se junta nem sobe de novo.
    const antes = envios();
    for (let t = 2; t < 6; t++) v.atualizar(chunks, perto, t, luz);
    expect(envios()).toBe(antes);

    v.atualizar(chunks, longe, 7, luz);
    expect([v.agua.visible, v.graos.visible]).toEqual([false, false]);
  });
});
