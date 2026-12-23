/** Onde o relevo muda entre as cópias, e se a grama muda fora da faixa do junco. MODO=grava|compara DIR=pasta */
import { writeFileSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
const J: [number, number, number][] = [[42, -256, -48], [6, -256, -48], [20261130, 320, 160], [77, -640, 480], [6, -32, -32], [6, -640, 480], [1, 320, 160], [77, -256, -48]];
it('dif', () => {
  expect(1).toBe(1);
  for (const [s, ox, oz] of J) {
    const d: any = prepararJanela(ox, oz, s, undefined, [], undefined, {});
    const base: Float32Array = d.mapa.relevo.base;
    const g = d.gramaChunks.map((q: any) => { const l = q.lote; return ['matrizesCartoes', 'matrizesTufos', 'matrizesFlores', 'matrizesBeira', 'tonsBeira', 'aguaBeira'].map((k) => Buffer.from(l[k]?.buffer ?? []).toString('base64')).join('|'); });
    const f = `${process.env.DIR}/${s}_${ox}_${oz}`;
    if (process.env.MODO === 'grava') { writeFileSync(f + '.bin', Buffer.from(base.buffer, base.byteOffset, base.byteLength)); writeFileSync(f + '.g', g.join('\n')); continue; }
    const b0 = readFileSync(f + '.bin'); const a = new Float32Array(b0.buffer.slice(b0.byteOffset, b0.byteOffset + b0.byteLength));
    const g0 = readFileSync(f + '.g', 'utf8').split('\n');
    const res = d.mapa.relevo.resolucao, nx = d.mapa.relevo.largura * res + 1;
    const bac = (baciasDescritasNaArea as any)(ox, oz, ox + 80, oz + 80, s) as any[];
    let n = 0, fora = 0, max = 0, ex = '';
    for (let i = 0; i < a.length; i++) if (a[i] !== base[i]) {
      n++; const x = d.mapa.relevo.origem[0] + (i % nx) / res, z = d.mapa.relevo.origem[1] + Math.floor(i / nx) / res;
      const dd = Math.abs(a[i] - base[i]); if (dd > max) { max = dd; ex = `${x},${z}: ${a[i].toFixed(2)} -> ${base[i].toFixed(2)}`; }
      if (!bac.some((b) => b.rios.some((r: any) => r.passagens.some((p: any) => x >= p.caixa[0] && x <= p.caixa[2] && z >= p.caixa[1] && z <= p.caixa[3])))) fora++;
    }
    console.log(s, ox, oz, 'alturas que mudam', n, 'fora das baixadas', fora, 'maior', max.toFixed(2), ex, '| chunks com grama/beira diferente', g.filter((q: string, i: number) => q !== g0[i]).length);
  }
}, 600000);
