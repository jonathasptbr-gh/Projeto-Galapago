/**
 * MA3: a cobertura do chão da montanha — verde domina embaixo, pedra em cima,
 * sem fronteira reta, e nada muda com a opção desligada.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { coberturaDaMontanha, coberturaDoChao, porteDaGrama, subidaDaVegetacao, tomDoAlto } from '../src/sim/mapa/cobertura_montanha';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, SOMA_NA_MONTANHA } from '../src/sim/mapa/relevo_chunk';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';

const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];
/** Alturas (u) que separam a metade de baixo, o meio e o alto. */
const BAIXO = 45, ALTO = 75;

afterEach(() => { MONTANHA.ligada = false; });

describe('MA3: a cobertura do chão da montanha', () => {
  it.each(SEMENTES)('semente %i: embaixo há mais verde que rocha e pedra; no alto é o contrário', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaProcedural(x, z, s);
    const verde = [0, 0, 0], pedra = [0, 0, 0], n = [0, 0, 0];
    for (let z = m.z - 300; z < m.z + 300; z += 7) for (let x = m.x - 300; x < m.x + 300; x += 7) {
      const h = chao(x, z);
      if (Math.hypot(x - m.x, z - m.z) > 300 || h < 6 || aguaFixaEm(x, z, s)) continue;
      const c = coberturaDaMontanha(x, z, s, chao), f = h < BAIXO ? 0 : h < ALTO ? 1 : 2;
      expect(c.grama + c.terra + c.pedra + c.rocha).toBeCloseTo(1, 9);
      verde[f] += c.grama; pedra[f] += c.pedra + c.rocha; n[f]++;
    }
    const parte = verde.map((v, i) => v / n[i]);
    expect(verde[0]).toBeGreaterThan(pedra[0] * 1.3);
    expect(pedra[2]).toBeGreaterThan(verde[2] * 1.3);
    // Rareia de verdade, e o alto ainda tem o seu prado.
    expect(parte[0]).toBeGreaterThan(parte[1] + 0.05);
    expect(parte[1]).toBeGreaterThan(parte[2] + 0.05);
    expect(parte[2]).toBeGreaterThan(0.05);
  });

  it.each([42, 7, 1])('semente %i: no mesmo chão, um palmo ao lado muda pouco: não há fronteira', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    for (const [h, g] of [[12, 5], [30, 20], [50, 33], [80, 12], [100, 38]]) {
      for (let i = 0; i < 2500; i++) {
        const x = m.x - 120 + i * 0.1, z = m.z + 40 + h;
        const a = coberturaDoChao(x, z, s, h, g), b = coberturaDoChao(x + 0.1, z, s, h, g);
        for (const k of ['grama', 'terra', 'pedra', 'rocha'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.16);
      }
    }
  });

  it('a parede é rocha em qualquer altura, e o pé manso é grama', () => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(42);
    for (let i = 0; i < 300; i++) {
      const x = m.x + i * 0.7, z = m.z - i * 0.4;
      expect(coberturaDoChao(x, z, 42, 20 + (i % 90), 60).rocha).toBeGreaterThan(0.99);
      expect(coberturaDoChao(x, z, 42, 6, 8).grama).toBeGreaterThan(0.6);
    }
  });

  it.each([42, 7, 1])('semente %i: a grama do chunk segue a cobertura e encurta no alto', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaProcedural(x, z, s);
    let tufos = 0, naPedra = 0;
    for (let a = 0; a < 6; a++) {
      const cx = Math.floor((m.x + Math.cos(a) * (40 + a * 40)) / 16), cz = Math.floor((m.z + Math.sin(a) * (40 + a * 40)) / 16);
      for (const g of gramaDosChunks([[cx, cz]], s)) {
        for (let i = 0; i < g.lote.tufos; i += 7) {
          const x = g.lote.matrizesTufos[i * 16 + 12], z = g.lote.matrizesTufos[i * 16 + 14];
          tufos++;
          if (coberturaDaMontanha(x, z, s, chao).grama < 0.02) naPedra++;
        }
      }
    }
    expect(tufos).toBeGreaterThan(100);
    expect(naPedra / tufos).toBeLessThan(0.04);
    expect(porteDaGrama(m.x, m.z, s)).toBeLessThan(0.5);
    expect(tomDoAlto(m.x, m.z, s)).toBeGreaterThan(0.9);
    expect(subidaDaVegetacao(120)).toBe(1);
  });

  it('desligada, o ponto não é montanha e o chão soma 255; ligada, soma menos só dentro dela', () => {
    const m = primeiraMontanha(42), cx = Math.floor(m.x / 16) + 3, cz = Math.floor(m.z / 16);
    const somas = (c: { pesos: Uint8Array }): number[] => {
      const out: number[] = [];
      for (let i = 0; i < c.pesos.length; i += 4) out.push(c.pesos[i] + c.pesos[i + 1] + c.pesos[i + 2] + c.pesos[i + 3]);
      return out;
    };
    expect(coberturaDaMontanha(m.x, m.z, 42, () => 100)).toEqual({ peso: 0, grama: 1, terra: 0, pedra: 0, rocha: 0 });
    expect(porteDaGrama(m.x, m.z, 42)).toBe(1);
    expect(new Set(somas(gerarChunkRelevo(cx, cz, 42)))).toEqual(new Set([255]));
    MONTANHA.ligada = true;
    for (const v of somas(gerarChunkRelevo(cx, cz, 42))) expect(Math.abs(v - SOMA_NA_MONTANHA)).toBeLessThanOrEqual(2);
    expect(new Set(somas(gerarChunkRelevo(0, 0, 42)))).toEqual(new Set([255]));
  });
});
