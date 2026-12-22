import { test } from 'vitest';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
test('pântanos', () => { for (const s of [42, 7, 1, 3]) { const L: string[] = []; let t = 0, n = 0; for (let x = -1200; x <= 1200; x += 12) for (let z = -1200; z <= 1200; z += 12) { const a = aguaFixaEm(x, z, s); if (!a) continue; n++; if ((a.turvo ?? 0) > .8) { t++; if ([[4, 0], [-4, 0], [0, 4], [0, -4]].every(([d, e]) => (aguaFixaEm(x + d, z + e, s)?.turvo ?? 0) > .8)) L.push(`${x},${z}`); } } console.log(s, 'água', n, 'turva', t, L.slice(0, 12).join(' | ')); } }, 100000);
