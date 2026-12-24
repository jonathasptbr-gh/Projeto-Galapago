import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bancadasNaArea } from '../src/sim/mapa/bancadas_serra';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { sobreALaje } from '../src/sim/mapa/lajes_montanha';
import { SERRA_VIVA, coberturaDaSerra, serraEm } from '../src/sim/mapa/serra_viva';
import { moitaDoAbrigo, zonasDaSerra } from '../src/sim/mapa/serra_nova';
import { urzeDaCelula } from '../src/sim/urze';

const SEMENTES = [42, 7, 3, 11];
/** Um quadrado de 32 u todo de serra, perto da origem. */
function lugarDeSerra(s: number): [number, number] {
  for (let r = 0; r < 24; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = i * 32, z = j * 32;
    if ([[0, 0], [32, 0], [0, 32], [32, 32], [16, 16]].every(([a, b]) => serraEm(x + a, z + b, s) > 0.8)) return [x, z];
  }
  throw new Error(`sem serra na semente ${s}`);
}

describe('serra nova', () => {
  const antes = { ...SERRA_VIVA };
  beforeEach(() => { SERRA_VIVA.ligada = SERRA_VIVA.nova = true; });
  afterEach(() => { Object.assign(SERRA_VIVA, antes); });

  it('desligada, não há bancada', () => {
    SERRA_VIVA.nova = false;
    expect(bancadasNaArea(-200, -200, 200, 200, 42)).toEqual([]);
  });

  it.each(SEMENTES)('semente %i: chão vestido, urzal, abrigo e degraus que se sobem', (s) => {
    const [x0, z0] = lugarDeSerra(s);
    let nu = 0, urzal = 0, n = 0;
    for (let z = z0 + 0.5; z < z0 + 32; z++) for (let x = x0 + 0.5; x < x0 + 32; x++) {
      n++;
      if (coberturaDaSerra(x, z, s, 0).grama < 0.5) nu++;
      if (zonasDaSerra(x, z, s).urze > 0.5) urzal++;
    }
    expect(nu / n).toBeLessThan(0.02);
    expect(urzal / n).toBeGreaterThan(0.15);
    expect(urzal / n).toBeLessThan(0.7);
    const pedras = bancadasNaArea(x0, z0, x0 + 32, z0 + 32, s);
    expect(pedras.length).toBeGreaterThan(8);
    for (const l of pedras) {
      const face = l.a * l.x + l.b * l.z + l.c - alturaJogoEm(l.x, l.z, s);
      if (!l.barra) expect(face).toBeLessThan(2);
      expect(Math.min(...l.fundo)).toBeGreaterThan(0);
    }
    let urzes = 0, moitas = 0;
    for (let z = z0; z < z0 + 32; z++) for (let x = x0; x < x0 + 32; x++) {
      if (urzeDaCelula(x, z, 'montanha', s)) urzes++;
      if (moitaDoAbrigo(x, z, s)) moitas++;
    }
    console.log(s, x0, z0, { nu: nu / n, urzal: urzal / n, pedras: pedras.length, urzes, moitas });
    expect(urzes).toBeGreaterThan(100);
    expect(moitas).toBeGreaterThan(10);
  });

  it('a mesma pedra sai igual, seja qual for o retângulo que a pede', () => {
    for (const s of SEMENTES) {
      const [x0, z0] = lugarDeSerra(s), todas = bancadasNaArea(x0, z0, x0 + 32, z0 + 32, s);
      for (const l of todas.slice(0, 20)) expect(bancadasNaArea(l.x - 0.01, l.z - 0.01, l.x + 0.01, l.z + 0.01, s).some((q) => q.x === l.x && q.z === l.z && q.c === l.c)).toBe(true);
      expect(todas.every((l) => sobreALaje(l, l.x, l.z) || l.borda.length > 0)).toBe(true);
    }
  });
});
