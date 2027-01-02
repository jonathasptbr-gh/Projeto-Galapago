import { beforeAll, it } from 'vitest';
import { prep, tronco, copa, pedra, medir, atras, log, G, LEVA, MAXIMO, ALI } from './zz_lib';
beforeAll(prep);
it('copa', () => { const fim = Date.now() + 86000; for (const s of [29, 41]) for (const parte of [0.92, 0.84, 0.76, 0.68]) for (const tr of ['Carvalho_1', 'Macieira_0', 'Betula_0']) for (const g of [60, 110, 150, 180, -110, -150]) { if (Date.now() > fim) return; const p = copa(s, LEVA * 1.2, [parte, parte + 0.08], 'Troncos_' + tr); if (!p.corpo.golpes.arrasta) { log('copaL', { s, parte, tr, nao: 1 }); break; } const r = atras(p) + g / G; log('copaL', { tr, s, parte, g, abre: (p.corpo.golpes.reboque as any)?.abre?.toFixed(2), ...medir(p, () => r, 600, r) }); } }, 400000);
