import { afterAll, describe, expect, it, vi } from 'vitest';
import type { MensagemFormas, PedidoPreparo } from '../src/prefetch_worker';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../src/sim/mapa/montanha_pedra';
import type { DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { LONGE_DO_RELEVO, alturaProcedural } from '../src/sim/mapa/relevo';
import { alturaEm } from '../src/sim/niveis';
import { riosNoVale } from './apoio/rios_no_vale';

/** PN1: os rios em volta da montanha e o que o Worker manda dela. Que dela sempre se volta, em `ma4_volta`. */
const antes = MONTANHA.ligada;
MONTANHA.ligada = true;
afterAll(() => { MONTANHA.ligada = antes; vi.unstubAllGlobals(); });

describe('os rios da coroa da montanha (B84)', () => {
  it.each([7, 99])('semente %i: correm com o chão ao lado mais alto', (s) => {
    const m = primeiraMontanha(s), R = 600, r = riosNoVale(m.x - R, m.z - R, m.x + R, m.z + R, s, 4, 455, R);
    expect(r.pontos).toBeGreaterThan(500);
    expect(r.crista).toBe(0);
    expect(r.umLado / r.pontos).toBeLessThan(0.03);
  }, 60_000);
});

describe('no Worker', () => {
  it('a janela traz o chão da montanha e os caminhos vão prontos', async () => {
    const mandadas: unknown[] = [], semente = 42;
    const escopo: { postMessage: (m: unknown) => void; onmessage?: (ev: { data: unknown }) => void } = { postMessage: (m) => { mandadas.push(m); } };
    vi.stubGlobal('self', escopo);
    await import('../src/prefetch_worker');
    const c = caminhosDaMontanha(semente, LONGE_DO_RELEVO)[0], x = c.x[60], z = c.z[60];
    escopo.onmessage!({ data: { id: 1, origemX: 16 * Math.floor(x / 16) - 32, origemZ: 16 * Math.floor(z / 16) - 32, semente, chunks: [] } satisfies PedidoPreparo });
    const { dados } = mandadas.pop() as { dados: DadosJanelaPreparados }, relevo = dados.mapa.relevo!;
    // No caminho, o chão da janela é a altura dele, e em volta o da montanha.
    expect(alturaEm(relevo, x, z)).toBeCloseTo(c.h[60], 0);
    for (let k = 0; k < 60; k++) {
      const px = Math.round(x + 25 * Math.cos(k)), pz = Math.round(z + 25 * Math.sin(k));
      expect(alturaEm(relevo, px, pz)).toBeCloseTo(alturaProcedural(px, pz, semente), 2);
    }
    escopo.onmessage!({ data: { formasDe: semente } });
    expect((mandadas.pop() as MensagemFormas).formas.plano.caminhos).toHaveLength(3);
  }, 60_000);
});
