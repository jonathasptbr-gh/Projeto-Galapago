import { describe, expect, it } from 'vitest';
import { traduzir } from '../src/sim/comandos';

const mapa = { toque: 'tiro', toque_duplo: 'pulo', trajetoria: 'mover', segurar: 'correr' };

describe('gesto → comando', () => {
  it('traduz toque, duplo e trajetória', () => {
    expect(traduzir({ gesto: 'toque' }, mapa)?.acao).toBe('tiro');
    expect(traduzir({ gesto: 'toque_duplo' }, mapa)?.acao).toBe('pulo');
    expect(traduzir({ gesto: 'trajetoria' }, mapa)?.acao).toBe('mover');
  });

  it('segurar e soltar', () => {
    expect(traduzir({ gesto: 'segurar_inicio' }, mapa)?.acao).toBe('correr');
    expect(traduzir({ gesto: 'segurar_fim' }, mapa)?.acao).toBe('soltar_segurar');
  });

  it('ignora gesto desconhecido', () => {
    expect(traduzir({ gesto: 'pinça' }, mapa)).toBeNull();
    expect(traduzir({}, mapa)).toBeNull();
  });
});
