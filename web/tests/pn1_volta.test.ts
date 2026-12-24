import { afterAll, describe, expect, it, vi } from 'vitest';
import type { MensagemFormas, PedidoPreparo } from '../src/prefetch_worker';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../src/sim/mapa/montanha_pedra';
import type { DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { LONGE_DO_RELEVO, alturaProcedural } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { alturaEm } from '../src/sim/niveis';
import { FAIXAS_DA_GRADE, gradeDaMontanha, medirFaixa } from './apoio/grade_montanha';
import { riosNoVale } from './apoio/rios_no_vale';

/** PN1: da montanha de pedra sempre se volta, com a opção ligada de verdade: na regra do pulo, no chão e no que o Worker manda. */
const antes = [MONTANHA.ligada, PAREDOES_NOVOS.ligada];
MONTANHA.ligada = true;
PAREDOES_NOVOS.ligada = true;
afterAll(() => { [MONTANHA.ligada, PAREDOES_NOVOS.ligada] = antes; vi.unstubAllGlobals(); });

/** A maior diferença (u) entre o chão com a opção e sem ela, em volta do cume. */
function muda(semente: number): number {
  const m = primeiraMontanha(semente);
  let d = 0;
  for (let k = 0; k < 40; k++) {
    const x = m.x + 90 * Math.cos(k), z = m.z + 90 * Math.sin(k), com = alturaProcedural(x, z, semente);
    PAREDOES_NOVOS.ligada = false;
    d = Math.max(d, Math.abs(com - alturaProcedural(x, z, semente)));
    PAREDOES_NOVOS.ligada = true;
  }
  return d;
}

// A 6 e a 1234 tinham patamares de 1036 e 607 u² de onde não se voltava.
describe.each([6, 1234])('semente %i', (s) => {
  it('a opção está ligada e muda o chão', () => {
    expect(PAREDOES_NOVOS.ligada).toBe(true);
    expect(muda(s)).toBeGreaterThan(2);
  }, 40_000);

  it.each(FAIXAS_DA_GRADE)('as alturas da grade, faixa %i', (f) => {
    expect(medirFaixa(s, primeiraMontanha(s), f).every(Number.isFinite)).toBe(true);
  }, 60_000);

  it('nada prende e o cume se alcança a pé', () => {
    const g = gradeDaMontanha(s, primeiraMontanha(s));
    expect(g.presos).toEqual([]);
    expect(g.cumeAPe).toBe(true);
  }, 60_000);
});

describe('os rios da coroa da montanha (B84)', () => {
  // Desligada, a 7 tem 16 trechos em cima de crista e a 99, 11.
  it.each([7, 99])('semente %i: correm com o chão ao lado mais alto', (s) => {
    const m = primeiraMontanha(s), R = 600, r = riosNoVale(m.x - R, m.z - R, m.x + R, m.z + R, s, 4, 455, R);
    expect(r.pontos).toBeGreaterThan(500);
    expect(r.crista).toBe(0);
    expect(r.umLado / r.pontos).toBeLessThan(0.03);
  }, 60_000);
});

describe('no Worker', () => {
  it('a opção chega pela mensagem, a janela traz o chão dela e os caminhos vão prontos', async () => {
    const mandadas: unknown[] = [], semente = 42;
    const escopo: { postMessage: (m: unknown) => void; onmessage?: (ev: { data: unknown }) => void } = { postMessage: (m) => { mandadas.push(m); } };
    vi.stubGlobal('self', escopo);
    await import('../src/prefetch_worker');
    PAREDOES_NOVOS.ligada = false;
    escopo.onmessage!({ data: { mataZonas: false, paredoesNovos: true } });
    expect(PAREDOES_NOVOS.ligada).toBe(true);
    const c = caminhosDaMontanha(semente, LONGE_DO_RELEVO)[0], x = c.x[60], z = c.z[60];
    escopo.onmessage!({ data: { id: 1, origemX: 16 * Math.floor(x / 16) - 32, origemZ: 16 * Math.floor(z / 16) - 32, semente, chunks: [] } satisfies PedidoPreparo });
    const { dados } = mandadas.pop() as { dados: DadosJanelaPreparados }, relevo = dados.mapa.relevo!;
    // No caminho, o chão da janela é a altura dele, e em volta o da montanha de pedra.
    expect(alturaEm(relevo, x, z)).toBeCloseTo(c.h[60], 0);
    for (let k = 0; k < 60; k++) {
      const px = Math.round(x + 25 * Math.cos(k)), pz = Math.round(z + 25 * Math.sin(k));
      expect(alturaEm(relevo, px, pz)).toBeCloseTo(alturaProcedural(px, pz, semente), 2);
    }
    escopo.onmessage!({ data: { formasDe: semente } });
    expect((mandadas.pop() as MensagemFormas).formas.plano.caminhos).toHaveLength(3);
  }, 60_000);
});
