import { it, expect } from 'vitest';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import { SELO_RELEVO } from '../../src/sim/mapa/edicao_relevo';
const resumo = resumoDaFlora(floraDoJogo());
const C: [number, number, number, 'cratera' | 'aterro', number, number][] = [[42, 158.24, -51.41, 'cratera', 8, -5], [42, 355.1, -164.66, 'cratera', 21, -10], [42, 338.08, -161.61, 'aterro', 22, -11], [7, -46.21, -235.75, 'cratera', -5, -15]];
it('quanto muda', () => {
  for (const [s, x, z, t, cx, cz] of C) {
    const ox = (Math.floor(x / 16) - 2) * 16, oz = (Math.floor(z / 16) - 2) * 16;
    const [A, A2, B] = [[], [], [{ x, z, ...SELO_RELEVO[t] }]].map((e) => prepararJanela(ox, oz, s, [[cx, cz]], e, resumo, { semGrama: true }).floras![0]);
    const txt: string[] = [];
    const cmp = (n: string, a: unknown, b: unknown): void => {
      if (ArrayBuffer.isView(a) || (Array.isArray(a) && typeof a[0] === 'number')) { const p = a as never as number[], q = (b ?? []) as never as number[]; let mx = 0, k = 0, first = -1; for (let i = 0; i < Math.min(p.length, q.length); i++) { const d = Math.abs(p[i] - q[i]); if (d) { k++; if (first < 0) first = i; } mx = Math.max(mx, d); } if (k || p.length !== q.length) txt.push(`${n}: len ${p.length}/${q.length} difs ${k} max ${mx.toExponential(2)} 1º ${first}`); return; }
      if (a instanceof Map) { for (const [k, w] of a) cmp(`${n}[${k}]`, w, (b as Map<unknown, unknown>).get(k)); return; }
      if (a && typeof a === 'object') { for (const k of Object.keys(a)) cmp(`${n}.${k}`, (a as never)[k], (b as never)?.[k]); return; }
      if (a !== b) txt.push(`${n}: ${String(a)}/${String(b)}`);
    };
    cmp('controle', A, A2); cmp('flora', A, B);
    console.log(s, x, z, t, cx, cz, '\n  ' + txt.slice(0, 12).join('\n  '));
  }
  expect(1).toBe(1);
}, 900_000);
