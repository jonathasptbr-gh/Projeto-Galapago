// CPU da thread principal por quadro (ThreadTime), base × atual alternados no mesmo processo; perfil e alocação amostrados. uso: node cpu.mjs <S> <semente> <blocos>
import { abrir, mediana } from './lib.mjs'; import { writeFileSync } from 'node:fs';
const [S, sem = '42', B = '10'] = process.argv.slice(2); const J = {};
for (const v of ['base', 'atual']) { J[v] = await abrir(`${S}/wt-custo/${v}`, { semente: +sem }); }
const cor = await J.base.ev(() => corredor(14) ?? corredor(9)); console.log(sem, JSON.stringify(cor));
for (const v in J) await J[v].ev(async (c) => { G.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 11 }); G.clima.forcar('limpo'); por(c.x, c.z); await __c.passar(6000, 33); }, cor);
const cpu = async (j) => (await j.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ThreadTime').value * 1000;
const fase = { parado: (c) => __c.passar(1500, 1000 / 60), correndo: async (c) => { ir(c.x1, c.z1); seg(); await __c.passar(1500, 1000 / 60); } };
const prep = { parado: async (c) => { por(c.x, c.z); await __c.passar(700, 1000 / 60); }, correndo: async (c) => { por(c.x, c.z); await __c.passar(700, 1000 / 60); } };
const out = {};
const aplaina = (prof) => { const m = new Map(prof.nodes.map((n) => [n.id, n])), dt = prof.timeDeltas, self = new Map(), tot = new Map(), pai = new Map(); for (const n of prof.nodes) for (const c of n.children ?? []) pai.set(c, n.id);
  prof.samples.forEach((id, i) => { const n = m.get(id), t = dt[i] / 1000; if (n.callFrame.functionName === '(idle)') return; const nome = (q) => `${q.callFrame.functionName || 'anon'}@${q.callFrame.url.split('/').pop().replace(/-.*/, '')}`; self.set(nome(n), (self.get(nome(n)) ?? 0) + t); const vis = new Set(); for (let k = id; k; k = pai.get(k)) { const q = nome(m.get(k)); if (!vis.has(q)) { vis.add(q); tot.set(q, (tot.get(q) ?? 0) + t); } } }); return { self, tot }; };
for (const f of ['parado', 'correndo']) {
  const T = { base: [], atual: [] };
  for (let k = 0; k < +B; k++) for (const v of k % 2 ? ['atual', 'base'] : ['base', 'atual']) { await J[v].ev(prep[f], cor); const a = await cpu(J[v]); await J[v].ev(fase[f], cor); T[v].push((await cpu(J[v]) - a) / 90); }
  const difs = T.base.map((x, i) => T.atual[i] - x);
  console.log(`\n${f}: ms/quadro mediana base ${mediana(T.base).toFixed(2)} atual ${mediana(T.atual).toFixed(2)} dif pareada ${mediana(difs).toFixed(2)} [${Math.min(...difs).toFixed(2)}..${Math.max(...difs).toFixed(2)}]`);
  const P = {}, H = {};
  for (const v in J) { const j = J[v]; P[v] = { self: new Map(), tot: new Map() }; await j.cdp.send('Profiler.enable'); await j.cdp.send('Profiler.setSamplingInterval', { interval: 250 });
    for (let k = 0; k < 4; k++) { await j.ev(prep[f], cor); await j.cdp.send('Profiler.start'); await j.ev(fase[f], cor); const a = aplaina((await j.cdp.send('Profiler.stop')).profile); for (const t of ['self', 'tot']) for (const [n, x] of a[t]) P[v][t].set(n, (P[v][t].get(n) ?? 0) + x / 360); }
    await j.cdp.send('Profiler.disable'); const ha = new Map(); let bytes = 0;
    for (let k = 0; k < 2; k++) { await j.ev(prep[f], cor); await j.ev(() => gc2()); await j.cdp.send('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); await j.ev(fase[f], cor); const pr = (await j.cdp.send('HeapProfiler.stopSampling')).profile;
      const anda = (n) => { const s = (n.selfSize ?? 0); const nm = `${n.callFrame.functionName || 'anon'}`; ha.set(nm, (ha.get(nm) ?? 0) + s / 180); bytes += s / 180; n.children.forEach(anda); }; anda(pr.head); }
    H[v] = { ha, bytes }; }
  console.log(`alocado por quadro: base ${(H.base.bytes / 1024).toFixed(1)} KB atual ${(H.atual.bytes / 1024).toFixed(1)} KB`);
  const cmp = (A, B2, n, esc = 1, un = '') => [...new Set([...A.keys(), ...B2.keys()])].map((k) => [k, A.get(k) ?? 0, B2.get(k) ?? 0]).sort((a, b) => Math.abs(b[2] - b[1]) - Math.abs(a[2] - a[1])).slice(0, n).map(([k, a, b]) => `   ${k}: ${(a / esc).toFixed(3)} -> ${(b / esc).toFixed(3)}${un}`).join('\n');
  console.log(' CPU total (inclusivo), maiores diferenças ms/quadro\n' + cmp(P.base.tot, P.atual.tot, 40)); console.log(' CPU própria\n' + cmp(P.base.self, P.atual.self, 22)); console.log(' alocação KB/quadro\n' + cmp(H.base.ha, H.atual.ha, 22, 1024));
}
for (const v in J) { console.log(v, J[v].erros.slice(0, 3)); await J[v].fechar(); } process.exit(0);
