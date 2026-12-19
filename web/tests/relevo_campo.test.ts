import { describe, expect, it } from 'vitest';
import fonte from '../../dados/relevo.json';
import copia from '../src/data/relevo.json';
import { criarCampoNiveis, indiceNivel } from '../src/sim/niveis';
import { gerarChunk, hashChunk } from '../src/sim/mapa/chunk';
import { hash2 } from '../src/sim/mapa/ruido';
import { alturaDoPerfil, alturaProcedural, baseJogo, elevacaoRelevo, pesosEmBytes, NIVEL_MAR_RELEVO } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, type ChunkRelevo } from '../src/sim/mapa/relevo_chunk';

describe('relevo contínuo (perfil do jogo)', () => {
  it('cópia dos dados é idêntica; o perfil é contínuo e monótono', () => {
    expect(copia).toEqual(fonte);
    expect(alturaDoPerfil(0)).toBe(NIVEL_MAR_RELEVO);
    let anterior = -Infinity;
    for (let i = -1000; i <= 1000; i++) {
      const h = i / 1000, y = alturaDoPerfil(h);
      expect(y).toBeGreaterThanOrEqual(anterior);
      anterior = y;
    }
    for (const [h, y] of fonte.perfis.jogo.pontos) {
      expect(alturaDoPerfil(h)).toBeCloseTo(y, 10);
      expect(Math.abs(alturaDoPerfil(h + 1e-7) - alturaDoPerfil(h - 1e-7))).toBeLessThan(0.00001);
    }
    expect(alturaDoPerfil(1e-8) - alturaDoPerfil(-1e-8)).toBeLessThan(1e-6);
  });

  it('antiga borda ±1024 continua terra, sem costura artificial nem mar', () => {
    for (const seed of [1, 17, 20261130]) for (const sinal of [-1, 1]) {
      expect(baseJogo(sinal * 1024, 0, seed)).toBeGreaterThan(0.28);
      expect(Number.isFinite(alturaProcedural(sinal * 50_000, 300, seed))).toBe(true);
      expect(Math.abs(alturaProcedural(sinal * 1023, 0, seed) - alturaProcedural(sinal * 1022.99999, 0, seed))).toBeLessThan(0.0001);
      for (let x = 990; x < 1050; x += 0.5) {
        expect(Math.abs(elevacaoRelevo(sinal * x, 45, seed) - elevacaoRelevo(sinal * (x + 0.00001), 45, seed))).toBeLessThan(0.0001);
      }
    }
  });

  it('10.000 pares de borda: alturas, pesos e normais idênticos, inclusive negativos e sementes distintas', () => {
    let comparacoes = 0;
    for (const semente of [17, 20261130]) {
      const cache = new Map<string, ChunkRelevo>();
      const chunk = (cx: number, cz: number): ChunkRelevo => {
        const k = `${cx},${cz}`;
        if (!cache.has(k)) cache.set(k, gerarChunkRelevo(cx, cz, semente));
        return cache.get(k)!;
      };
      for (let i = 0; i < 5000; i++) {
        const cx = Math.floor(hash2(i, 0, semente) * 4) - 2;
        const cz = Math.floor(hash2(i, 1, semente) * 4) - 2;
        const t = Math.floor(hash2(i, 2, semente) * 33), leste = i % 2 === 0;
        const a = chunk(cx, cz), b = chunk(cx + Number(leste), cz + Number(!leste));
        const ax = leste ? 32 : t, az = leste ? t : 32;
        const bx = leste ? 0 : t, bz = leste ? t : 0;
        expect(a.campo.base[indiceNivel(a.campo, ax, az)]).toBe(b.campo.base[indiceNivel(b.campo, bx, bz)]);
        const ai = az * 33 + ax, bi = bz * 33 + bx;
        expect(a.pesos.slice(ai * 4, ai * 4 + 4)).toEqual(b.pesos.slice(bi * 4, bi * 4 + 4));
        expect(a.normais.slice(ai * 3, ai * 3 + 3)).toEqual(b.normais.slice(bi * 3, bi * 3 + 3));
        comparacoes++;
      }
    }
    expect(comparacoes).toBe(10000);
  });

  it('isolado e recorte maior têm os mesmos vértices/halo; regeneração independe de ordem', () => {
    const a = gerarChunkRelevo(-1, 1, 123);
    gerarChunkRelevo(50, 45, 321);
    expect(gerarChunkRelevo(-1, 1, 123)).toEqual(a);
    expect(gerarChunkRelevo(-1, 1, 124).campo.base).not.toEqual(a.campo.base);
    const regiao = criarCampoNiveis([-32, 0], 48, 48, 2, (x, z) => alturaProcedural(x, z, 123));
    for (let z = -1; z <= 33; z++) for (let x = -1; x <= 33; x++) {
      expect(a.campo.base[indiceNivel(a.campo, x, z)]).toBe(regiao.base[indiceNivel(regiao, x + 32, z + 32)]);
    }
  });

  it('RGBA8 soma 255 e a estrutura transferida conserva os dados', () => {
    expect(pesosEmBytes([1, 1, 1, 1])).toEqual([64, 64, 64, 63]);
    expect(() => pesosEmBytes([0, 0, 0, 0])).toThrow();
    expect(() => pesosEmBytes(Array(4).fill(Number.MAX_VALUE))).toThrow();
    const c = gerarChunkRelevo(0, 0);
    for (let i = 0; i < c.pesos.length; i += 4) expect(c.pesos.slice(i, i + 4).reduce((a, b) => a + b)).toBe(255);
    const antes = c.campo.base.slice();
    const copiado = structuredClone(c, { transfer: [c.campo.base.buffer, c.pesos.buffer, c.normais.buffer] as ArrayBuffer[] });
    expect(c.campo.base.byteLength).toBe(0);
    expect(copiado.campo.base).toEqual(antes);
  });

  it('o relevo não altera o gerador da regra', () => {
    const antes = hashChunk(gerarChunk(-2, 3));
    gerarChunkRelevo(-2, 3, 20261130);
    expect(hashChunk(gerarChunk(-2, 3))).toBe(antes);
  });
});
