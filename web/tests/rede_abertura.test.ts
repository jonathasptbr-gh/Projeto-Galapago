import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FalhaAoBaixar, adiantarAte, baixarComprimido, baixarJson, comTentativas } from '../src/arquivos';
import { MotorSom } from '../src/audio/motor_som';

/** A rede que cai no meio da abertura: o arquivo é pedido de novo. */
let rede: () => Promise<unknown>;
let pedidos = 0;
beforeEach(() => {
  pedidos = 0;
  vi.useFakeTimers();
  vi.stubGlobal('fetch', () => { pedidos++; return rede(); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const cai = (): Promise<never> => Promise.reject(new TypeError('Failed to fetch'));
const vem = (): Promise<unknown> => Promise.resolve({ ok: true, json: () => Promise.resolve({ a: 1 }), arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });

describe('arquivos da abertura', () => {
  it('a rede que volta entre as tentativas não aparece para o jogador', async () => {
    rede = () => (pedidos < 3 ? cai() : vem());
    const r = baixarJson('data/x.json');
    await vi.runAllTimersAsync();
    expect(await r).toEqual({ a: 1 });
    expect(pedidos).toBe(3);
  });

  it('o corpo cortado no meio também é pedido de novo', async () => {
    rede = () => (pedidos < 2 ? Promise.resolve({ ok: true, json: cai }) : vem());
    const r = baixarJson('data/x.json');
    await vi.runAllTimersAsync();
    expect(await r).toEqual({ a: 1 });
  });

  it('esgotadas as tentativas, a falha diz que é da rede', async () => {
    rede = cai;
    const r = expect(comTentativas(() => fetch('x'), [1, 1])).rejects.toBeInstanceOf(FalhaAoBaixar);
    await vi.runAllTimersAsync();
    await r;
    expect(pedidos).toBe(3);
  });

  it('DS21: o que se adianta com a tela da semente à vista não falha antes da entrada, e nela recomeça', async () => {
    let entrar!: () => void, falhou = false;
    adiantarAte(new Promise<void>((r) => { entrar = r; }));
    rede = cai;
    const r = baixarJson('data/x.json');
    r.catch(() => { falhou = true; });
    await vi.runAllTimersAsync();
    expect([pedidos, falhou]).toEqual([4, false]);
    rede = () => (pedidos < 6 ? cai() : vem());
    entrar();
    await vi.runAllTimersAsync();
    expect(await r).toEqual({ a: 1 });
    // Depois da entrada a falha aparece, como sempre.
    rede = cai;
    const s = expect(baixarJson('data/x.json')).rejects.toBeInstanceOf(FalhaAoBaixar);
    await vi.runAllTimersAsync();
    await s;
  });

  it('com o servidor dizendo que não tem, falha na hora', async () => {
    rede = () => Promise.resolve({ ok: false, status: 404 });
    await expect(baixarJson('data/x.json')).rejects.toThrow('HTTP 404');
    expect(pedidos).toBe(1);
  });

  it.each(['DecompressionStream', 'fflate'])('o arquivo comprimido abre igual com %s, e o corpo cortado é pedido de novo', async (quem) => {
    vi.useRealTimers();
    if (quem === 'fflate') vi.stubGlobal('DecompressionStream', undefined);
    const claro = Uint8Array.from({ length: 5000 }, (_, i) => (i * i) % 251);
    const gz = gzipSync(claro);
    rede = () => Promise.resolve(new Response(pedidos < 2 ? gz.subarray(0, gz.length >> 1) : gz));
    expect(await baixarComprimido('data/x.bin')).toEqual(claro);
    expect(pedidos).toBe(2);
  });
});

describe('sons', () => {
  it('o que não baixou é pedido de novo, espaçando, e o que baixou não', async () => {
    const som = new MotorSom();
    rede = cai;
    await som.carregar(['vento', 'chuva']);
    expect([pedidos, som.bytes]).toEqual([2, 0]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(pedidos).toBe(4);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(pedidos).toBe(4);
    rede = () => (pedidos === 5 ? vem() : cai());
    await vi.advanceTimersByTimeAsync(1_000);
    expect([pedidos, som.bytes]).toEqual([6, 8]);
    rede = vem;
    await vi.advanceTimersByTimeAsync(600_000);
    expect([pedidos, som.bytes]).toEqual([7, 16]);
    // Vários pedidos com a rede caída esperam numa fila só.
    const outro = new MotorSom();
    rede = cai;
    pedidos = 0;
    for (let i = 0; i < 5; i++) await outro.carregar(['vento']);
    expect(pedidos).toBe(5);
    await vi.advanceTimersByTimeAsync(5_000 * 2 ** 5);
    expect(pedidos).toBeLessThan(5 + 7);
  });
});
