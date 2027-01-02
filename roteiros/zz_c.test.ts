import { beforeAll, it } from 'vitest';
import { prep, tronco, copa, pedra, medir, atras, log, G, LEVA, MAXIMO, ALI } from './zz_lib';
import { Rng } from '../src/sim/rng';
beforeAll(prep); const S = [17, 29, 41, 4, 7, 19, 23, 52];
const rel = (x: number, y: number, r: number) => Math.round((((Math.atan2(y, x) - r) * G) % 360 + 540) % 360 - 180);
it('parede', () => { const fim = Date.now() + 85000; for (const s of [17, 41, 23, 29, 52, 61, 73, 88]) for (const dist of [1.0, 1.2, 1.5, 1.9]) { const l = tronco(s, [0.02, 0.06]); if (!l.corpo.golpes.arrasta) break; const o = l.corpo.olhar, em = l.aqui(), pa = Array.from({ length: 11 }, (_, k) => { const q = k - 5; return { x: em.x - o.x * dist - o.y * q * 0.5, z: em.z - o.y * dist + o.x * q * 0.5, raio: 0.3, altura: 8 }; });
  for (const g of [90, 110, 130, 150, 180, -150, -130, -110, -90]) { if (Date.now() > fim) return; const p = tronco(s, [0.02, 0.06], { arvores: pa }); if (!p.corpo.golpes.arrasta) break; const r = atras(p) + g / G; log('parede', { s, dist, g, ...medir(p, () => r, 480, r) }); } } }, 400000);
