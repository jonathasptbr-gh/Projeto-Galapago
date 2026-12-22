import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Particulas } from '../src/particulas_view';
import { copasParaParticulas, gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaVisivel } from '../src/sim/mapa/estatico_janela';
import { distribuirFolhas, type CopaDaFolha } from '../src/sim/folhas_queda';
import particulasJson from '../../dados/particulas.json';

/**
 * As folhas do outono caem das árvores da janela, do alto da copa ao chão da
 * árvore, e a troca de janela não faz saltar a folha cuja árvore ficou.
 */

const MAX = particulasJson.folhas.max;

function copasDa(semente: number, dx: number): CopaDaFolha[] {
  const [ox, oz] = origemDoSelo(semente);
  const mapa = gerarJanela(ox + dx, oz, semente);
  return copasParaParticulas(gerarVegetacaoDaJanela(mapa), (x, z) => alturaVisivel(mapa, x, z));
}

function contar(donas: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of donas) m.set(d, (m.get(d) ?? 0) + 1);
  return m;
}

beforeAll(() => {
  // Só a textura da folha usa canvas; sem contexto 2D ela fica em branco.
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
});
afterAll(() => vi.unstubAllGlobals());

describe('folhas de outono nas árvores da janela', () => {
  it.each([42, 7, 1234])('semente %i: cada folha sai de uma copa da janela e some no chão dela', (semente) => {
    const p = new Particulas(new THREE.Scene(), particulasJson as never);
    const geo = (p.grupo.getObjectByName('particulas_folhas') as THREE.Points).geometry;
    let antes: number[][] = [];
    let donasAntes: string[] = [];
    for (const dx of [0, 16]) {
      const copas = copasDa(semente, dx);
      expect(copas.length).toBeGreaterThan(10);
      p.definirCopas(copas);
      const pe = geo.getAttribute('position');
      const alto = geo.getAttribute('aAlto');
      const folhas = Array.from({ length: MAX }, (_, i) => [pe.getX(i), pe.getY(i), pe.getZ(i), alto.getX(i)]);
      const donas = folhas.map(([x, y, z, h]) => {
        const dona = copas.filter((c) =>
          Math.hypot(c.x - x, c.z - z) <= c.raio + 0.02 && Math.abs(c.chao - y) < 0.01 && Math.abs(c.topo - c.chao - h) < 0.01);
        expect(dona).toHaveLength(1);
        expect(h).toBeGreaterThan(0);
        return `${dona[0].x},${dona[0].z}`;
      });
      // Todas as árvores soltam folha, por igual.
      const agora = contar(donas);
      expect(agora.size).toBe(copas.length);
      expect(Math.max(...agora.values()) - Math.min(...agora.values())).toBeLessThanOrEqual(1);
      if (antes.length) {
        // A janela andou: ficam no lugar todas as folhas que cabem na conta da árvore delas.
        const velhas = contar(donasAntes);
        let podemFicar = 0;
        for (const [k, n] of agora) podemFicar += Math.min(n, velhas.get(k) ?? 0);
        const paradas = folhas.filter((f, i) => f.every((v, k) => v === antes[i][k])).length;
        expect(podemFicar).toBeLessThan(MAX);
        expect(podemFicar).toBeGreaterThan(MAX / 2);
        expect(paradas).toBe(podemFicar);
      }
      antes = folhas;
      donasAntes = donas;
    }
  });

  it('com mais árvores do que folhas, as que soltam folha se espalham e são as mesmas em qualquer janela', () => {
    const mata = (x0: number): CopaDaFolha[] =>
      Array.from({ length: 1600 }, (_, i) => ({ x: x0 + (i % 40) * 2, z: Math.floor(i / 40) * 2, raio: 1, topo: 3, chao: 0 }));
    const a = distribuirFolhas(400, mata(0));
    const b = distribuirFolhas(400, mata(16), a);
    // Um quarto das árvores em cada lado da janela, também nas primeiras folhas.
    for (const [lista, meio] of [[a, 40], [a.slice(0, 160), 40], [b, 56]] as const) {
      const lado = lista.filter((c) => c.x < meio).length / lista.length;
      expect(lado).toBeGreaterThan(0.4);
      expect(lado).toBeLessThan(0.6);
    }
    expect(b.filter((c, i) => c.x === a[i].x && c.z === a[i].z).length).toBeGreaterThan(250);
  });

  it('sem árvore na janela não há folha', () => {
    expect(distribuirFolhas(MAX, [])).toEqual([]);
  });
});
