import { beforeAll, it } from 'vitest';
import { prep, tronco, copa, pedra, medir, atras, log, G, LEVA, MAXIMO, ALI } from './zz_lib';
import { Rng } from '../src/sim/rng';
beforeAll(prep); const S = [17, 29, 41, 4, 7, 19, 23, 52];
it('obst', () => { const fim = Date.now() + 82000; for (const s of S) for (const tipo of ['dois', 'canto', 'paredao', 'ladeira', 'parede']) for (const g of [110, 130, -110, -130, 160]) { if (Date.now() > fim) return; const ex: any = {}; const l = tronco(s, [0.02, 0.06]); if (!l.corpo.golpes.arrasta) break; const o = l.corpo.olhar, em = l.aqui(), at = (d: number, q: number) => ({ x: em.x - o.x * d - o.y * q, z: em.z - o.y * d + o.x * q });
  if (tipo === 'dois') { const a = at(1.3, -0.4), b = at(1.3, 0.45); ex.arvores = [{ ...a, raio: 0.25, altura: 8 }]; ex.pedras = [{ tipo: 'pedra', ax: b.x, az: b.z, bx: b.x, bz: b.z, raio: 0.35, altura: 1.2 }]; }
  if (tipo === 'canto') ex.arvores = [...[0, 1, 2, 3, 4, 5].map((k) => ({ ...at(1.4, k * 0.5 - 1), raio: 0.3, altura: 8 })), ...[0, 1, 2, 3].map((k) => ({ ...at(1.4 - k * 0.5, 1.9), raio: 0.3, altura: 8 }))];
  if (tipo === 'parede') ex.arvores = Array.from({ length: 11 }, (_, k) => ({ ...at(1.2, (k - 5) * 0.5), raio: 0.3, altura: 8 }));
  if (tipo === 'paredao') ex.chao = (x: number, z: number) => ((x - em.x) * -o.x + (z - em.z) * -o.y > 1.3 ? 3 : 0);
  if (tipo === 'ladeira') ex.chao = (x: number, z: number) => ((x - 30) * -o.x + (z - 20) * -o.y) * 0.45;
  const p = tronco(s, [0.02, 0.06], ex); if (!p.corpo.golpes.arrasta) { log('obst', { s, tipo, nao: 1 }); continue; } const r = atras(p) + g / G; log('obst', { s, tipo, g, ...medir(p, () => r, 480, r) }); } }, 400000);
