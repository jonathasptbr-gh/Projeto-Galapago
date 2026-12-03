import { describe, expect, it } from 'vitest';
import { LIMITE_COORDENADA, SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { origemDaBusca, sementeDaBusca } from '../src/sim/mapa/semente';

describe('semente e origem da URL (F4)', () => {
  it('lê semente e seed; ausente/inválida cai na padrão', () => {
    expect(sementeDaBusca('')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca('?semente=42')).toBe(42);
    expect(sementeDaBusca('?seed=7')).toBe(7);
    expect(sementeDaBusca('?semente=0')).toBe(0);
    expect(sementeDaBusca('?semente=-1')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca('?semente=abc')).toBe(SEMENTE_MUNDO);
    expect(sementeDaBusca('?semente=2.5')).toBe(SEMENTE_MUNDO);
  });

  it('lê origem múltipla de 16 dentro do limite de coordenadas; resto é null', () => {
    expect(origemDaBusca('')).toBeNull();
    expect(origemDaBusca('?x=-80&z=-64')).toEqual([-80, -64]);
    expect(origemDaBusca('?x=0&z=0')).toEqual([0, 0]);
    expect(origemDaBusca('?x=1&z=0')).toBeNull();
    expect(origemDaBusca('?x=0')).toBeNull();
    // Sem borda (G1): longe da antiga borda de 1024 é aceito.
    expect(origemDaBusca('?x=9984&z=0')).toEqual([9984, 0]);
    expect(origemDaBusca(`?x=${LIMITE_COORDENADA}&z=0`)).toBeNull();
    const metade = LIMITE_COORDENADA;
    expect(origemDaBusca(`?x=${-metade}&z=${-metade}`)).toEqual([-metade, -metade]);
  });
});
