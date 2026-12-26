import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LADO_BALDE_GRAMA } from '../src/sim/grama_lote';
import { alturaEm, lerFlor, lerGrama, semearFlores } from '../src/sim/vegetacao';
import { instanciarGrama, prepararCamposGrama, semearCartoes, semearTufos } from './apoio/de_uma_vez';
import superficieJson from '../../dados/superficie.json';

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
    const lote = instanciarGrama(c, superficieJson);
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

  it('o mesmo conjunto de instâncias do semeio, só reordenado', () => {
    const c = campos();
    const lote = instanciarGrama(c, superficieJson);
    // O semeio direto, sem baldes, com cada matriz composta pelo three.
    const g = { ...lerGrama(superficieJson), origem: c.origem, limite: 1e9, limite_cartoes: 1e9 };
    const f = { ...lerFlor(superficieJson), origem: c.origem, limite: 1e9 };
    const extras = { densidade: c.densidade, interior: c.interior, agua: c.agua, bloqueio: c.bloqueio };
    const linha = (p: { x: number; z: number; giro: number }, sx: number, sy: number, sz: number): number[] =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(p.x, alturaEm(c.alturaCampo, p.x, p.z) - 0.02, p.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.giro),
        new THREE.Vector3(sx, sy, sz)
      ).toArray().map(Math.fround);
    const cartoes = semearCartoes(c.mascara, c.largura, c.altura, g, extras).map((p, i) => {
      const w = Math.max(0.05, g.cartao_largura * g.escala_cartao * p.escala * p.orla);
      const h = Math.max(0.02, g.cartao_altura * g.escala_cartao * p.altura * p.orla);
      return linha(p, i % 2 === 0 ? w : -w, h, w);
    });
    const tufos = semearTufos(c.mascara, c.largura, c.altura, g, extras).map((p) => {
      const u = Math.min(1, Math.max(0, (p.escala - 0.8) / 0.45));
      const h = Math.max(0.02, (g.altura[0] + (g.altura[1] - g.altura[0]) * u) * p.orla);
      return linha(p, p.escala * p.orla, h, p.escala * p.orla);
    });
    const flores = semearFlores(c.mascara, c.largura, c.altura, f).map((p) => {
      const s = Math.max(0.02, f.tamanho * p.escala);
      return linha(p, s, s, s);
    });
    const porLugar = (a: number[], b: number[]): number => a[12] - b[12] || a[14] - b[14];
    for (const [nome, matrizes, n, semeadas] of [
      ['cartões', lote.matrizesCartoes, lote.cartoes, cartoes],
      ['tufos', lote.matrizesTufos, lote.tufos, tufos],
      ['flores', lote.matrizesFlores, lote.flores, flores],
    ] as const) {
      expect(n, nome).toBeGreaterThan(0);
      expect(n, nome).toBe(semeadas.length);
      const doLote = Array.from({ length: n }, (_, i) => Array.from(matrizes.subarray(i * 16, i * 16 + 16)));
      // A ordem é outra (há mais de um balde)…
      expect(doLote.some((m, i) => porLugar(m, semeadas[i]) !== 0), nome).toBe(true);
      // …e, posta a mesma ordem nos dois lados, é a mesma lista: nada some, repete ou troca de matriz.
      doLote.sort(porLugar);
      semeadas.sort(porLugar);
      let maior = 0;
      for (let i = 0; i < n; i++) for (let k = 0; k < 16; k++) maior = Math.max(maior, Math.abs(doLote[i][k] - semeadas[i][k]));
      expect(maior, nome).toBeLessThan(1e-5);
    }
  });
});
