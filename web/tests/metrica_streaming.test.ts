import { describe, expect, it } from 'vitest';
import {
  LIMIAR_ENGASGO_MS,
  MedidorStreaming,
  QUADROS_POS_TROCA,
} from '../src/metrica_streaming';

describe('MedidorStreaming', () => {
  it('soma o preparo até a troca e o pendura no registro', () => {
    const m = new MedidorStreaming();
    m.quadro(16, false); // sem preparo: não conta
    m.quadro(16, true);
    m.quadro(40, true);
    const reg: Record<string, unknown> = {};
    m.troca(reg);
    expect(reg.preparo).toEqual({ quadros: 2, max_ms: 40, engasgos: 1 });
    expect(reg.pos).toEqual({ quadros: 0, max_ms: 0, engasgos: 0 });
  });

  it('enche a faixa pós-troca nos quadros seguintes e para no limite', () => {
    const m = new MedidorStreaming();
    const reg: Record<string, unknown> = {};
    m.troca(reg);
    m.quadro(70, false);
    for (let i = 1; i < QUADROS_POS_TROCA + 5; i++) m.quadro(16, true);
    expect(reg.pos).toEqual({ quadros: QUADROS_POS_TROCA, max_ms: 70, engasgos: 1 });
    // Depois da faixa, quadros de preparo voltam a contar para a próxima troca.
    const prox: Record<string, unknown> = {};
    m.troca(prox);
    expect(prox.preparo).toEqual({ quadros: 5, max_ms: 16, engasgos: 0 });
  });

  it('ignora o quadro da volta do segundo plano e intervalos inválidos', () => {
    const m = new MedidorStreaming();
    const reg: Record<string, unknown> = {};
    m.troca(reg);
    m.ignorarProximo();
    m.quadro(29000, false);
    m.quadro(Number.NaN, false);
    m.quadro(-1, false);
    m.quadro(LIMIAR_ENGASGO_MS, false); // no limiar não é engasgo
    expect(reg.pos).toEqual({ quadros: 1, max_ms: LIMIAR_ENGASGO_MS, engasgos: 0 });
  });
});
