import { describe, expect, it } from 'vitest';
import { MAP } from '../src/types';
import { dentroDoPoligono, gerarMalha, SEMENTE_MALHA } from '../src/sim/malha';

/** Área com sinal (shoelace). */
function area(pontos: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    const q = pontos[(i + 1) % pontos.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

describe('malha de polígonos da clareira', () => {
  const malha = gerarMalha(MAP.W, MAP.H, [MAP.X0, MAP.Z0], 1.25);

  it('cobre o mapa com polígonos de 3 a 6 lados', () => {
    expect(malha.poligonos.length).toBeGreaterThan(1000);
    const lados: Record<number, number> = { 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const p of malha.poligonos) {
      expect(p.lados).toBeGreaterThanOrEqual(3);
      expect(p.lados).toBeLessThanOrEqual(6);
      lados[p.lados] = (lados[p.lados] ?? 0) + 1;
    }
    console.log('lados', lados, 'total', malha.poligonos.length);
    // Há variedade de verdade: pelo menos três contagens de lados não-zero.
    expect(Object.values(lados).filter((n) => n > 0).length).toBeGreaterThanOrEqual(3);
  });

  it('a soma das áreas é a área do mapa (sem buraco nem sobreposição)', () => {
    let soma = 0;
    for (const p of malha.poligonos) soma += Math.abs(area(p.pontos));
    expect(soma).toBeCloseTo(MAP.W * MAP.H, 1);
    // Cada ponto de amostra cai em exatamente um polígono.
    let dentro = 0;
    let fora = 0;
    let duplo = 0;
    for (let iz = 0; iz < 30; iz++) {
      for (let ix = 0; ix < 30; ix++) {
        const x = MAP.X0 + ((ix + 0.5) / 30) * MAP.W;
        const z = MAP.Z0 + ((iz + 0.5) / 30) * MAP.H;
        const n = malha.poligonos.filter((p) => dentroDoPoligono(p, x, z)).length;
        if (n === 1) dentro++;
        else if (n === 0) fora++;
        else duplo++;
      }
    }
    expect(duplo).toBe(0);
    expect(fora).toBe(0);
    expect(dentro).toBe(900);
  });

  it('centro e caixa são coerentes e o centro cai dentro da célula', () => {
    for (const p of malha.poligonos) {
      expect(dentroDoPoligono(p, p.centro[0], p.centro[1])).toBe(true);
      const [x0, z0, x1, z1] = p.caixa;
      expect(x1).toBeGreaterThan(x0);
      expect(z1).toBeGreaterThan(z0);
      for (const [x, z] of p.pontos) {
        expect(x).toBeGreaterThanOrEqual(x0 - 1e-6);
        expect(x).toBeLessThanOrEqual(x1 + 1e-6);
        expect(z).toBeGreaterThanOrEqual(z0 - 1e-6);
        expect(z).toBeLessThanOrEqual(z1 + 1e-6);
      }
    }
  });

  it('é determinística: a mesma semente dá a mesma malha', () => {
    const outra = gerarMalha(MAP.W, MAP.H, [MAP.X0, MAP.Z0], 1.25);
    expect(outra.poligonos.length).toBe(malha.poligonos.length);
    for (let i = 0; i < malha.poligonos.length; i++) {
      expect(outra.poligonos[i].pontos).toEqual(malha.poligonos[i].pontos);
    }
    expect(SEMENTE_MALHA).toBe(20261201);
  });

  it('o espaçamento muda o tamanho das células, não a cobertura', () => {
    const fina = gerarMalha(12, 10, [0, 0], 0.9);
    const grossa = gerarMalha(12, 10, [0, 0], 2.0);
    expect(fina.poligonos.length).toBeGreaterThan(grossa.poligonos.length);
    for (const m of [fina, grossa]) {
      let soma = 0;
      for (const p of m.poligonos) soma += Math.abs(area(p.pontos));
      expect(soma).toBeCloseTo(120, 0);
      for (const p of m.poligonos) {
        expect(p.lados).toBeGreaterThanOrEqual(3);
        expect(p.lados).toBeLessThanOrEqual(6);
      }
    }
  });
});
