/**
 * DS22 e DS23: a primeira leitura da montanha e da água numa área nova. As
 * contas rápidas dão o mesmo número das lentas, e quem pergunta longe de uma
 * bacia não paga o traçado dos rios dela.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSO_BACIA, sitioBacia } from '../src/sim/mapa/bacia';
import { limiteDaBacia, trocarMemoriaHidro, type MemoriaHidro } from '../src/sim/mapa/hidrografia';
import { chaveDoMundo } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, baciasDoRelevo } from '../src/sim/mapa/relevo';
import { sorteio } from '../src/sim/rng';
import { hipot, hipot3 } from '../src/sim/vec';

let principal: MemoriaHidro;
beforeAll(() => { principal = trocarMemoriaHidro(); });
afterAll(() => { trocarMemoriaHidro(principal); });

describe('primeira leitura fria', () => {
  it('hipot e hipot3 dão o Math.hypot, bit a bit', () => {
    const r = sorteio(22);
    let diferentes = 0;
    for (let i = 0; i < 200_000; i++) {
      const k = 10 ** (r() * 8 - 4), a = (r() - 0.5) * k, b = (r() - 0.5) * 300, c = r() - 0.5;
      if (hipot(a, b) !== Math.hypot(a, b) || hipot3(a, b, c) !== Math.hypot(a, b, c)) diferentes++;
    }
    expect(diferentes).toBe(0);
    for (const [a, b] of [[0, 0], [-0, 3], [Infinity, 1], [NaN, 0], [0, NaN], [1e200, 1e200], [1e-200, 0]]) {
      expect(hipot(a, b)).toBe(Math.hypot(a, b));
      expect(hipot3(a, b, 0)).toBe(Math.hypot(a, b, 0));
    }
  });

  it('nenhuma bacia encosta no limite dela, na montanha e fora: a caixa não é cortada', () => {
    for (const semente of [42, 7, 31337]) {
      trocarMemoriaHidro();
      for (const b of baciasDoRelevo(-700, -700, 700, 700, semente)) {
        const l = limiteDaBacia(b.gx, b.gz, semente);
        const folga = Math.min(b.caixa[0] - l[0], b.caixa[1] - l[1], l[2] - b.caixa[2], l[3] - b.caixa[3]);
        expect(folga, `bacia ${b.gx},${b.gz} da semente ${semente}`).toBeGreaterThan(0);
      }
    }
  });

  it('a água de um ponto descreve só as bacias que o alcançam, e em qualquer ordem dá o mesmo', () => {
    for (const semente of [42, 7, 1]) {
      const pontos: Array<[number, number]> = [];
      for (let gx = 3; gx < 6; gx++) {
        const [x, z] = sitioBacia(gx, 3, semente);
        pontos.push([x + 0.5, z + 0.5], [x + 40, z - 60], [x - 90, z + 30]);
      }
      const ler = (lista: Array<[number, number]>): Map<string, string> => {
        trocarMemoriaHidro();
        return new Map(lista.map(([x, z]) => [`${x},${z}`, JSON.stringify(aguaComBordaEm(x, z, semente))]));
      };
      const ida = ler(pontos), volta = ler([...pontos].reverse());
      for (const [k, v] of ida) expect(volta.get(k), k).toBe(v);
      // O sítio da bacia, sozinho: das nove em volta, só as que chegam a ele.
      trocarMemoriaHidro();
      aguaComBordaEm(pontos[0][0], pontos[0][1], semente);
      const memo = trocarMemoriaHidro();
      const n = memo.caches.get(chaveDoMundo(semente))!.size;
      expect(n).toBeGreaterThan(0);
      expect(n, `semente ${semente}, passo ${PASSO_BACIA}`).toBeLessThan(9);
    }
  });
});
