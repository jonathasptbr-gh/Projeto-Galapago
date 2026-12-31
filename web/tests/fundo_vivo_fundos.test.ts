import { describe, expect, it } from 'vitest';
import { MOLDES_DO_FUNDO, pixelsDoFundo, DESENHO_DO_FUNDO } from '../src/sim/fundo_malha';
import { FUNDOS, fundoDoLago, fundosEm } from '../src/sim/mapa/fundo_lago';
import { MOLE, bordaComBarreiras, fundoVivoDoChunk } from '../src/sim/mapa/fundo_vivo';
import { CANAIS_VIVA, margemETetoDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { aguaComBordaEm, baciasDoRelevo } from '../src/sim/mapa/relevo';
const L = 16;

describe('os outros fundos', () => {
  it.each([42, 7, 2024])('semente %i: os pesos somam no máximo 1, e no meio do lago fundo o fundo é o dele', (s) => {
    for (const b of baciasDoRelevo(-350, -350, 700, 700, s)) for (let k = 0; k < 24; k++) {
      const x = b.lagoX + Math.cos(k * 2.4) * k * 0.7, z = b.lagoZ + Math.sin(k * 2.4) * k * 0.7, { agua, borda } = aguaComBordaEm(x, z, s);
      if (!agua || borda <= 0) continue;
      const f = fundosEm(x, z, agua, s), soma = FUNDOS.reduce((n, q) => n + f[q], 0);
      expect(FUNDOS.every((q) => f[q] >= 0)).toBe(true);
      expect(soma).toBeLessThanOrEqual(1 + 1e-9);
      if (k === 0 && agua.tipo === 'lago' && f.areia === 0) expect(f[fundoDoLago(b, s)]).toBe(1);
    }
  });

  it('o lago do alto da montanha, que não é bacia, é de pedra, com pedras maiores que as do lago raso', () => {
    // Semente 7, o lago do alto de (405, 653), e o de pedra ao pé dele, raso.
    const { agua, borda } = aguaComBordaEm(405, 653, 7);
    expect([agua!.tipo, borda > 0]).toEqual(['lago', true]);
    expect(fundosEm(405, 653, agua!, 7)).toEqual({ lodo: 0, folhas: 0, plantas: 0, pedra: 1, areia: 0 });
    const maior = (x: number, z: number): number => Math.max(...[-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((k) => { const b = fundoVivoDoChunk(Math.floor(x / L) + i, Math.floor(z / L) + k, 7)?.barreiras ?? []; return Array.from({ length: b.length / 5 }, (_, q) => b[5 * q + 4]); })));
    expect(maior(405, 653)).toBeGreaterThan(maior(372, 612));
  });

  it('a pedra fica debaixo d’água, e quem nada dá a volta nela', () => {
    let pedras = 0;
    // Os lagos de pedra de (372, 612) e (-648, -130).
    for (const [s, cx, cz] of [[7, 23, 38], [2024, -41, -9]]) for (let k = 0; k < 9; k++) {
      const f = fundoVivoDoChunk(cx - 1 + (k % 3), cz - 1 + Math.floor(k / 3), s);
      if (!f) continue;
      for (let i = 0; i < f.barreiras.length; i += 5) {
        pedras++;
        const [ax, az, bx, bz, raio] = f.barreiras.subarray(i, i + 5), x = (ax + bx) / 2, z = (az + bz) / 2;
        // O alto dela, que nenhum galho de fora confunde: os vértices de sombra a menos de um raio do meio.
        const q = f.posicoes, [ox, oz] = [cx - 1 + (k % 3), cz - 1 + Math.floor(k / 3)], perto = [...new Set(f.indices.subarray(0, f.solidos))].filter((v) => Math.hypot(q[3 * v] + ox * L - x, q[3 * v + 2] + oz * L - z) < 0.4 * raio);
        expect(perto.filter((v) => f.fundo[3 * v + 1] <= 0.02 && f.cores[4 * v] > 60)).toHaveLength(0);
        expect(raio).toBeGreaterThan(0.15);
        expect(aguaComBordaEm(x, z, s).borda).toBeGreaterThan(raio);
        expect(bordaComBarreiras(x, z, 3, [f.barreiras])).toBeLessThan(0);
      }
    }
    expect(pedras).toBeGreaterThan(10);
  });

  it('nenhuma planta nasce por dentro de uma pedra, nem na divisa do chunk', () => {
    let pes = 0, naDivisa = 0;
    for (const [s, x, z] of [[7, 405, 653], [7, 372, 612], [42, -685, 183]]) {
      const chunks = Array.from({ length: 25 }, (_, k) => ({ cx: Math.floor(x / L) - 2 + (k % 5), cz: Math.floor(z / L) - 2 + Math.floor(k / 5) })).map((c) => ({ ...c, f: fundoVivoDoChunk(c.cx, c.cz, s) }));
      const pedras = chunks.flatMap(({ f }) => (f ? [f.barreiras] : []));
      for (const { cx, cz, f } of chunks) for (let v = 0; f && v < f.fundo.length / 3; v++) {
        if (f.fundo[3 * v + 2] < MOLE || f.fundo[3 * v] > 0.005) continue;
        const px = f.posicoes[3 * v], pz = f.posicoes[3 * v + 2];
        pes++;
        // Do pé à casca, sem a folga do bicho; o pé tem até 6 cm de largura.
        const dentro = bordaComBarreiras(px + cx * L, pz + cz * L, 9, pedras) / 5 + 0.1;
        if (dentro < 0.5 && Math.min(px, pz, L - px, L - pz) < 1) naDivisa++;
        expect(dentro).toBeGreaterThan(-0.06);
      }
    }
    expect(pes).toBeGreaterThan(100);
    expect(naDivisa).toBeGreaterThan(0);
  });

  it('o leito do chunk traz o fundo em cada vértice, e a laje rachada em manchas da pedra', () => {
    let laje = 0, semLaje = 0, plantas = 0;
    const canais = (x: number, z: number, s: number): Float32Array => { const c = gerarChunkRelevo(Math.floor(x / L), Math.floor(z / L), s), m = margemETetoDoCampo(c)!; return vivaDoCampo(c, m.margem, m.conta)!; };
    for (const [v, s] of [[canais(372, 612, 7), 7], [canais(936, -559, 42), 42]] as const) for (let k = 0; k < v.length; k += CANAIS_VIVA) {
      for (let q = 16; q < 20; q++) expect(v[k + q]).toBeLessThanOrEqual(1);
      if (s === 42 && v[k + 17] > 0.99) plantas++;
      if (s === 7 && v[k + 18] > 0.99) if (v[k + 8] > 0.6) laje++; else semLaje++;
    }
    expect([laje, semLaje, plantas].every((n) => n > 20)).toBe(true);
  });

  it('o desenho tem os quatro recortes e nenhum toca a beira do quadro dele', () => {
    const px = pixelsDoFundo(), { largo, alto } = DESENHO_DO_FUNDO, alfa = (x: number, z: number): number => px[(z * largo + x) * 4 + 3];
    expect(px).toHaveLength(largo * alto * 4);
    for (const [x0, z0, x1, z1] of [[0, 64, 64, 128], [128, 0, 256, 64], [128, 64, 256, 128]]) {
      let cheios = 0;
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (alfa(x, z)) { cheios++; expect(x > x0 && z > z0 && x < x1 - 1 && z < z1 - 1).toBe(true); }
      expect(cheios / ((x1 - x0) * (z1 - z0))).toBeGreaterThan(0.09);
      expect(cheios / ((x1 - x0) * (z1 - z0))).toBeLessThan(0.7);
    }
    expect(MOLDES_DO_FUNDO.folha).toHaveLength(2);
  });
});
