/** O mesmo chunk preparado por duas janelas é igual? Qual parte muda. MONT=1 liga a montanha. */
import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { prepararJanela } from '../src/sim/mapa/preparo';
import * as mm from '../src/sim/mapa/montanha';
import { floraDoJogo } from './apoio/flora';
const desvios = (a: any, b: any, onde: string, out: string[]): void => {
  if (out.length > 5 || Object.is(a, b)) return;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { out.push(`${onde}: ${String(a)} x ${String(b)}`); return; }
  if (ArrayBuffer.isView(a)) { const p = a as any, q = b as any; if (p.length !== q.length) { out.push(`${onde}.length ${p.length} x ${q.length}`); return; } let n = 0, ex = ''; for (let i = 0; i < p.length; i++) if (!Object.is(p[i], q[i])) { n++; ex ||= `[${i}] ${p[i]} x ${q[i]}`; } if (n) out.push(`${onde}: ${n}/${p.length} ${ex}`); return; }
  if (a instanceof Map) { desvios([...a], [...b], onde, out); return; }
  for (const k of Object.keys(a)) if (k !== 'ms') desvios(a[k], b[k], `${onde}.${k}`, out);
};
it('vizinha', () => {
  mm.MONTANHA.ligada = process.env.MONT === '1';
  const resumo = resumoDaFlora(floraDoJogo() as never);
  for (const [s, ox, oz] of [[42, -624, -128], [42, -864, -64], [7, 752, 640], [42, 320, 160], [6, -256, -48]]) {
    const a: any = prepararJanela(ox, oz, s, undefined, [], resumo), b: any = prepararJanela(ox + 32, oz, s, undefined, [], resumo);
    let n = 0, com = 0; const ex: string[] = [];
    a.margens.forEach((m: any, i: number) => { const j = b.margens.findIndex((q: any) => q.cx === m.cx && q.cz === m.cz); if (j < 0) return; com++; const o: string[] = [];
      desvios(m, b.margens[j], 'margem', o); desvios(a.floras[i], b.floras[j], 'flora', o); desvios(a.gramaChunks[i].lote, b.gramaChunks[j].lote, 'grama', o); if (o.length) { n++; if (ex.length < 3) ex.push(o.slice(0, 3).join(' ; ')); } });
    console.log(s, ox, oz, 'comuns', com, 'diferentes', n, ex.join('\n   '));
  }
  mm.MONTANHA.ligada = false; expect(1).toBe(1);
}, 600000);
