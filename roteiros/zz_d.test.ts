import { beforeAll, it } from 'vitest';
import { prep, tronco, copa, pedra, medir, atras, log, G, LEVA, MAXIMO, ALI } from './zz_lib';
import { Rng } from '../src/sim/rng';
beforeAll(prep); const S = [17, 29, 41, 4, 7, 19, 23, 52];
it('rota', () => { const fim = Date.now() + 80000; for (const parte of [[0.02, 0.06], [0.2, 0.3]] as const) for (const s of S) for (const forma of ['reta', 'L', 'U', 'S']) for (const g of [60, 120, 180, -120]) { if (Date.now() > fim) return; const p = tronco(s, parte); if (!p.corpo.golpes.arrasta) break; const r0 = atras(p); for (let i = 0; i < 40; i++) p.quadro(r0 + 0.5); const r = atras(p) + g / G, d = { ...p.corpo.pos }, pt = (a: number, b: number) => ({ x: d.x + 32 * (a * Math.cos(r) - b * Math.sin(r)), y: d.y + 32 * (a * Math.sin(r) + b * Math.cos(r)) });
  const rel = forma === 'reta' ? [[0, 0], [5, 0]] : forma === 'L' ? [[0, 0], [3, 0], [3.3, 0.3], [3.3, 3.5]] : forma === 'U' ? [[0, 0], [3, 0], [3.7, 0.4], [4, 1], [3.7, 1.6], [3, 2], [0, 2]] : [[0, 0], [1.5, 0.8], [3, 0], [4.5, -0.8], [6, 0]];
  const pts = rel.map(([a, b]) => pt(a, b)), ult = pts[pts.length - 1], pen = pts[pts.length - 2], fr = Math.atan2(ult.y - pen.y, ult.x - pen.x); p.m.comandos.seguir(pts); let fora = 0;
  const dl = (q: any) => Math.min(...pts.slice(1).map((b, k) => { const a = pts[k], ux = b.x - a.x, uy = b.y - a.y, t = Math.max(0, Math.min(1, ((q.x - a.x) * ux + (q.y - a.y) * uy) / (ux * ux + uy * uy))); return Math.hypot(a.x + ux * t - q.x, a.y + uy * t - q.y) / 32; }));
  const m = medir(p, () => { fora = Math.max(fora, dl(p.corpo.pos)); return null; }, 900, fr); log('rota', { parte: parte[0], s, forma, g, ...m, fora: +fora.toFixed(2), falta: +(Math.hypot(p.corpo.pos.x - ult.x, p.corpo.pos.y - ult.y) / 32).toFixed(2) }); } }, 400000);
