/** MONTANHA ligada: do zero × com a memória do Worker (outra ordem, janelas vizinhas antes) × com as bacias do Worker instaladas × chunk a chunk; e ligar/desligar não contamina. */
import { afterEach, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { novaMemoriaJanela } from '../src/sim/mapa/janela';
import { esquecerBacias, instalarBacias } from '../src/sim/mapa/hidrografia';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { SELO_RELEVO } from '../src/sim/mapa/edicao_relevo';
import { floraDoJogo } from './apoio/flora';
afterEach(() => { MONTANHA.ligada = false; });
const h = (v: unknown): string => {
  const c = createHash('sha1');
  const rec = (x: any): void => {
    if (x === null || typeof x !== 'object') { c.update(String(x) + '|'); return; }
    if (ArrayBuffer.isView(x)) { c.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)); return; }
    if (x instanceof Map) { for (const [k, w] of x) { rec(k); rec(w); } return; }
    if (Array.isArray(x)) { c.update('['); x.forEach(rec); return; }
    for (const k of Object.keys(x).sort()) if (k !== 'ms') { c.update(k); rec(x[k]); }
  };
  rec(v); return c.digest('hex').slice(0, 8);
};
const assina = (d: any): string => [d.mapa, d.vegetacao, d.margens, d.floras, d.gramaChunks].map(h).join(' ');
const porChunk = (d: any): Map<string, string> => new Map(d.margens.map((m: any, i: number) => [`${m.cx},${m.cz}`, h([m, d.floras[i], d.gramaChunks[i].lote])]));
it.each([42, 12, 7])('semente %i', (s) => {
  const resumoOff = resumoDaFlora(floraDoJogo() as never);
  const off0 = assina(prepararJanela(-32, -32, s, undefined, [], resumoOff));
  MONTANHA.ligada = true;
  const resumo = resumoDaFlora(floraDoJogo() as never);
  const m = primeiraMontanha(s);
  const arr = (v: number): number => Math.floor(v / 16) * 16;
  for (const [ax, az] of [[-40, -40], [200, -100], [-300, 120]]) {
    const ox = arr(m.x + ax), oz = arr(m.z + az);
    const ed = [{ x: ox + 40.5, z: oz + 40.5, ...SELO_RELEVO.cratera }];
    esquecerBacias();
    const zero = prepararJanela(ox, oz, s, undefined, ed, resumo, { estatico: true });
    const a0 = assina(zero);
    // o Worker que já andou pelas vizinhas, em outra ordem, chunks ao contrário
    esquecerBacias();
    const mem = novaMemoriaJanela(s);
    for (const [dx, dz] of [[32, 16], [-16, 0], [0, -16]]) prepararJanela(ox + dx, oz + dz, s, [], ed, resumo, { memoria: mem });
    const dep = prepararJanela(ox, oz, s, chunksDaJanela(ox, oz).reverse(), ed, resumo, { memoria: mem, estatico: true });
    const pa = porChunk(zero), pb = porChunk(dep);
    const dif = [...pa.keys()].filter((k) => pa.get(k) !== pb.get(k));
    expect([h(dep.mapa), h(dep.vegetacao)]).toEqual([h(zero.mapa), h(zero.vegetacao)]);
    // a thread principal, fria, com as bacias que vieram do Worker
    esquecerBacias();
    instalarBacias(s, structuredClone((dep as any).estatico.bacias ?? []));
    const princ = prepararJanela(ox, oz, s, undefined, ed, resumo, { estatico: true });
    // chunk da borda visto por outra janela
    const viz = porChunk(prepararJanela(ox + 32, oz, s, undefined, ed, resumo));
    const difViz = [...viz.keys()].filter((k) => pa.has(k) && pa.get(k) !== viz.get(k));
    console.log(s, ox, oz, 'memória/ordem: chunks que mudam', dif.length, '| bacias do Worker = zero', assina(princ) === a0, '| pela janela vizinha: comuns que mudam', difViz.length, difViz.join(' '), '| pedras', zero.floras!.reduce((n, f) => n + f.colisores.length, 0));
    expect(assina(princ)).toBe(a0);
  }
  MONTANHA.ligada = false;
  expect(assina(prepararJanela(-32, -32, s, undefined, [], resumoOff))).toBe(off0);
}, 600000);
