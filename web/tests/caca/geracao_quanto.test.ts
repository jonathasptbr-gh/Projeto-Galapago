import { it, expect } from 'vitest';
import { frio } from './geracao_lib';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
const resumo = resumoDaFlora(floraDoJogo());
const T = 16;
const LUG: [number, number, number][] = [[42, -47, -1], [42, -33, -1], [42, -52, -1], [42, -59, -14]];
it('quanto', async () => {
  for (const [s, cx, cz] of LUG) {
    const par = [];
    for (const [dx, dz] of [[0, 0], [-4, -4]]) { const m = await frio(); par.push(m.preparo.prepararJanela((cx + dx) * T, (cz + dz) * T, s, [[cx, cz]], [], resumo, { estatico: true, gramaPorChunk: true })); }
    const [A, B] = par, ga = A.gramaChunks[0].lote as never as Record<string, unknown>, gb = B.gramaChunks[0].lote as never as Record<string, unknown>;
    const txt: string[] = [];
    const cmp = (n: string, a: unknown, b: unknown): void => {
      if (ArrayBuffer.isView(a) || (Array.isArray(a) && typeof a[0] === 'number')) { const p = a as never as number[], q = b as never as number[]; let mx = 0, k = 0; const l = Math.min(p.length, q.length); for (let i = 0; i < l; i++) { const d = Math.abs(p[i] - q[i]); if (d) k++; if (d > mx) mx = d; } if (k || p.length !== q.length) txt.push(`${n}: len ${p.length}/${q.length} difs ${k} max ${mx.toExponential(2)}`); return; }
      if (a instanceof Map) { for (const [k, w] of a) cmp(`${n}[${k}]`, w, (b as Map<unknown, unknown>).get(k)); return; }
      if (a && typeof a === 'object') { for (const k of Object.keys(a)) cmp(`${n}.${k}`, (a as never)[k], (b as never)?.[k]); return; }
      if (a !== b) txt.push(`${n}: ${String(a)}/${String(b)}`);
    };
    for (const k of Object.keys(ga)) cmp(k, ga[k], gb[k]);
    const rec = (n: string, get: (d: typeof A) => ArrayLike<number> | null | undefined): void => {
      const a = get(A), b = get(B); if (!a && !b) return; if (!a || !b) { txt.push(`${n}: só num (${a ? 'A' : 'B'})`); const c = (a ?? b)!; const w = Math.sqrt(c.length), f = w / 80, o = (a ? A : B).mapa.origem; let nz = 0; for (let j = 0; j < T * f; j++) for (let i = 0; i < T * f; i++) if (c[((cz * T - o[1]) * f + j) * w + (cx * T - o[0]) * f + i]) nz++; txt.push(`   não-zero no chunk ${nz}`); return; }
      const w = Math.sqrt(a.length), f = w / 80; let k = 0, mx = 0; const onde: string[] = [];
      for (let j = 0; j < T * f; j++) for (let i = 0; i < T * f; i++) { const v = (d: typeof A, c: ArrayLike<number>) => c[((cz * T - d.mapa.origem[1]) * f + j) * w + (cx * T - d.mapa.origem[0]) * f + i]; const p = v(A, a), q = v(B, b); if (p !== q) { k++; mx = Math.max(mx, Math.abs(p - q)); if (onde.length < 4) onde.push(`(${i / f},${j / f}):${p.toFixed(2)}/${q.toFixed(2)}`); } }
      if (k) txt.push(`${n}: difs ${k} max ${mx.toFixed(4)} ${onde.join(' ')}`);
    };
    rec('lama', (d) => d.estatico!.superficie!.lama); rec('piso', (d) => d.estatico!.superficie!.piso as never); rec('bolsao', (d) => d.estatico!.agua.bolsao); rec('serra', (d) => d.estatico!.serra); rec('frieza', (d) => d.estatico!.superficie!.frieza);
    console.log(`s${s} chunk ${cx},${cz}\n  ` + txt.slice(0, 14).join('\n  '));
  }
  expect(1).toBe(1);
}, 3600_000);
