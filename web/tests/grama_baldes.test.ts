import { describe, expect, it } from 'vitest';
import { instanciarGrama, LADO_BALDE_GRAMA, prepararCamposGrama } from '../src/sim/grama_lote';
import superficieJson from '../src/data/superficie.json';

/** Um gramado 40×24 com uma faixa de pedra: 3×2 baldes de 16 células. */
function campos() {
  const linhas = Array.from({ length: 24 }, (_, z) =>
    Array.from({ length: 40 }, (_, x) => (x === 20 || z === 9 ? '#' : ',')).join('')
  );
  return prepararCamposGrama(linhas, { origem: [-32, 16] });
}

describe('grama — baldes de desenho (2026-12-03)', () => {
  it('ordena cada camada por balde, com cortes que somam a contagem', () => {
    const c = campos();
    const lote = instanciarGrama(c, superficieJson, { semTeto: true });
    const { baldes } = lote;
    expect(baldes.lado).toBe(LADO_BALDE_GRAMA);
    expect([baldes.colunas, baldes.linhas]).toEqual([3, 2]);
    const camadas: Array<[Float32Array, Uint32Array, number]> = [
      [lote.matrizesCartoes, baldes.cortesCartoes, lote.cartoes],
      [lote.matrizesTufos, baldes.cortesTufos, lote.tufos],
      [lote.matrizesFlores, baldes.cortesFlores, lote.flores],
    ];
    for (const [matrizes, cortes, n] of camadas) {
      expect(n).toBeGreaterThan(0);
      expect(cortes.length).toBe(baldes.colunas * baldes.linhas + 1);
      expect(cortes[0]).toBe(0);
      expect(cortes[cortes.length - 1]).toBe(n);
      for (let b = 0; b < cortes.length - 1; b++) {
        expect(cortes[b + 1]).toBeGreaterThanOrEqual(cortes[b]);
        const bx = b % baldes.colunas;
        const bz = Math.floor(b / baldes.colunas);
        for (let i = cortes[b]; i < cortes[b + 1]; i++) {
          const x = matrizes[i * 16 + 12] - c.origem[0];
          const y = matrizes[i * 16 + 13];
          const z = matrizes[i * 16 + 14] - c.origem[1];
          // Dentro do balde (com a franja de até 0,6 célula na beira do mapa).
          expect(x).toBeGreaterThanOrEqual(bx * LADO_BALDE_GRAMA - 0.6);
          expect(x).toBeLessThan((bx + 1) * LADO_BALDE_GRAMA + 0.6);
          expect(z).toBeGreaterThanOrEqual(bz * LADO_BALDE_GRAMA - 0.6);
          expect(z).toBeLessThan((bz + 1) * LADO_BALDE_GRAMA + 0.6);
          expect(y).toBeGreaterThanOrEqual(baldes.yMin[b]);
          expect(y).toBeLessThanOrEqual(baldes.yMax[b]);
        }
      }
    }
  });

  it('o mesmo conjunto de instâncias de antes, só reordenado', () => {
    const c = campos();
    const a = instanciarGrama(c, superficieJson, { semTeto: true });
    const b = instanciarGrama(c, superficieJson, { semTeto: true });
    expect(Array.from(a.matrizesTufos)).toEqual(Array.from(b.matrizesTufos));
    // Sem teto: mais instâncias (ou as mesmas) que com o teto padrão.
    const comTeto = instanciarGrama(c, superficieJson);
    expect(a.tufos).toBeGreaterThanOrEqual(comTeto.tufos);
    expect(a.cartoes).toBeGreaterThanOrEqual(comTeto.cartoes);
  });
});
