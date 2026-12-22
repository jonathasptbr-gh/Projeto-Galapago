import { describe, expect, it } from 'vitest';
import { Tempo, type CalendarioConfig } from '../src/sim/tempo';
import { Clima, type ClimaConfig } from '../src/sim/clima';
import { SALTOS_CALIBRACAO, linhasCalibracao, saltoParaProximaEstacao } from '../src/sim/calibracao';
import { calibracaoPedida } from '../src/calibracao_view';
import calendarioJson from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';

const cal = calendarioJson as unknown as CalendarioConfig;

describe('item 5 — painel de calibração (?calib=1)', () => {
  it('abre pelo link ou pela preferência guardada', () => {
    expect(calibracaoPedida('?calib=1', null)).toBe(true);
    expect(calibracaoPedida('?debug=1', '1')).toBe(true);
    expect(calibracaoPedida('', null)).toBe(false);
    expect(calibracaoPedida('?calib=0', '0')).toBe(false);
  });

  it('as linhas mostram data, semana, noite em minutos reais, clima e chão', () => {
    const t = new Tempo(cal);
    t.pularPara({ estacao: 3, diaDaEstacao: 15, hora: 22 });
    const e = t.estado();
    const c = new Clima(climaJson as unknown as ClimaConfig).atualizar(e);
    const linhas = linhasCalibracao(e, c, { neve: 0.5, umidade: 0.2, lama: 0 }, t.segundosReaisPorDia, 0.3, null);
    const texto = linhas.join('\n');
    expect(texto).toContain('dia 16/28 Inverno');
    expect(texto).toContain('sem. 3 (lua cheia)');
    expect(texto).toContain('22:00');
    // Inverno, meio do mês: ~13,5 h de noite em 24 → ~3,6 min reais.
    expect(texto).toMatch(/noite 3,[5-8] min reais/);
    expect(texto).toContain('[plano]');
    expect(texto).toContain('chão: neve 0.50');
    expect(texto).toContain('copa: neve 0.30');
  });

  it('os saltos levam ao mesmo instante da próxima estação e somam hora/dia/semana', () => {
    const t = new Tempo(cal);
    t.pularPara({ estacao: 0, diaDaEstacao: 10, hora: 7 });
    t.segundos = t.segundos + saltoParaProximaEstacao(t.estado());
    const e = t.estado();
    expect(e.estacao).toBe(1);
    expect(e.diaDaEstacao).toBe(10);
    expect(e.hora).toBeCloseTo(7, 6);
    t.segundos = t.segundos + SALTOS_CALIBRACAO.semana + SALTOS_CALIBRACAO.dia + SALTOS_CALIBRACAO.hora;
    expect(t.estado().diaDaEstacao).toBe(18);
    expect(t.estado().hora).toBeCloseTo(8, 6);
  });
});
