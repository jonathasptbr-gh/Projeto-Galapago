import { afterEach, describe, expect, it, vi } from 'vitest';
import { POI_GRADE, clareiraDaGrade } from '../src/sim/mapa/clareiras';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { cachoeirasNaArea } from '../src/sim/mapa/cachoeiras';
import { travessiasProntas } from '../src/sim/mapa/travessias_montanha';
import * as relevo from '../src/sim/mapa/relevo';
import { arvoresNaArea } from './apoio/de_uma_vez';

afterEach(() => vi.restoreAllMocks());

/**
 * B115: a página que planta um chunk só lê a água perto dele. Mais longe pode ser de uma bacia que o Worker não mandou, e
 * descrevê-la a frio são de centenas de ms a mais de 1 s num passo só.
 */
describe('B115 — o plantio não lê a água de longe', () => {
  it.each([42, 7])('semente %i: a da clareira que não alcança o chunk', (semente) => {
    const agua = vi.spyOn(relevo, 'aguaFixaEm'), lado = 16, folga = 5;
    const mapa = gerarJanela(0, 0, semente);
    // Uma vez por semente, fora da conta; as travessias, o Worker manda (`receberFormas`).
    inicioDoMundo(semente);
    travessiasProntas(semente);
    let clareiras = 0;
    for (let i = 0; i < 12; i++) {
      const x0 = 512 + 80 * i, z0 = 256 - 48 * i;
      // Prova que há o que não ler: a grade em volta tem clareira.
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (clareiraDaGrade(Math.floor(x0 / POI_GRADE) + a, Math.floor(z0 / POI_GRADE) + b)) clareiras++;
      agua.mockClear();
      arvoresNaArea(mapa, semente, 1, { x0, z0, largura: lado, altura: lado }, folga);
      for (const [x, z] of agua.mock.calls) expect(Math.max(x0 - x, x - x0 - lado, z0 - z, z - z0 - lado)).toBeLessThan(16);
    }
    expect(clareiras).toBeGreaterThan(12);
  }, 60_000);

  it.each([42, 7])('semente %i: a das quedas do mesmo rio que estão longe, e as de perto são as mesmas', async (semente) => {
    const m = primeiraMontanha(semente), todas = cachoeirasNaArea(m.x - RAIO_MACICO, m.z - RAIO_MACICO, m.x + RAIO_MACICO, m.z + RAIO_MACICO, semente);
    expect(todas.length).toBeGreaterThan(5);
    const [x, z] = todas[todas.length >> 1].linha[0];
    vi.resetModules();
    const [H, C] = await Promise.all([import('../src/sim/mapa/hidrografia'), import('../src/sim/mapa/cachoeiras')]);
    const agua = vi.spyOn(H, 'aguaEm'), perto = C.cachoeirasNaArea(x, z, x + 1, z + 1, semente);
    expect(perto.map((q) => q.linha[0])).toContainEqual([x, z]);
    for (const q of perto) expect(todas.map((t) => t.linha)).toContainEqual(q.linha);
    expect(agua.mock.calls.length).toBeGreaterThan(0);
    for (const [ax, az] of agua.mock.calls) expect(Math.hypot(ax - x, az - z)).toBeLessThan(150);
  }, 60_000);
});
