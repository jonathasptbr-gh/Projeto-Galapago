import { describe, expect, it } from 'vitest';
import {
  BORDA_ESPERA_CELULAS,
  direcaoPeloMovimento,
  LIMIAR_TAREFA_MS,
  MARGEM_SHIFT,
  PREFETCH_DISCORDANCIA_QUADROS,
  PREFETCH_DISTANCIA,
  PREFETCH_FOLGA,
  PREFETCH_ORCAMENTO_MS,
  PREFETCH_VIGIA_MS,
  PX_CELULA,
  linhaPainelStreaming,
  naBordaDaMundo,
  relatorioStreaming,
} from '../src/streaming_comum';
import { ALTURA_JANELA, LARGURA_JANELA } from '../src/sim/mapa/campo';

/** Os limiares e as funções puras do streaming (`streaming_comum`). */
describe('streaming — números e borda', () => {
  it('os limiares são os de sempre', () => {
    expect(PX_CELULA).toBe(32);
    expect(MARGEM_SHIFT).toBe(24);
    expect(PREFETCH_DISTANCIA).toBe(40);
    expect(PREFETCH_FOLGA).toBe(4);
    expect(PREFETCH_ORCAMENTO_MS).toBe(5);
    expect(PREFETCH_DISCORDANCIA_QUADROS).toBe(60);
    expect(PREFETCH_VIGIA_MS).toBe(15000);
    expect(BORDA_ESPERA_CELULAS).toBe(2);
    expect(LIMIAR_TAREFA_MS).toBe(20);
  });

  it('naBordaDaMundo: só a 2 células (ou menos) da borda', () => {
    const b = BORDA_ESPERA_CELULAS;
    expect(naBordaDaMundo(40, 40)).toBe(false);
    expect(naBordaDaMundo(b, 40)).toBe(true);
    expect(naBordaDaMundo(b + 0.01, 40)).toBe(false);
    expect(naBordaDaMundo(40, b)).toBe(true);
    expect(naBordaDaMundo(LARGURA_JANELA - b, 40)).toBe(true);
    expect(naBordaDaMundo(LARGURA_JANELA - b - 0.01, 40)).toBe(false);
    expect(naBordaDaMundo(40, ALTURA_JANELA - b)).toBe(true);
  });

  it('relatório e painel sem coordenador são os valores iniciais', () => {
    const r = relatorioStreaming(null);
    expect(Object.keys(r)).toEqual([
      'ultimo_shift_ms',
      'deslocamentos',
      'adiamentos',
      'pendente',
      'pref',
    ]);
    expect(r).toEqual({
      ultimo_shift_ms: 0,
      deslocamentos: 0,
      adiamentos: 0,
      pendente: null,
      pref: null,
    });
    expect(linhaPainelStreaming(null)).toBe('shift 0.0ms  n 0  pref —');
  });

  it('direcaoPeloMovimento: eixo além do disparo ou parado não conta', () => {
    expect(direcaoPeloMovimento({ x: 1, z: 0.001 }, 50, 60, 16)).toEqual({ x: 1, z: 0 });
    expect(direcaoPeloMovimento({ x: 1, z: 1 }, 50, 60, 16)).toEqual({ x: 0, z: 1 });
    // z já além do disparo (borda do mundo): fica o x.
    expect(direcaoPeloMovimento({ x: 1, z: 1 }, 50, 70, 16)).toEqual({ x: 1, z: 0 });
    // Nenhum eixo com tempo: devolve como veio.
    expect(direcaoPeloMovimento({ x: 0, z: 0 }, 50, 60, 16)).toEqual({ x: 0, z: 0 });
  });
});
