// Muitas crateras em sequência (uma a cada INT ms de jogo): quanto o Worker acumula e o que cai na thread principal.
import { abrir } from './apoio.mjs';
import { achar, quadros, cpuWorker } from './cpu.mjs';
const [sem = 42, N = 30, INT = 1000, RITMO = 33, PASSO = 2.5] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem }); const pid = achar();
await j.ev(() => {
  const g = window.__GALAPAGO__, m = window.__med; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); g.pipeline.render = () => {};
  const w = (window.__w = { ab: new Map(), lat: [], log: [] });
  console.log = (...a) => { if (a[0] === 'GALAPAGO_REFEITOS') w.log.push({ ...a[1], fila: g.cenaJanela.refeitosPendentes, abertos: w.ab.size }); };
  const pm = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (d, t) { if (d?.soChunks) { w.ab.set(d.id, [performance.now(), m.real(), d.chunks.length]); if (!this.__o) { this.__o = 1; this.addEventListener('message', (e) => { const p = w.ab.get(e.data?.id); if (p) { w.ab.delete(e.data.id); w.lat.push([Math.round(performance.now() - p[0]), Math.round(m.real() - p[1]), p[2]]); } }); } } return pm.call(this, d, t); };
});
const passo = async (n) => { const r = []; for (let k = 0; k < n; k++) { const t = Date.now(); r.push(...await quadros(j, pid, 1, 33)); const f = RITMO - (Date.now() - t); if (f > 0) await new Promise((r) => setTimeout(r, f)); } return r; };
await passo(100);
const tudo = [], w0 = cpuWorker(pid);
for (let k = 0; k < N; k++) {
  await j.ev(([k, D]) => { const g = window.__GALAPAGO__; const a = k * 2.4; g.corpo.cancelarRota(); g.corpo.olhar = { x: Math.cos(a), y: Math.sin(a) }; const p = g.corpo.pos; g.corpo.pos = { x: p.x + 32 * D * Math.cos(a + 1), y: p.y + 32 * D * Math.sin(a + 1) }; g.editarRelevo("cratera"); }, [k, PASSO]);
  const q = await passo(Math.round(INT / 33)); tudo.push(...q);
}
tudo.push(...await passo(150));
const e = await j.ev(() => ({ lat: window.__w.lat, log: window.__w.log, selos: window.__GALAPAGO__.edicoesRelevo.length, ab: window.__w.ab.size }));
console.log('CPU do Worker por cratera aceita', ((cpuWorker(pid) - w0) / Math.max(1, e.lat.length)).toFixed(0), 'ms');
console.log('selos', e.selos, 'latência do Worker [ms de jogo, ms reais, chunks]:', JSON.stringify(e.lat), 'abertos', e.ab);
for (const x of [...tudo].sort((a, b) => b.cpu - a.cpu).slice(0, 6)) console.log(`  CPU ${x.cpu.toFixed(0)} ms`, JSON.stringify(x.fa));
console.log(JSON.stringify(e.log));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
