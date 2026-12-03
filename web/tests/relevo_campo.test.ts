import { describe, expect, it } from 'vitest';
import fonte from '../../dados/relevo.json';
import copia from '../src/data/relevo.json';
import { criarCampoNiveis, indiceNivel } from '../src/sim/niveis';
import { gerarChunk, hashChunk } from '../src/sim/mapa/chunk';
import { hash2 } from '../src/sim/mapa/ruido';
import { alturaDoPerfil, alturaProcedural, elevacaoRelevo, pesosEmBytes, NIVEL_MAR_RELEVO } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, buffersRelevo, medirRelevo, type ChunkRelevo } from '../src/sim/mapa/relevo_chunk';

describe('relevo experimental T1', () => {
  it('cópia dos dados é idêntica; perfis são contínuos e monótonos', () => {
    expect(copia).toEqual(fonte);
    for (const perfil of ['jogo', 'referencia', 'morros'] as const) {
      expect(alturaDoPerfil(0, perfil)).toBe(NIVEL_MAR_RELEVO);
      let anterior = -Infinity;
      for (let i = -1000; i <= 1000; i++) {
        const h = i / 1000, y = alturaDoPerfil(h, perfil);
        expect(y).toBeGreaterThanOrEqual(anterior);
        anterior = y;
      }
      for (const [h, y] of fonte.perfis[perfil].pontos) {
        expect(alturaDoPerfil(h, perfil)).toBeCloseTo(y, 10);
        expect(Math.abs(alturaDoPerfil(h + 1e-7, perfil) - alturaDoPerfil(h - 1e-7, perfil))).toBeLessThan(0.00001);
      }
    }
  });

  it('antiga borda ±1024 continua terra, sem costura artificial nem mar', () => {
    for (const seed of [1, 17, 20261130]) for (const sinal of [-1, 1]) {
      const h = alturaProcedural(sinal * 1024, 0, seed, 'morros');
      expect(h).toBeGreaterThan(0.28);
      expect(Number.isFinite(alturaProcedural(sinal * 50_000, 300, seed, 'morros'))).toBe(true);
      expect(Math.abs(alturaProcedural(sinal * 1023, 0, seed) - alturaProcedural(sinal * 1022.999, 0, seed))).toBeLessThan(0.0001);
      for (let x = 990; x < 1050; x += 0.5) {
        expect(Math.abs(elevacaoRelevo(sinal * x, 45, seed) - elevacaoRelevo(sinal * (x + 0.00001), 45, seed))).toBeLessThan(0.0001);
      }
    }
    expect(alturaDoPerfil(1e-8, 'referencia') - alturaDoPerfil(-1e-8, 'referencia')).toBeLessThan(1e-6);
  });

  it('10.000 pares de borda: alturas, pesos e normais idênticos, inclusive negativos e sementes distintas', () => {
    let comparacoes = 0;
    for (const semente of [17, 20261130]) {
      const cache = new Map<string, ChunkRelevo>();
      const chunk = (cx: number, cz: number): ChunkRelevo => {
        const k = `${cx},${cz}`;
        if (!cache.has(k)) cache.set(k, gerarChunkRelevo(cx, cz, semente, 'morros'));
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
    gerarChunkRelevo(50, 45, 321, 'morros');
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
    const copiado = structuredClone(c, { transfer: buffersRelevo([c]) });
    expect(c.campo.base.byteLength).toBe(0);
    expect(copiado.campo.base).toEqual(antes);
  });

  it('gerador legado não é alterado pela T1', () => {
    const antes = hashChunk(gerarChunk(-2, 3));
    gerarChunkRelevo(-2, 3, 20261130, 'morros');
    expect(hashChunk(gerarChunk(-2, 3))).toBe(antes);
  });

  it('histogramas têm área correta; terreno do mar fica fora da inclinação de terra', () => {
    const chunks = [gerarChunkRelevo(0, 0), gerarChunkRelevo(64, 64)];
    const m = medirRelevo(chunks);
    expect(m.amostras).toBe(4096);
    expect(m.alturas.reduce((a, b) => a + b)).toBe(m.amostras);
    expect(m.inclinacoes.reduce((a, b) => a + b)).toBe(m.terra);
    expect(m.terra + m.alturas[0]).toBe(m.amostras);
    expect(m.max).toBeGreaterThan(m.min);
    expect(() => medirRelevo([])).toThrow();
  });
});
