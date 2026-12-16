import { afterEach, describe, expect, it } from 'vitest';
import { AJUSTE_CACHE, REMENDOS_MAX } from '../src/sombra_cache';
import { aplicarTeto, proximoTeto, remendosDoTeto, rotuloTeto, tetoAtual, tetoInicial } from '../src/sombra_teto';

/** AC6b: o teto da sombra guardada (opção de teste do operador). */
describe('teto da sombra guardada', () => {
  afterEach(() => aplicarTeto(0));

  it('padrão sem teto; o endereço vence o guardado; valor estranho cai no padrão', () => {
    expect(tetoInicial('', null)).toBe(0);
    expect(tetoInicial('?tetoSombra=8', '32')).toBe(8);
    expect(tetoInicial('', '32')).toBe(32);
    expect(tetoInicial('?tetoSombra=7', null)).toBe(0);
    expect(tetoInicial('?tetoSombra=', '8')).toBe(8);
    expect(tetoInicial('?tetoSombra=abc', 'x')).toBe(0);
  });

  it('o teto de 8 quadros é o de antes (7 remendos); sem teto, remendos ilimitados', () => {
    expect(remendosDoTeto(8)).toBe(REMENDOS_MAX);
    expect(remendosDoTeto(32)).toBe(31);
    expect(remendosDoTeto(0)).toBe(Infinity);
    aplicarTeto(8);
    expect(AJUSTE_CACHE.remendosMax).toBe(7);
    expect(tetoAtual()).toBe(8);
    aplicarTeto(0);
    expect(tetoAtual()).toBe(0);
  });

  it('o botão: SEM → 8 → 32 → SEM', () => {
    expect([proximoTeto(0), proximoTeto(8), proximoTeto(32)]).toEqual([8, 32, 0]);
    expect([rotuloTeto(0), rotuloTeto(8), rotuloTeto(32)]).toEqual(['SEM', '8 QUADROS', '32 QUADROS']);
  });
});
