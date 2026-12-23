// Censo e custo da janela: ANTES (cópia em ANTES=<cópia>/web) × esta cópia, no mesmo processo e alternados. Copiar para web/tests/revisao_plantas_censo.test.ts.
import { it, expect } from 'vitest';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { floraDoJogo } from './apoio/flora';
import * as novo from '../src/sim/mapa/preparo';
import { PASSO_FRUTO, ESPECIES_FRUTO } from '../src/sim/frutos';
import { abrigoDePlantasEm } from '../src/sim/mapa/mancha_contato';
import { crescerDaGramaNaArea } from '../src/sim/mapa/grama_chunk';

const ANTES = process.env.ANTES!;
const J: [number, number, number][] = [[42, 0, 0], [42, 96, 144], [7, 48, 48], [1234, -64, 32], [99, 160, -96], [2024, 320, 320], [5, -320, 160], [9001, 0, 480]];
it('censo e custo', async () => {
  const velho = await import(/* @vite-ignore */ `${ANTES}/src/sim/mapa/preparo.ts`) as typeof novo;
  const asset = floraDoJogo(), R = resumoDaFlora(asset);
  for (const nome of Object.keys(asset.meshes)) if (/^Troncos_(?!caidos)/.test(nome)) {
    const c = asset.meshes[nome].c as any; let mx = 0;
    if (c && typeof c !== 'string') { const esc = c instanceof Uint8Array ? 1 / 255 : 1; for (let i = 0; i + 2 < c.length; i += 3) mx = Math.max(mx, Math.min(c[i], c[i + 1], c[i + 2]) * esc); }
    console.log('tronco', nome, 'menor canal máx', mx, typeof c, (c as any)?.constructor?.name);
  }
  const T = [{}, {}] as Record<string, number>[], frut = [new Set<string>(), new Set<string>()], moi = [new Set<string>(), new Set<string>()], cpu = [0, 0];
  for (const [s, x, z] of J) {
    const ox = Math.floor(x / 16) * 16, oz = Math.floor(z / 16) * 16;
    for (const q of [0, 1]) {
      const m = (k: string, n = 1): void => { T[q][k] = (T[q][k] ?? 0) + n; };
      const P = q ? novo : velho;
      const d = P.prepararJanela(ox, oz, s, P.chunksDaJanela(ox, oz), [], R);
      for (const f of d.floras!) {
        for (const g of f.flora.grupos) {
          const n = g.quantidade, tri = R.meshes[g.malha]?.tri ?? 0;
          m(`n ${g.malha.replace(/_\d+$/, '')}`, n); m('= grupos'); m('= instancias', n); m('= tris', n * tri); if (g.sombra) { m('= grupos sombra'); m('= tris sombra', n * tri); }
        }
        for (const a of f.abrigos!) { m(`abrigo ${a.especie}`); if (a.especie === 'moita_beira') moi[q].add(`${s} ${a.x} ${a.z} ${a.raio}`); if (a.raio < 0.35) m('abrigo raio<0,35'); }
        if (f.sombraMoitas) { m('= sombraMoitas tris', q ? f.sombraMoitas.length / 5 / 2 : f.sombraMoitas.length / 9); m('= sombraMoitas malhas'); m('= sombraMoitas KB', f.sombraMoitas.byteLength / 1024); }
        for (let i = 0; i < 32; i++) for (let k = 0; k < 32; k++) if (abrigoDePlantasEm(f.abrigos!, f.cx * 16 + i / 2 + .25, f.cz * 16 + k / 2 + .25) >= .5) m('= area abrigo u2', .25);
        const p = f.flora.frutos;
        for (let o = 0; o + PASSO_FRUTO <= p.length; o += PASSO_FRUTO) { m(`fruto ${ESPECIES_FRUTO[p[o + 10]]}`); frut[q].add(`${s} ${ESPECIES_FRUTO[p[o + 10]]} ${p[o + 11]} ${p[o].toFixed(2)} ${p[o + 2].toFixed(2)}`); }
        m('colisores', f.colisores.length);
      }
      for (const g of d.gramaChunks) for (const k of ['cartoes', 'tufos', 'flores', 'beira'] as const) m(`grama ${k}`, g.lote[k]);
      if (q) for (let i = 0; i < 80; i += 1) for (let k = 0; k < 80; k += 1) {
        const a = (area(s, ox + i, oz + k));
        m('area total'); if (a > 1.05) m('area grama > 1,05'); if (a > 2) m('area grama > 2');
      }
    }
  }
  const k = [...new Set([...Object.keys(T[0]), ...Object.keys(T[1])])].sort();
  console.log(k.map((c) => `${c.padEnd(34)} ${Math.round(T[0][c] ?? 0)} -> ${Math.round(T[1][c] ?? 0)}  x${((T[1][c] ?? 0) / (T[0][c] || 1)).toFixed(2)}`).join('\n'));
  const some = (a: Set<string>, b: Set<string>): string[] => [...a].filter((v) => !b.has(v));
  console.log('moitas de esconder: some', some(moi[0], moi[1]).length, 'nascem', some(moi[1], moi[0]).length, 'de', moi[0].size);
  const sf = some(frut[0], frut[1]); const por: Record<string, number> = {}; for (const v of sf) { const e = v.split(' ')[1]; por[e] = (por[e] ?? 0) + 1; }
  console.log('frutos antigos que somem', sf.length, 'de', frut[0].size, JSON.stringify(por));
  // custo: CPU, alternado, depois de aquecido
  const G = 4;
  for (let r = 0; r < G; r++) for (const [s, x, z] of J.slice(0, 4)) for (const q of r % 2 ? [1, 0] : [0, 1]) {
    const P = q ? novo : velho, dx = 1600 * (r + 1); const ox = Math.floor(x / 16) * 16 + dx, oz = Math.floor(z / 16) * 16;
    const c = process.cpuUsage(); P.prepararJanela(ox, oz, s, P.chunksDaJanela(ox, oz), [], R); const u = process.cpuUsage(c); if (r > 0) cpu[q] += (u.user + u.system) / 1000;
  }
  console.log('CPU por janela inteira (ms): antes', (cpu[0] / 12).toFixed(0), 'depois', (cpu[1] / 12).toFixed(0));
  expect(1).toBe(1);
});
const areas = new Map<string, ReturnType<typeof crescerDaGramaNaArea>>();
function area(s: number, x: number, z: number): number {
  const x0 = Math.floor(x / 32) * 32, z0 = Math.floor(z / 32) * 32, c = `${s},${x0},${z0}`;
  if (!areas.has(c)) areas.set(c, crescerDaGramaNaArea(x0, z0, 32, 32, s));
  return areas.get(c)!.crescer(x + .5, z + .5);
}
