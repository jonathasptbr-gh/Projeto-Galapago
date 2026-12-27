import { afterEach, describe, expect, it, vi } from 'vitest';
import { ceder } from '../src/ceder';

/** O que chega primeiro: a volta do `ceder` ou `ms` do relógio de verdade. */
const relogioDeVerdade = globalThis.setTimeout;
const voltou = (ms = 500): Promise<boolean> =>
  Promise.race([ceder().then(() => true), new Promise<boolean>((r) => { relogioDeVerdade(() => r(false), ms); })]);

describe('ceder: a vez devolvida ao navegador entre as fatias da abertura', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('o temporizador que o navegador nunca dispara não prende a abertura', async () => {
    vi.stubGlobal('setTimeout', () => 7);
    for (let i = 0; i < 20; i++) expect(await voltou()).toBe(true);
  });

  it('nem a mensagem que não chega', async () => {
    vi.stubGlobal('MessageChannel', class {
      port1 = { onmessage: null, close: () => {} };
      port2 = { postMessage: () => {} };
    });
    expect(await voltou()).toBe(true);
  });

  it('é uma tarefa nova: o que já esperava a vez passa antes, e nada sobra armado', async () => {
    const ordem: string[] = [], limpos: unknown[] = [], limpar = globalThis.clearTimeout;
    vi.stubGlobal('clearTimeout', (id: unknown) => { limpos.push(id); limpar(id as number); });
    const volta = ceder().then(() => ordem.push('ceder'));
    void Promise.resolve().then(() => ordem.push('promessa'));
    await volta;
    expect(ordem).toEqual(['promessa', 'ceder']);
    expect(limpos.length).toBe(1);
  });
});
