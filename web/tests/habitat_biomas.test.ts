/**
 * G2 do habitat (2026-12-04): seis biomas pelo gradiente de umidade — serra,
 * campo, floresta (com a borda da mata como transição), margem e pântano.
 */
import { describe, expect, it } from 'vitest';
import {
  BIOMAS_TERRA,
  SEM_AGUA,
  SEMENTE_MUNDO,
  bordaDaMata,
  indiceBioma,
  materiaisDoBioma,
  pesosBioma,
  rotuloDoIndice,
} from '../src/sim/mapa/campo';
import type { Bioma } from '../src/sim/mapa/campo';
import { gerarChunk, valorConteudo } from '../src/sim/mapa/chunk';
import { biomaDaCelula, pesosHabitat } from '../src/sim/mapa/habitat';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { aguaFixaEm, baseJogo, hidroDoRelevo } from '../src/sim/mapa/relevo';

describe('pesos e materiais', () => {
  it('cinco pesos somando 1; os quatro materiais do chão também', () => {
    for (let i = 0; i < 400; i++) {
      const x = (i * 37) % 700 - 350, z = (i * 53) % 700 - 350;
      const p = pesosHabitat(x, z);
      expect(p).toHaveLength(BIOMAS_TERRA.length);
      expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
      for (const v of p) expect(v).toBeGreaterThanOrEqual(0);
      const m = materiaisDoBioma(p);
      expect(m.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    }
  });

  it('índice do bioma ida e volta, com a água fixa no 4 e o pântano no 5', () => {
    for (const b of [...BIOMAS_TERRA, 'oceano'] as Bioma[]) expect(rotuloDoIndice(indiceBioma(b))).toBe(b);
    expect(indiceBioma('oceano')).toBe(4);
    expect(indiceBioma('pantano')).toBe(5);
  });

  it('sem água medida não há margem nem pântano', () => {
    for (let i = 0; i < 300; i++) {
      const x = i * 13 - 2000, z = i * 7 - 900;
      const p = pesosBioma(x, z, undefined, undefined, undefined, undefined, undefined, SEMENTE_MUNDO, SEM_AGUA);
      expect(p[0]).toBe(0);
      expect(p[4]).toBe(0);
    }
  });

  it('a borda da mata é só a faixa de transição da floresta', () => {
    expect(bordaDaMata([0, 0, 0.1, 0.9, 0])).toBe(0);
    expect(bordaDaMata([0, 0, 0.95, 0.05, 0])).toBe(0);
    expect(bordaDaMata([0, 0, 0.5, 0.5, 0])).toBe(1);
  });
});

describe('margem e pântano', () => {
  it('quase toda célula seca encostada na água fixa é margem', () => {
    const [sx, sz] = inicioDoMundo();
    let encostadas = 0, margem = 0;
    for (let z = sz - 60; z < sz + 60; z++) {
      for (let x = sx - 60; x < sx + 60; x++) {
        if (aguaFixaEm(x + 0.5, z + 0.5)) continue;
        const vizinhaAgua = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => aguaFixaEm(x + dx + 0.5, z + dz + 0.5));
        if (!vizinhaAgua) continue;
        encostadas++;
        const b = biomaDaCelula(x, z);
        if (b === 'margem' || b === 'pantano') margem++;
      }
    }
    console.log(`[margem] ${margem}/${encostadas} células secas junto à água são margem ou pântano`);
    expect(encostadas).toBeGreaterThan(30);
    expect(margem / encostadas).toBeGreaterThanOrEqual(0.75);
  });

  it('a margem nunca fica longe da água', () => {
    for (let z = -300; z < 300; z += 3) {
      for (let x = -300; x < 300; x += 3) {
        if (biomaDaCelula(x, z) !== 'margem') continue;
        expect(hidroDoRelevo(x + 0.5, z + 0.5).distAgua).toBeLessThan(6.5);
      }
    }
  });

  it('pântano em volta do terminal-pântano, e só no banhado', () => {
    let achou = 0;
    for (let gz = -4; gz < 4 && achou < 3; gz++) {
      for (let gx = -4; gx < 4 && achou < 3; gx++) {
        const b = descreverBacia(gx, gz, SEMENTE_MUNDO, baseJogo);
        if (!b.pantano) continue;
        let pantano = 0;
        for (let dz = -20; dz <= 20; dz++) {
          for (let dx = -20; dx <= 20; dx++) {
            const x = Math.floor(b.lagoX) + dx, z = Math.floor(b.lagoZ) + dz;
            if (aguaFixaEm(x + 0.5, z + 0.5)) continue;
            if (biomaDaCelula(x, z) !== 'pantano') continue;
            pantano++;
            expect(hidroDoRelevo(x + 0.5, z + 0.5).banhado).toBeGreaterThan(0.06);
          }
        }
        expect(pantano).toBeGreaterThan(40);
        achou++;
      }
    }
    expect(achou).toBeGreaterThan(0);
  });
});

describe('o chunk e o campo puro concordam', () => {
  it('rótulo do chunk = bioma da célula pelo campo, inclusive margem e pântano', () => {
    const vistos = new Set<Bioma>();
    for (const [cx, cz] of [[0, 0], [-3, 2], [5, -4], [-8, -8], [10, 7]]) {
      const c = gerarChunk(cx, cz);
      for (let iz = 0; iz < 16; iz++) {
        for (let ix = 0; ix < 16; ix++) {
          const x = cx * 16 + ix, z = cz * 16 + iz;
          const v = valorConteudo(c, x, z);
          if (v.bioma === 'oceano') continue;
          expect(v.bioma).toBe(biomaDaCelula(x, z));
          vistos.add(v.bioma);
        }
      }
    }
    expect(vistos.size).toBeGreaterThanOrEqual(3);
  });
});
