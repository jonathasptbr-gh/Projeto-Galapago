import { serraEm } from '../../src/sim/mapa/serra';

/** Um quadrado de 32 u todo de serra, perto da origem. */
export function lugarDeSerra(s: number): [number, number] {
  for (let r = 0; r < 24; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = i * 32, z = j * 32;
    if ([[0, 0], [32, 0], [0, 32], [32, 32], [16, 16]].every(([a, b]) => serraEm(x + a, z + b, s) > 0.8)) return [x, z];
  }
  throw new Error(`sem serra na semente ${s}`);
}
