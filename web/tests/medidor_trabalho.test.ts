import { describe, expect, it } from 'vitest';
import { MedidorTrabalho } from '../src/medidor_trabalho';

describe('medidor de trabalho por quadro (fps sem o teto da tela)', () => {
  it('média, máximo e fps potencial da janela fechada', () => {
    const m = new MedidorTrabalho();
    expect(m.fpsPotencial).toBeNull();
    for (const ms of [4, 5, 6]) m.registrar(ms);
    m.fechar();
    expect(m.mediaMs).toBe(5);
    expect(m.maximoMs).toBe(6);
    expect(m.fpsPotencial).toBe(200);
    // Janela nova começa do zero; janela vazia não apaga a anterior.
    m.fechar();
    expect(m.mediaMs).toBe(5);
    m.registrar(10);
    m.fechar();
    expect(m.fpsPotencial).toBe(100);
    expect(m.maximoMs).toBe(10);
  });
});
