import { it, expect } from 'vitest'; import { lugarDaMontanha } from '../../src/sim/mapa/lugares_montanha';
it('l', () => { expect(1).toBe(1); for (const s of [42, 7, 2024, 17]) for (const n of ['pe', 'cachoeira', 'lago', 'meio', 'encosta', 'trilha']) { try { const p = (lugarDaMontanha as any)(s, n); if (p) console.log('L', s, n, p.x.toFixed(0), p.z.toFixed(0)); } catch {} } });
