/** Assinatura do mundo gerado por janela (MONTANHA desligada), para comparar entre cópias. SAIDA=arquivo json. */
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { floraDoJogo } from './apoio/flora';
const h = (v: unknown): string => {
  const c = createHash('sha1');
  const rec = (x: any): void => {
    if (x === null || typeof x !== 'object') { c.update(String(x) + '|'); return; }
    if (ArrayBuffer.isView(x)) { c.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)); return; }
    if (x instanceof Map) { for (const [k, w] of x) { rec(k); rec(w); } return; }
    if (Array.isArray(x)) { c.update('['); x.forEach(rec); return; }
    for (const k of Object.keys(x).sort()) { c.update(k); rec(x[k]); }
  };
  rec(v); return c.digest('hex').slice(0, 10);
};
it('assina', () => {
  const resumo = resumoDaFlora(floraDoJogo() as never);
  const out: Record<string, Record<string, string>> = {};
  for (const s of [42, 6, 1, 20261130, 77]) for (const [ox, oz] of [[-32, -32], [-256, -48], [320, 160], [-640, 480]]) {
    const d: any = prepararJanela(ox, oz, s, undefined, [], resumo, {});
    const f = d.floras as any[];
    out[`${s}@${ox},${oz}`] = {
      relevo: h(d.mapa.relevo), alturas: h(d.mapa.alturas), arvores: h(d.vegetacao.arvores), grama: h(d.gramaChunks.map((g: any) => g.lote)),
      margens: h(d.margens), flora: h(f.map((x) => x.flora)), colis: h(f.map((x) => x.colisores)), abrigos: h(f.map((x) => x.abrigos)), nplantas: String(f.reduce((a, x) => a + x.flora.matrizes.length / 16, 0)),
    };
  }
  expect(Object.keys(out).length).toBe(20);
  writeFileSync(process.env.SAIDA!, JSON.stringify(out, null, 1));
}, 600000);
