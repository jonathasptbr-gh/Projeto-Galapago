import { beforeAll, it } from 'vitest';
import { prep, tronco, copa, pedra, medir, atras, log, G, LEVA, MAXIMO } from './zz_lib';
beforeAll(prep);
const S = [4, 7, 17, 29, 41];
it('reto', () => { for (const parte of [[0.02, 0.06], [0.2, 0.3], [0.94, 0.98], [0.4, 0.6]] as const) for (const s of S) for (let g = -165; g <= 180; g += 30) { const p = tronco(s, parte); if (!p.corpo.golpes.arrasta) { log('reto', { parte: parte[0], s, nao: 1 }); break; } const r = atras(p) + g / G; log('reto', { parte: parte[0], s, g, ...medir(p, () => r, 480, r) }); } }, 3000000);
