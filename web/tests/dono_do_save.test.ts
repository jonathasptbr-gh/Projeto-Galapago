import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarDonoDoSave, esperarAVista, recarregarAoVoltar } from '../src/dono_do_save';
import { apagarVidaGuardada, ligarSalvarVida } from '../src/salvar_vida_view';
import { CHAVE_VIDA, INTERVALO_SALVAR_S, lerVida, type VidaSobrevivencia } from '../src/sim/salvar_vida';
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

const vida = (fome: number): VidaSobrevivencia => ({
  necessidades: { fome, sede: 1, sono: 1, vida: 1, venenoS: 0, queimaduraS: 0, apagada: false },
  ciclo: { idadeDias: 1 } as never, afinidade: 0.5, recusas: {}, dormindo: false, molhado: 0,
});

/** Uma aba com a gravação da vida ligada, como no boot. */
function aba(id: string, fome: number) {
  const dono = criarDonoDoSave(id);
  dono.assumir();
  const estado = { fome, morta: false };
  const g = ligarSalvarVida({
    sobrevivencia: { exportarVida: () => (estado.morta ? null : vida(estado.fome)), morta: () => estado.morta },
    relogioS: () => 100, posicao: () => null, nomeFase: () => '', restaurada: null, urlNova: () => '', soLeitura: false,
    perdeuPosse: () => dono.perdeu(), emEspera: () => false,
  });
  return { dono, estado, gravar: g.gravar };
}
const fomeGuardada = (): number | undefined => lerVida(dados.get(CHAVE_VIDA) ?? null).vida?.sobrevivencia.necessidades.fome;

describe('D10: o jogo em duas abas', () => {
  it('a aba esquecida não grava por cima da vida da última em que se jogou', () => {
    const a = aba('a', 0.9);
    vi.advanceTimersByTime(INTERVALO_SALVAR_S * 1000);
    expect(fomeGuardada()).toBe(0.9);
    const b = aba('b', 0.4);
    b.gravar();
    vi.advanceTimersByTime(1);
    a.gravar();
    expect(fomeGuardada()).toBe(0.4);
    // Voltar à aba velha (que recarrega) devolve a posse a ela.
    a.dono.assumir();
    expect([a.dono.perdeu(), b.dono.perdeu()]).toEqual([false, true]);
  });

  it('a vida que morreu numa aba não ressuscita pela outra, nem a morta na velha apaga a da nova', () => {
    const a = aba('a', 0.9);
    const b = aba('b', 0.4);
    b.estado.morta = true;
    b.gravar();
    a.gravar();
    expect(dados.has(CHAVE_VIDA)).toBe(false);
    b.estado.morta = false;
    b.gravar();
    a.estado.morta = true;
    a.gravar();
    expect(fomeGuardada()).toBe(0.4);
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
    apagarVidaGuardada();
  });
});
