// Custo por quadro com N crateras em volta dela, parada: antes × depois das crateras.
import { abrir } from '../jogo.mjs';
import { servir } from '../clima_tempo/servidor.mjs';
import { readFileSync, readdirSync } from 'node:fs';
const N = Number(process.argv[2] ?? 12);
const j = await abrir({ semente: 42, base: await servir() });
const medir = () => j.ev(async () => {
  const c = window.__caca; const v = [];
  for (let k = 0; k < 420; k++) { const p0 = new Event('x').timeStamp; c.quadro(1000 / 60); v.push(new Event('x').timeStamp - p0); if (k % 8 === 0) await new Promise((r) => setTimeout(r, 0)); }
  const s = [...v].sort((a, b) => b - a);
  return { media: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), mediana: s[210], piores: s.slice(0, 14).map((x) => +x.toFixed(1)) };
});
await j.passar(6000);
console.log('sem cratera', JSON.stringify(await medir()));
console.log(await j.ev((N) => {
  const g = window.__GALAPAGO__; const p = { ...g.corpo.pos }, o = { ...g.corpo.olhar };
  g.corpo.olhar = { x: 1, y: 0 };
  for (let k = 0; k < N; k++) { const a = k * 2.4, r = 4 + 16 * Math.sqrt(k / N); g.corpo.pos = { x: p.x + Math.cos(a) * r * 32, y: p.y + Math.sin(a) * r * 32 }; g.editarRelevo('cratera'); }
  g.corpo.pos = p; g.corpo.olhar = o;
  return { crateras: g.edicoesRelevo.length, pos: p, origem: g.origem };
}, N));
await j.passar(6000);
console.log('com crateras', JSON.stringify(await medir()));
console.log('de novo     ', JSON.stringify(await medir()));
const cdp = await j.ctx.newCDPSession(j.page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start');
await medir();
const { profile } = await cdp.send('Profiler.stop');
const dir = new URL('../../web/dist/assets/', import.meta.url); const fontes = {};
const nos = new Map(profile.nodes.map((n) => [n.id, { ...n, t: 0 }]));
profile.samples.forEach((s, i) => { nos.get(s).t += profile.timeDeltas[i] / 1000; });
const tot = (n) => n.t + (n.children ?? []).reduce((a, c) => a + tot(nos.get(c)), 0);
const agg = new Map();
const anda = (n, pilha) => { const f = n.callFrame, k = `${f.functionName}@${f.url.split('/').pop()}:${f.lineNumber}:${f.columnNumber}`; const novo = !pilha.has(k); if (novo) agg.set(k, (agg.get(k) ?? 0) + tot(n)); const p = novo ? new Set(pilha).add(k) : pilha; for (const c of n.children ?? []) anda(nos.get(c), p); };
anda(nos.get(profile.nodes[0].id), new Set());
for (const [k, t] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 45)) {
  const [, arq, l, c] = k.split(/[@:]/); let txt = '';
  try { fontes[arq] ??= readFileSync(new URL(arq, dir), 'utf8').split('\n'); txt = fontes[arq][+l].slice(Math.max(0, +c - 20), +c + 110); } catch { /* */ }
  console.log(t.toFixed(1), 'ms', k.slice(0, 40), '|', txt);
}
console.log(j.erros.slice(0, 3));
await j.fechar(); process.exit(0);
