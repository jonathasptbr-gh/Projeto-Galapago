import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarDonoDoSave, esperarAVista, recarregarAoVoltar } from '../src/dono_do_save';
import { armazenamentoFalso } from './apoio/navegador';

let dados: Map<string, string>;
let documento: EventTarget & { visibilityState: string; getElementById: () => null };
let janela: EventTarget;
beforeEach(() => {
  dados = armazenamentoFalso();
  documento = Object.assign(new EventTarget(), { visibilityState: 'visible', getElementById: () => null });
  janela = new EventTarget();
  vi.stubGlobal('document', documento);
  vi.stubGlobal('window', janela);
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });


describe('D10: o jogo em duas abas', () => {
  it('a posse é da última aba em que se jogou; voltar à velha (que recarrega) a devolve', () => {
    const a = criarDonoDoSave('a'), b = criarDonoDoSave('b');
    a.assumir();
    expect(a.perdeu()).toBe(false);
    b.assumir();
    expect([a.perdeu(), b.perdeu()]).toEqual([true, false]);
    a.assumir();
    expect([a.perdeu(), b.perdeu()]).toEqual([false, true]);
  });

  it('quem perdeu a posse recarrega uma vez, só quando está à frente', () => {
    const a = criarDonoDoSave('a'), b = criarDonoDoSave('b');
    const recarregar = vi.fn();
    recarregarAoVoltar(a, recarregar);
    a.assumir();
    janela.dispatchEvent(new Event('focus'));
    expect(recarregar).not.toHaveBeenCalled();
    documento.visibilityState = 'hidden';
    b.assumir();
    documento.dispatchEvent(new Event('visibilitychange'));
    expect(recarregar).not.toHaveBeenCalled();
    documento.visibilityState = 'visible';
    documento.dispatchEvent(new Event('visibilitychange'));
    janela.dispatchEvent(new Event('focus'));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it('aberta em segundo plano, espera ser vista', async () => {
    let entrou = false;
    documento.visibilityState = 'hidden';
    void esperarAVista().then(() => { entrou = true; });
    documento.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(entrou).toBe(false);
    documento.visibilityState = 'visible';
    documento.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(entrou).toBe(true);
  });

  it.each(['pointerdown', 'keydown'])('duas janelas à vista: %s na que perdeu também recarrega', (evento) => {
    const a = criarDonoDoSave('a');
    const recarregar = vi.fn();
    recarregarAoVoltar(a, recarregar);
    a.assumir();
    criarDonoDoSave('b').assumir();
    janela.dispatchEvent(new Event(evento));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it('na tela de abertura (sem posse), sem armazenamento ou com os dados do site apagados, ninguém perde nada', () => {
    const naAbertura = criarDonoDoSave('x');
    criarDonoDoSave('b').assumir();
    expect(naAbertura.perdeu()).toBe(false);
    const semGravar = criarDonoDoSave('s', { ler: () => 'outra', gravar: () => false });
    semGravar.assumir();
    expect(semGravar.perdeu()).toBe(false);
    const a = criarDonoDoSave('a');
    a.assumir();
    dados.clear();
    expect(a.perdeu()).toBe(false);
  });
});
