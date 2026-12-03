import { describe, expect, it } from 'vitest';
import {
  criarCampoNiveis, alturaEm, normalEm, normalDoVertice, inclinacaoEm,
  chaoDaCelula, amostrarSegmento,
} from '../src/sim/niveis';

describe('campo de níveis — unidades e interpolação triangular', () => {
  it('plano inclinado tem altura, normal e inclinação analíticas', () => {
    const c = criarCampoNiveis([-16, -32], 16, 16, 2, (x, z) => 0.25 * x - 0.5 * z + 2);
    for (const [x, z] of [[-16, -32], [0, -16], [-15.8, -30.9], [-8.1, -20.3]]) {
      expect(alturaEm(c, x, z)).toBeCloseTo(0.25 * x - 0.5 * z + 2, 10);
      const n = normalEm(c, x, z), len = Math.hypot(0.25, 1, 0.5);
      expect(n.x).toBeCloseTo(-0.25 / len, 12);
      expect(n.z).toBeCloseTo(0.5 / len, 12);
      expect(inclinacaoEm(c, x, z)).toBeCloseTo(Math.atan(Math.hypot(0.25, 0.5)) * 180 / Math.PI, 12);
    }
    expect(normalDoVertice(c, 0, 0)).toEqual(normalDoVertice(c, 32, 32));
  });

  it('sela não plana distingue triângulos de bilinear; diagonal não abre fenda', () => {
    const c = criarCampoNiveis([0, 0], 1, 1, 1, (x, z) => x * z);
    expect(alturaEm(c, 0.75, 0.25)).toBe(0.25); // bilinear daria 0,1875
    expect(alturaEm(c, 0.25, 0.75)).toBe(0.25);
    expect(alturaEm(c, 0.5, 0.5)).toBe(0.5);
    expect(normalEm(c, 0.75, 0.25).x).toBeCloseTo(0, 12);
    expect(normalEm(c, 0.25, 0.75).z).toBeCloseTo(0, 12);
    expect(chaoDaCelula(c, 0, 0, 'min')).toBe(0);
    expect(chaoDaCelula(c, 0, 0, 'max')).toBe(1);
    expect(chaoDaCelula(c, 0, 0, 'media')).toBeCloseTo(1 / 3, 12);
  });

  it('consulta média integra os subtriângulos; alturas negativas são válidas', () => {
    const c = criarCampoNiveis([-2, -2], 2, 2, 2, (x, z) => x + z);
    expect(chaoDaCelula(c, -2, -2, 'media')).toBe(-3);
    expect(chaoDaCelula(c, -2, -2, 'min')).toBe(-4);
    expect(chaoDaCelula(c, -2, -2, 'max')).toBe(-2);
  });

  it('inclinação rápida = a da normal geométrica do mesmo triângulo', () => {
    const c = criarCampoNiveis([-3, 2], 4, 4, 2, (x, z) => Math.sin(x * 1.7) * 0.8 + Math.cos(z * 2.3) * 0.6 + x * z * 0.05);
    for (let i = 0; i < 300; i++) {
      const x = -3 + ((i * 0.6180339) % 1) * 4;
      const z = 2 + ((i * 0.4142135) % 1) * 4;
      const n = normalEm(c, x, z);
      expect(inclinacaoEm(c, x, z)).toBeCloseTo((Math.atan2(Math.hypot(n.x, n.z), n.y) * 180) / Math.PI, 9);
    }
  });

  it('perfil inclui extremos, ponto parado e espaçamento máximo', () => {
    const c = criarCampoNiveis([0, 0], 2, 2, 2, (x, z) => x + z);
    const p = amostrarSegmento(c, [0, 0], [1, 1], 0.25);
    expect(p[0]).toEqual({ x: 0, z: 0, altura: 0 });
    expect(p.at(-1)).toEqual({ x: 1, z: 1, altura: 2 });
    for (let i = 1; i < p.length; i++) expect(Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z)).toBeLessThanOrEqual(0.25);
    expect(amostrarSegmento(c, [0, 0], [0, 0])).toHaveLength(1);
  });

  it('recusa fora/NaN/infinito e orçamentos inválidos em vez de esconder com clamp', () => {
    const c = criarCampoNiveis([0, 0], 1, 1, 2, () => 0);
    for (const x of [-0.01, 1.01, NaN, Infinity]) expect(() => alturaEm(c, x, 0)).toThrow();
    expect(() => chaoDaCelula(c, 1, 0, 'media')).toThrow();
    expect(() => chaoDaCelula(c, 0.5, 0, 'media')).toThrow();
    for (const r of [0, 5, 1.5, NaN]) expect(() => criarCampoNiveis([0, 0], 1, 1, r, () => 0)).toThrow();
    expect(() => criarCampoNiveis([0, 0], 1, 1, 2, () => NaN)).toThrow();
    expect(() => criarCampoNiveis([0, 0], 1, 1, 2, () => 1e100)).toThrow();
    expect(() => criarCampoNiveis([0, 0], 1024, 1024, 4, () => 0)).toThrow();
    expect(() => amostrarSegmento(c, [0, 0], [1, 1], 0)).toThrow();
    expect(() => amostrarSegmento(c, [0, 0], [1, 1], 1e-10)).toThrow();
  });
});
