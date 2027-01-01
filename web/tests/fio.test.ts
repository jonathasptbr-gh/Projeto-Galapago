/** O corpo comprido passa por onde a cabeça passou (`sim/fio.ts`), em qualquer caminho, ladeira e velocidade. */
import { describe, expect, it } from 'vitest';
import { Fio, pelaLinha, type NoChao, type Onda } from '../src/sim/fio';
import { distAoSegmento, sorteio } from '../src/sim/rng';
import type { V3 } from '../src/sim/v3';

const LONGO = 2.75, SEM_ONDA: Onda = { larga: 0, longa: 1 }, ONDA: Onda = { larga: 0.18, longa: 1 }, DT = 1 / 60;
const SEMENTES = [1, 7, 42, 99, 512, 2048];
interface Anda { readonly fio: Fio; readonly chao: (x: number, z: number) => number; readonly rastro: NoChao[]; passo(d: number, noAr?: number): void; rumo: number }

/** Uma cabeça que anda por um caminho sorteado sobre um chão ondulado. */
function caminhante(semente: number, onda: Onda): Anda {
  const s = sorteio(semente), [a, b, c, d] = [s(), s(), s(), s()].map((v) => 0.3 + v), chao = (x: number, z: number): number => 0.4 * Math.sin(x * a + b * 5) + 0.3 * Math.cos(z * c + d * 5);
  const fio = new Fio(LONGO), em = { x: s() * 10, z: s() * 10 }, e = 1e-3;
  let gira = 0;
  const eu: Anda = {
    fio, chao, rumo: s() * 6, rastro: [],
    passo(anda, noAr = 0) {
      if (s() < 0.05) gira = (s() - 0.5) * 5;
      eu.rumo += gira * anda;
      em.x += Math.cos(eu.rumo) * anda;
      em.z += Math.sin(eu.rumo) * anda;
      const onde = { ...em, y: chao(em.x, em.z), noAr };
      eu.rastro.push(onde);
      fio.andar(onde, onda, false);
      fio.cair(DT);
    },
  };
  const y = chao(em.x, em.z);
  fio.estender({ ...em, y, noAr: 0 }, eu.rumo, { x: (chao(em.x + e, em.z) - y) / e, z: (chao(em.x, em.z + e) - y) / e }, onda);
  return eu;
}
const aoRastro = (p: V3, rastro: readonly NoChao[]): number => Math.min(...rastro.slice(1).map((r, i) => distAoSegmento(p[0], p[2], rastro[i].x, rastro[i].z, r.x, r.z)));
const comprimento = (l: readonly V3[]): number => l.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - l[i][0], p[1] - l[i][1], p[2] - l[i][2]), 0);

describe('o fio do corpo', () => {
  it.each(SEMENTES)('sem onda, cada pedaço está onde a cabeça passou, na altura do chão dali (semente %i)', (semente) => {
    for (const passo of [0.01, 0.06, 0.21]) {
      const c = caminhante(semente, SEM_ONDA);
      for (let m = 0; m < 9; m += passo) c.passo(passo);
      const { pontos } = c.fio.linha();
      for (const p of pontos) {
        // O passo largo corta a curva; a curva fechada perto da cabeça se abre um pouco.
        expect(aoRastro(p, c.rastro), `passo ${passo}`).toBeLessThan(0.05);
        expect(Math.abs(p[1] - c.chao(p[0], p[2]))).toBeLessThan(0.04);
      }
      expect(comprimento(pontos)).toBeGreaterThan(LONGO - 1e-6);
      expect(comprimento(pontos)).toBeLessThan(LONGO + 0.12);
    }
  });

  it.each(SEMENTES)('em ondas, o corpo corre pela linha dele: atrás do pescoço nada escorrega de lado (semente %i)', (semente) => {
    const c = caminhante(semente, ONDA);
    for (let m = 0; m < 5; m += 0.03) c.passo(0.03);
    for (let i = 0; i < 60; i++) {
      const antes = c.fio.linha().pontos;
      c.passo(0.03);
      const agora = c.fio.linha().pontos;
      let s = 0;
      agora.forEach((p, k) => {
        if (k) s += Math.hypot(p[0] - agora[k - 1][0], p[2] - agora[k - 1][2]);
        if (s < 0.8) return;
        const fora = Math.min(...antes.slice(1).map((q, j) => distAoSegmento(p[0], p[2], antes[j][0], antes[j][2], q[0], q[2])));
        expect(fora).toBeLessThan(2e-3);
      });
      for (const p of agora) expect(aoRastro(p, c.rastro)).toBeLessThan(ONDA.larga + 0.05);
    }
  });

  it('parada, ela fica deitada onde parou', () => {
    const c = caminhante(42, ONDA);
    for (let m = 0; m < 5; m += 0.05) c.passo(0.05);
    const antes = c.fio.linha().pontos;
    for (let i = 0; i < 100; i++) c.passo(0);
    expect(c.fio.linha().pontos).toEqual(antes);
  });

  it.each(SEMENTES)('de costas, ela volta pelo próprio caminho, sem dobrar sobre si (semente %i)', (semente) => {
    const c = caminhante(semente, SEM_ONDA);
    for (let m = 0; m < 8; m += 0.04) c.passo(0.04);
    for (let i = c.rastro.length - 2; i > c.rastro.length - 20; i--) c.fio.andar(c.rastro[i], SEM_ONDA, true);
    const { pontos } = c.fio.linha();
    for (const p of pontos) expect(aoRastro(p, c.rastro)).toBeLessThan(0.05);
    for (let i = 2; i < pontos.length; i++) {
      const [a, b, d] = [pontos[i - 2], pontos[i - 1], pontos[i]], u = [b[0] - a[0], b[2] - a[2]], v = [d[0] - b[0], d[2] - b[2]];
      expect(u[0] * v[0] + u[1] * v[1], `dobra em ${i}`).toBeGreaterThan(0);
    }
  });

  it('o pulo leva o corpo por um arco, e o que ficou no ar cai depois dele', () => {
    const c = caminhante(7, ONDA);
    for (let m = 0; m < 4; m += 0.05) c.passo(0.05);
    for (let u = 0.04; u < 1; u += 0.04) c.passo(0.06, 4 * u * (1 - u) * 0.9);
    c.passo(0.06);
    const { noAr } = c.fio.linha();
    expect(noAr[0]).toBe(0);
    expect(Math.max(...noAr)).toBeGreaterThan(0.1);
    for (let i = 0; i < 45; i++) c.passo(0);
    expect(Math.max(...c.fio.linha().noAr)).toBe(0);
  });

  it('a linha anda em metros e segue reta além do fim', () => {
    const em = pelaLinha([[0, 0, 0], [1, 0, 0], [1, 0, 2]]);
    expect(em(0.5)).toEqual([0.5, 0, 0]);
    expect(em(2)).toEqual([1, 0, 1]);
    expect(em(4)).toEqual([1, 0, 3]);
    expect(em(0.25)).toEqual([0.25, 0, 0]);
  });
});
