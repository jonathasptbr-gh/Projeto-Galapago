import { describe, expect, it } from 'vitest';
import { aguaEm, distanciaALinha, esquecerBacias } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { hash2 } from '../src/sim/mapa/ruido';

/** A conta sem atalho: a menor distância a todos os trechos. */
function bruta(l: Float64Array, x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const ax = l[i], az = l[i + 1], sx = l[i + 2] - ax, sz = l[i + 3] - az, l2 = sx * sx + sz * sz;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / l2)) : 0;
    d = Math.min(d, Math.hypot(x - ax - sx * u, z - az - sz * u));
  }
  return d;
}

describe('atalhos da conta da água', () => {
  it('a distância à linha por blocos é a da conta inteira, número a número', () => {
    for (const n of [0, 1, 2, 3, 32, 33, 34, 200]) {
      const l = new Float64Array(n * 2);
      for (let i = 0, a = 0; i < n; i++) {
        a += 1.6 * (hash2(i, n, 7) - 0.5);
        l[i * 2] = i ? l[i * 2 - 2] + 0.5 * Math.cos(a) : 900;
        l[i * 2 + 1] = i ? l[i * 2 - 1] + 0.5 * Math.sin(a) : -700;
      }
      for (let k = 0; k < 400; k++) {
        const x = 900 + 90 * (hash2(k, n, 1) - 0.5), z = -700 + 90 * (hash2(k, n, 2) - 0.5);
        expect(distanciaALinha(l, x, z)).toBe(bruta(l, x, z));
      }
    }
  });

  it('o ponto fora da treliça não passa de um mundo a outro', () => {
    const pede = (semente: number): number => aguaEm(900.3, 900.7, semente, baseJogo).chao;
    const a = pede(42), b = pede(7);
    expect(b).not.toBe(a);
    expect(pede(42)).toBe(a);
  });

  it('esquecer as bacias esquece também o ponto fora da treliça', () => {
    const [x, z] = [900.3, 900.7];
    const jogo = aguaEm(x, z, 42, baseJogo).chao;
    esquecerBacias();
    expect(aguaEm(x, z, 42, () => 5).chao).not.toBe(jogo);
    esquecerBacias();
    expect(aguaEm(x, z, 42, baseJogo).chao).toBe(jogo);
  });
});
