import { describe, expect, it } from 'vitest';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';

// Passo em UNIDADES de mundo (1 = 1 célula = 32 px) sobre a mesma colisão do
// jogo, `Mundo.limitarSegmento`: água, falésia e borda do mapa barram.
const PX = 32;
function andarNoMapa(mundo: Mundo, x: number, z: number, dx: number, dz: number) {
  if (![x, z, dx, dz].every(Number.isFinite)) return { x, z, bloqueado: true };
  const limitado = mundo.limitarSegmento({ x: x * PX, y: z * PX }, { x: (x + dx) * PX, y: (z + dz) * PX }, SUPERFICIE);
  const nx = limitado.x / PX;
  const nz = limitado.y / PX;
  return { x: nx, z: nz, bloqueado: Math.hypot(nx - (x + dx), nz - (z + dz)) > 1e-6 };
}

const TERRENOS: Terrenos = {
  '~': { altura: 0, andavel: false },
  ',': { altura: 1, andavel: true },
  '^': { altura: 2, andavel: true },
  '/': { altura: 1.5, andavel: true },
};

function mapa(celulas: string[], alturas?: number[][]): Mundo {
  return Mundo.criar({ celula_px: 32, celulas, alturas }, TERRENOS);
}

describe('passo do jogador no mapa (F5)', () => {
  it('anda no mesmo nível e é barrado pela água', () => {
    const m = mapa([',,~']);
    const a = andarNoMapa(m, 0.5, 0.5, 0.2, 0);
    expect(a.x).toBeCloseTo(0.7);
    expect(a.z).toBeCloseTo(0.5);
    expect(a.bloqueado).toBe(false);

    const b = andarNoMapa(m, 0.5, 0.5, 2.2, 0);
    expect(b.x).toBeLessThan(2);
    expect(b.bloqueado).toBe(true);
    expect(m.andavel({ x: Math.floor(b.x), y: 0 }, SUPERFICIE)).toBe(true);
  });

  it('não sobe falésia de 1 nível sem rampa/pulo', () => {
    const m = mapa([',^'], [[1, 3]]);
    const passo = andarNoMapa(m, 0.5, 0.5, 1.2, 0);
    expect(passo.x).toBeLessThan(1);
    expect(passo.bloqueado).toBe(true);
  });

  it('sobe pela rampa de 0,5 nível', () => {
    const m = mapa([',/^'], [[1, 1.5, 2]]);
    const passo = andarNoMapa(m, 0.5, 0.5, 1.5, 0);
    expect(passo.x).toBeCloseTo(2, 5);
    expect(passo.bloqueado).toBe(false);
    expect(m.altura({ x: Math.floor(passo.x), y: 0 })).toBeGreaterThan(1);
  });

  it('não sai do mapa e não anda se a posição for inválida', () => {
    const m = mapa([',,']);
    const fora = andarNoMapa(m, 1.5, 0.5, 2, 0);
    expect(fora.x).toBeLessThan(2);
    expect(fora.bloqueado).toBe(true);
    const nan = andarNoMapa(m, Number.NaN, 0, 1, 0);
    expect(nan.bloqueado).toBe(true);
  });
});
