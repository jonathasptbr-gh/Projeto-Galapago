import { it, expect } from 'vitest';
import { frio, prop, h, type Mods } from './geracao_lib';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
const resumo = resumoDaFlora(floraDoJogo());
const SEM = (process.env.SEM ?? '42,7,99').split(',').map(Number);
const T = 16;
type Par = Record<string, string>;
function chunk(m: Mods, ox: number, oz: number, s: number, cs: [number, number][], mem?: unknown, brutos?: Map<string, unknown>): { cs: Map<string, Par>; d: ReturnType<Mods['preparo']['prepararJanela']> } {
  const d = m.preparo.prepararJanela(ox, oz, s, cs, [], resumo, { estatico: true, ...(mem ? { memoria: mem as never } : {}), gramaPorChunk: true });
  const out = new Map<string, Par>();
  for (const [cx, cz] of cs) {
    const k = `${cx},${cz}`;
    const g = d.gramaChunks.find((q) => q.cx === cx && q.cz === cz), mg = d.margens!.find((q) => q.cx === cx && q.cz === cz), f = d.floras!.find((q) => q.cx === cx && q.cz === cz), c = d.chunksMapa!.find((q) => q.cx === cx && q.cz === cz);
    out.set(k, { ...prop('grama', g?.lote as never), ...prop('margem', mg as never), ...prop('flora', { ...(f as object), flora: undefined }), ...prop('floraTip', f?.flora as never), ...prop('mapa', c as never) });
    brutos?.set(k, { g, mg, f, c });
  }
  return { cs: out, d };
}
it('mesmo chunk, janelas e ordens diferentes', async () => {
  const ruins: string[] = [];
  let n = 0;
  for (const s of SEM) {
    const m0 = await frio();
    const [ix, iz] = m0.inicio.inicioDoMundo(s);
    const M = m0.montanha.primeiraMontanha(s);
    const c0 = M.cumes[0];
    const pontos: Record<string, [number, number]> = { inicio: [ix, iz], neg: [-1500, -1300], cume: [c0.x, c0.z] };
    for (const b of ['serra', 'pantano', 'corredeira', 'ravina', 'lago'] as const) for (let v = 0; v < 6; v++) { const l = m0.lugares.candidatoDoBioma(b, s, { x: ix, z: iz }, [], v); if (l) { pontos[b] = [l.x, l.z]; break; } }
    for (let a = 0; a < 6; a++) { const r = 80 + a * 75; pontos[`m${a}`] = [M.x + Math.cos(a * 2.1) * r, M.z + Math.sin(a * 2.1) * r]; }
    for (const [nome, [x, z]] of Object.entries(pontos)) {
      const cx = Math.floor(x / T), cz = Math.floor(z / T);
      const alvo: [number, number][] = [[cx, cz]];
      // A: fria, o chunk é o canto de baixo da janela. B: fria, canto de cima. C: quente (m0), miolo, depois de visitar as vizinhas.
      const mA = await frio(); const A = chunk(mA, cx * T, cz * T, s, alvo);
      const mB = await frio(); const B = chunk(mB, (cx - 4) * T, (cz - 4) * T, s, alvo);
      const mem = m0.janela.novaMemoriaJanela(s);
      for (const [dx, dz] of [[-6, -2], [-3, -5], [-1, -2]]) chunk(m0, (cx + dx) * T, (cz + dz) * T, s, [[cx + dx + 2, cz + dz + 2]], mem);
      const C = chunk(m0, (cx - 2) * T, (cz - 2) * T, s, [[cx - 1, cz], [cx, cz], [cx + 1, cz]], mem);
      const k = `${cx},${cz}`;
      const a = A.cs.get(k)!, b = B.cs.get(k)!, c = C.cs.get(k)!;
      for (const [q, o] of [['B', b], ['C', c]] as const) { const dif = [...new Set([...Object.keys(a), ...Object.keys(o)])].filter((p) => a[p] !== o[p]); if (dif.length) ruins.push(`s${s} ${nome} chunk ${k} A×${q}: ${dif.join(' ')}`); }
      // janelas: vegetação, células, alturas, relevo na sobreposição (só o chunk alvo)
      const arv = (J: typeof A) => h(J.d.vegetacao.arvores.filter((t) => t.x >= cx * T && t.x < cx * T + T && t.z >= cz * T && t.z < cz * T + T).sort((p, q) => p.x - q.x || p.z - q.z));
      const cel = (J: typeof A) => { const o = J.d.mapa.origem, r: unknown[] = []; for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const X = cx * T + i - o[0], Z = cz * T + j - o[1]; r.push(J.d.mapa.celulas[Z][X], J.d.mapa.alturas?.[Z]?.[X]); } return h(r); };
      const rel = (J: typeof A) => { const c = J.d.mapa.relevo!, r: number[] = [], res = c.resolucao; const w = c.largura * res + 3; for (let j = 0; j <= T * res; j++) for (let i = 0; i <= T * res; i++) r.push(c.base[(j + (cz * T - c.origem[1]) * res + 1) * w + i + (cx * T - c.origem[0]) * res + 1]); return h(r); };
      const estat = (J: typeof A, q: string) => { const e = J.d.estatico!, L = 80, o = J.d.mapa.origem, r: unknown[] = []; const arr = q === 'banhado' ? e.banhado : q === 'chao' ? e.agua.chao : q === 'bolsao' ? e.agua.bolsao : q === 'serra' ? e.serra : (e.superficie as never as Record<string, Float32Array>)?.[q] ?? null; if (!arr) return 'nada'; const w = Math.sqrt(arr.length), f = w / L; for (let j = 0; j < T * f; j++) for (let i = 0; i < T * f; i++) r.push(arr[((cz * T - o[1]) * f + j) * w + (cx * T - o[0]) * f + i]); return h(r); };
      for (const [q, J] of [['B', B], ['C', C]] as const) {
        const ds: string[] = [];
        if (arv(A) !== arv(J)) ds.push('ARVORES'); if (cel(A) !== cel(J)) ds.push('CELULAS'); if (rel(A) !== rel(J)) ds.push('RELEVO');
        for (const e of ['banhado', 'chao', 'bolsao', 'serra', 'exposicao', 'lama', 'piso', 'frieza']) if (estat(A, e) !== estat(J, e)) ds.push(e);
        if (ds.length) ruins.push(`s${s} ${nome} chunk ${k} janela A×${q}: ${ds.join(' ')}`);
      }
      n++;
    }
  }
  console.log(`conferidos ${n}; diferentes ${ruins.length}\n` + ruins.join('\n'));
  expect(n).toBeGreaterThan(0);
}, 3600_000);
