import { afterAll, describe, expect, it, vi } from 'vitest';
import type { MensagemFormas, PedidoPreparo } from '../src/prefetch_worker';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../src/sim/mapa/montanha_pedra';
import type { DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { LONGE_DO_RELEVO, alturaProcedural } from '../src/sim/mapa/relevo';
import { travessiasDaMontanha } from '../src/sim/mapa/travessias_montanha';
import { alturaEm } from '../src/sim/niveis';
import { riosNoVale } from './apoio/rios_no_vale';

/** PN1: os rios em volta da montanha e o que o Worker manda dela. Que dela sempre se volta, em `ma4_volta`. */
const antes = MONTANHA.ligada;
MONTANHA.ligada = true;
afterAll(() => { MONTANHA.ligada = antes; vi.unstubAllGlobals(); });

describe('os rios da coroa da montanha (B84)', () => {
  // Na 11, na 2 e na 1 há planície seca logo abaixo do trecho que desce.
  it.each([7, 99, 11, 2, 1])('semente %i: correm com o chão ao lado mais alto', (s) => {
    const m = primeiraMontanha(s), R = 600, r = riosNoVale(m.x - R, m.z - R, m.x + R, m.z + R, s, 4, 455, R);
    expect(r.pontos).toBeGreaterThan(500);
    expect(r.crista).toBe(0);
    expect(r.umLado / r.pontos).toBeLessThan(0.03);
  }, 60_000);

  // Onde a última lâmina ao alcance da treliça some e fica só a planície seca, o chão dava um degrau reto de 0,08 a 0,16 u.
  it.each([[55, -1258, 258], [25, 602.05, -522], [11, 2, -474]])('semente %i, em (%f, %f): o chão não tem degrau onde o rio sai de alcance', (s, x, z) => {
    let pior = 0;
    for (const [dx, dz] of [[0.01, 0], [0, 0.01]]) for (let q = -4; q <= 4; q++) for (let k = -30; k < 30; k++) {
      const px = x + dx * k + dz * 25 * q, pz = z + dz * k + dx * 25 * q;
      pior = Math.max(pior, Math.abs(alturaProcedural(px + dx, pz + dz, s) - alturaProcedural(px, pz, s)));
    }
    expect(pior).toBeLessThan(0.02);
  });
});

describe('no Worker', () => {
  it('a janela traz o chão da montanha e os caminhos vão prontos', async () => {
    const mandadas: unknown[] = [], semente = 42;
    const escopo: { postMessage: (m: unknown) => void; onmessage?: (ev: { data: unknown }) => void } = { postMessage: (m) => { mandadas.push(m); } };
    vi.stubGlobal('self', escopo);
    await import('../src/prefetch_worker');
    const c = caminhosDaMontanha(semente, LONGE_DO_RELEVO).reduce((a, b) => (b.x.length > a.x.length ? b : a)), k = c.x.length >> 1, x = c.x[k], z = c.z[k];
    escopo.onmessage!({ data: { id: 1, origemX: 16 * Math.floor(x / 16) - 32, origemZ: 16 * Math.floor(z / 16) - 32, semente, chunks: [] } satisfies PedidoPreparo });
    const { dados } = mandadas.pop() as { dados: DadosJanelaPreparados }, relevo = dados.mapa.relevo!;
    // No caminho, o chão da janela é a altura dele, e em volta o da montanha.
    expect(alturaEm(relevo, x, z)).toBeCloseTo(c.h[k], 0);
    for (let i = 0; i < 60; i++) {
      const px = Math.round(x + 25 * Math.cos(i)), pz = Math.round(z + 25 * Math.sin(i));
      expect(alturaEm(relevo, px, pz)).toBeCloseTo(alturaProcedural(px, pz, semente), 2);
    }
    escopo.onmessage!({ data: { formasDe: semente } });
    const { formas } = mandadas.pop() as MensagemFormas;
    expect(formas.plano.caminhos).toHaveLength(caminhosDaMontanha(semente, LONGE_DO_RELEVO).length);
    // B115: as travessias dos rios vêm no segundo pedido, com as mesmas formas.
    expect(formas.travessias).toBeUndefined();
    escopo.onmessage!({ data: { travessiasDe: semente } });
    const { travessias, ...resto } = (mandadas.pop() as MensagemFormas).formas;
    expect(resto).toEqual(formas);
    expect(travessias!.flatMap((t) => t.valem.map((i) => t.lugares[i]))).toEqual(travessiasDaMontanha(semente));
    expect(travessias!.some((t) => t.valem.length > 0)).toBe(true);
    // Quem as recebe não refaz nenhuma: usa o que veio, mesmo que diga que nenhuma vale.
    vi.resetModules();
    const [F, T] = await Promise.all([import('../src/sim/mapa/formacoes_montanha'), import('../src/sim/mapa/travessias_montanha')]);
    const tirado = travessias!.find((t) => t.valem.length > 0)!, sem = travessias!.map((t) => (t === tirado ? { ...t, valem: [] } : t));
    F.receberFormas(semente, structuredClone({ ...formas, travessias: sem }));
    const usadas = T.travessiasDaMontanha(semente);
    expect(usadas).toEqual(sem.flatMap((t) => t.valem.map((i) => t.lugares[i])));
    expect(usadas.length).toBeLessThan(travessiasDaMontanha(semente).length);
    // Só falta algo da montanha onde ela está, e enquanto as travessias não chegam.
    const m = primeiraMontanha(semente), aqui = [m.x, m.z, m.x + 16, m.z + 16] as const;
    expect(F.faltaDaMontanha(...aqui, semente)).toBe(false);
    vi.resetModules();
    const G = await import('../src/sim/mapa/formacoes_montanha');
    G.receberFormas(semente, structuredClone(formas));
    expect(G.faltaDaMontanha(...aqui, semente)).toBe(true);
    expect(G.faltaDaMontanha(m.x + 5000, m.z, m.x + 5016, m.z + 16, semente)).toBe(false);
  }, 60_000);
});
