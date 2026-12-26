import { describe, expect, it } from 'vitest';
import {
  MedidorStreaming,
  QUADROS_POS_TROCA,
} from '../src/metrica_streaming';
import { RITMOS } from '../src/sim/ritmo_quadros';

describe('MedidorStreaming', () => {
  it('soma o preparo até a troca e o pendura no registro', () => {
    const m = new MedidorStreaming();
    m.quadro(16, false); // sem preparo: não conta
    m.quadro(16, true);
    m.quadro(40, true);
    const reg: Record<string, unknown> = {};
    m.troca(reg);
    expect(reg.preparo).toEqual({ quadros: 2, max_ms: 40, max_em: 2, engasgos: 1 });
    expect(reg.pos).toEqual({ quadros: 0, max_ms: 0, max_em: 0, engasgos: 0 });
  });

  it('enche a faixa pós-troca e para no limite; o preparo conta junto', () => {
    const m = new MedidorStreaming();
    const reg: Record<string, unknown> = {};
    m.troca(reg);
    m.quadro(16, false);
    m.quadro(70, false);
    for (let i = 2; i < QUADROS_POS_TROCA + 5; i++) m.quadro(16, true);
    expect(reg.pos).toEqual({ quadros: QUADROS_POS_TROCA, max_ms: 70, max_em: 2, engasgos: 1 });
    // O preparo que começou dentro da faixa pós-troca também é contado.
    const prox: Record<string, unknown> = {};
    m.troca(prox);
    expect(prox.preparo).toEqual({
      quadros: QUADROS_POS_TROCA + 3,
      max_ms: 16,
      max_em: 1,
      engasgos: 0,
    });
  });

  it('ignora o quadro da volta do segundo plano e intervalos inválidos', () => {
    const m = new MedidorStreaming();
    const reg: Record<string, unknown> = {};
    m.troca(reg);
    m.ignorarProximo();
    m.quadro(29000, false);
    m.quadro(Number.NaN, false);
    m.quadro(-1, false);
    m.quadro(RITMOS[60].perdidoMs, false); // no limiar não é engasgo
    expect(reg.pos).toEqual({ quadros: 1, max_ms: RITMOS[60].perdidoMs, max_em: 1, engasgos: 0 });
  });
});
