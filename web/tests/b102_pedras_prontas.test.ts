/** B102: as pedras da montanha que o Worker manda são as da conta direta, e quem as lê na thread principal não levanta rocha. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { naJanela } from '../src/sim/altura_da_rota';
import { DEFS_CENA } from '../src/sim/cenario_vivo';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';
import { MARGEM_PEDRAS, buffersDoEstatico, estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { blocosPerto, caminhosDaMontanha, chaoDoMiolo, pedraEm, pedrasNaArea, type PedrasProntas } from '../src/sim/mapa/montanha_pedra';

/** Até onde se procuram os blocos de um ponto: a até isto da borda da área, a pedra que toca o ponto pode ser de fora dela. */
const ALCANCE = 10;
const PROIBIDA = new Proxy((() => { throw new Error('rocha a frio'); }) as unknown as typeof LONGE_DO_RELEVO, { get: () => { throw new Error('rocha a frio'); } });

/** O módulo com a memória vazia, como a da thread principal, só com os caminhos que o boot manda. */
async function outraThread(semente: number): Promise<typeof import('../src/sim/mapa/montanha_pedra')> {
  vi.resetModules();
  const m = await import('../src/sim/mapa/montanha_pedra');
  m.receberCaminhos(semente, structuredClone(caminhosDaMontanha(semente, LONGE_DO_RELEVO)) as never);
  return m;
}

describe('B102 — as pedras prontas', () => {
  it.each([42, 7, 1234])('semente %i: na janela e na folga dos vivos, iguais às da conta direta, sem levantar rocha', async (semente) => {
    const { x, z } = primeiraMontanha(semente), ox = Math.round((x + 30) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
    const estatico = estaticoDaJanela(gerarJanela(ox, oz, semente)), buffers = buffersDoEstatico(estatico);
    for (const b of Object.values(estatico.pedras!)) expect(buffers).toContain(b.buffer);
    const la = await outraThread(semente);
    la.instalarPedras(semente, PROIBIDA, structuredClone(estatico.pedras!));
    const F = MARGEM_PEDRAS - ALCANCE;
    let comBloco = 0, encostados = 0;
    for (let b = -F + 0.3; b < 80 + F; b += 2.7) for (let a = -F + 0.3; a < 80 + F; a += 2.7) {
      const direta = pedraEm(ox + a, oz + b, semente, LONGE_DO_RELEVO);
      expect(la.pedraEm(ox + a, oz + b, semente, PROIBIDA)).toEqual(direta);
      expect(la.chaoDoMiolo(ox + a, oz + b, semente, PROIBIDA)).toBe(chaoDoMiolo(ox + a, oz + b, semente, LONGE_DO_RELEVO));
      if (direta.bloco) comBloco++;
    }
    const daqui = blocosPerto(ox + 40, oz + 40, 30, semente, LONGE_DO_RELEVO), dela = la.blocosPerto(ox + 40, oz + 40, 30, semente, PROIBIDA);
    expect(dela).toEqual(daqui);
    // O encostado é o mesmo objeto da lista, como na conta direta.
    for (const c of dela) for (const e of c.encostados) if (dela.includes(c) && Math.hypot(e.x - ox - 40, e.z - oz - 40) < 30) { expect(dela).toContain(e); encostados++; }
    expect(comBloco).toBeGreaterThan(50);
    expect(encostados).toBeGreaterThan(0);
  }, 60_000);

  it('a folga cobre o anel dos vivos com ela na margem da janela', () => {
    const { raio_m, celula_m } = DEFS_CENA.manchas;
    expect(MARGEM_PEDRAS - ALCANCE).toBeGreaterThanOrEqual(raio_m + celula_m - MARGEM_JANELA);
  });

  it('a janela que só a folga leva à montanha vem sem as formas, e sem as pedras', () => {
    const semente = 42, m = primeiraMontanha(semente), x = Math.ceil((m.x + RAIO_MACICO) / 16) * 16, z = Math.round(m.z / 16) * 16 - 32;
    const mapa = gerarJanela(x, z, semente);
    expect(pedrasNaArea(x - MARGEM_PEDRAS, z, x, z + 80, semente, LONGE_DO_RELEVO)).toBeDefined();
    expect(mapa.montanha).toBeUndefined();
    expect(estaticoDaJanela(mapa).pedras).toBeUndefined();
  }, 60_000);

  it('longe da montanha não manda nada; a telha que já chegou fica, e a nova entra', async () => {
    const semente = 42, { x, z } = primeiraMontanha(semente), area = (dx: number): PedrasProntas => pedrasNaArea(x + dx, z, x + dx + 16, z + 16, semente, LONGE_DO_RELEVO)!;
    expect(pedrasNaArea(x + 4000, z, x + 4016, z + 16, semente, LONGE_DO_RELEVO)).toBeUndefined();
    const la = await outraThread(semente);
    la.instalarPedras(semente, PROIBIDA, area(0));
    const antes = la.blocosPerto(x + 8, z + 8, 4, semente, PROIBIDA);
    expect(antes.length).toBeGreaterThan(0);
    expect(() => la.pedraEm(x + 40, z + 8, semente, PROIBIDA)).toThrow('rocha a frio');
    la.instalarPedras(semente, PROIBIDA, area(0));
    la.instalarPedras(semente, PROIBIDA, area(16));
    la.instalarPedras(semente, PROIBIDA, area(32));
    la.instalarPedras(semente, PROIBIDA, area(48));
    expect(la.blocosPerto(x + 8, z + 8, 4, semente, PROIBIDA)[0]).toBe(antes[0]);
    expect(la.blocosPerto(x + 40, z + 8, 7, semente, PROIBIDA)).toEqual(blocosPerto(x + 40, z + 8, 7, semente, LONGE_DO_RELEVO));
  }, 60_000);
});

describe('B102 — o jogo', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  it('instala as pedras com as bacias e as ravinas', () => {
    // As formas da janela antes delas: sem os caminhos, instalar os traçaria na thread principal.
    expect(main).toMatch(/if \(mapa\.montanha\) receberFormas\(mapa\.semente, mapa\.montanha\);\n\s+if \(estatico\?\.pedras\) instalarPedras\(mapa\.semente, LONGE_DO_RELEVO, estatico\.pedras\);/);
  });
  it('no salto, só lê a altura do destino no mapa que o cobre', () => {
    expect(main).toMatch(/campo && dentroDoCampo\(campo, la\.x, la\.y\) \? alturaDoPonto\(pref\.mapa, la\.x, la\.y\) \+ 0\.55 : rig\.focus\.y;/);
  });
  it('o caminho e a câmera que vira para o fim dele leem a altura só na janela', () => {
    // Que `AlturaDaRota` só lê dentro da janela que recebe, `altura_da_rota.test.ts` prova.
    expect(main).toMatch(/return alturaDaRota\.em\(l\.x, l\.z, mapaJanela, /);
    expect(main).toContain('naBeira = naJanela(mapaJanela, alvoLocal.x, alvoLocal.y);');
    expect(main).toContain('ndcAlvo.set(alvoLocal.x, jogo.chao.visivel(naBeira.x, naBeira.z), ');
    const j = { origem: [16, -32], largura: 80, altura: 80, semente: 1 } as const;
    expect(naJanela(j, 0, 100)).toEqual({ x: 16, z: 48 });
    expect(naJanela(j, 200, -40)).toEqual({ x: 96, z: -32 });
    expect(naJanela(j, 20, 3)).toEqual({ x: 20, z: 3 });
  });
});
