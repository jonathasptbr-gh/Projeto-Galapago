import { describe, expect, it } from 'vitest';
import { alturaEm } from '../src/sim/niveis';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaRelevo } from '../src/relevo_diagnostico_view';

describe('prévia T1 — malha sem WebGL', () => {
  it('33×33 vértices, 2.048 triângulos virados para cima e iguais à consulta da sim', () => {
    const c = gerarChunkRelevo(3, -2, 20261130, 'morros');
    const geo = geometriaRelevo(c);
    const pos = geo.getAttribute('position');
    const idx = geo.getIndex()!;
    expect(pos.count).toBe(33 * 33);
    expect(idx.count / 3).toBe(2048);
    expect(geo.getAttribute('pesosBioma').count).toBe(33 * 33);
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, d] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      const ax = pos.getX(a), az = pos.getZ(a);
      const ux = pos.getX(b) - ax, uz = pos.getZ(b) - az;
      const vx = pos.getX(d) - ax, vz = pos.getZ(d) - az;
      // normal = u × v; y > 0 ⇒ face para cima (a ordem CCW vista de cima)
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
      // centróide do triângulo da malha = altura da sim no mesmo ponto
      const cx = (ax + pos.getX(b) + pos.getX(d)) / 3;
      const cz = (az + pos.getZ(b) + pos.getZ(d)) / 3;
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(d)) / 3;
      expect(alturaEm(c.campo, c.campo.origem[0] + cx, c.campo.origem[1] + cz)).toBeCloseTo(cy, 5);
    }
    geo.dispose();
  });
});
