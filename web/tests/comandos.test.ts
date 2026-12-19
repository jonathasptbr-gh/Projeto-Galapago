import { describe, expect, it } from 'vitest';
import { traduzir } from '../src/sim/comandos';

const mapa = { toque_duplo: 'pulo', segurar: 'correr' };

describe('gesto → comando', () => {
  it('traduz o toque duplo', () => {
    expect(traduzir({ gesto: 'toque_duplo' }, mapa)?.acao).toBe('pulo');
  });

  it('segurar e soltar', () => {
    expect(traduzir({ gesto: 'segurar_inicio' }, mapa)?.acao).toBe('correr');
    expect(traduzir({ gesto: 'segurar_fim' }, mapa)?.acao).toBe('soltar_segurar');
  });

  it('ignora gesto desconhecido e os que o main trata antes (toque, trajetória)', () => {
    expect(traduzir({ gesto: 'pinça' }, mapa)).toBeNull();
    expect(traduzir({ gesto: 'toque' }, mapa)).toBeNull();
    expect(traduzir({ gesto: 'trajetoria' }, mapa)).toBeNull();
    expect(traduzir({}, mapa)).toBeNull();
  });
});
