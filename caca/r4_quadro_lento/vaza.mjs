// Ida e volta longa: geometrias, texturas, programas, nós da cena, heap e gravações no save.
import { abrir } from './apoio.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 7), pref: { 'galapago-sobrevivencia': '1' } });
const cdp = await j.ctx.newCDPSession(j.page);
await j.ev(() => { console.log = () => {}; window.__set = {}; const s = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { const a = (window.__set[k] ??= [0, 0]); a[0]++; a[1] += v.length; return s.call(this, k, v); }; });
const est = async (r) => { await cdp.send('HeapProfiler.collectGarbage'); const m = await cdp.send('Performance.getMetrics').catch(() => null); const h = await cdp.send('Runtime.getHeapUsage'); console.log(r, JSON.stringify(await j.ev(() => { const g = window.__GALAPAGO__, i = g.pipeline.renderer.info; let n = 0; g.scene.traverse(() => n++); return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, nos: n, chunks: g.cenaJanela.chunksGuardados, origem: g.origem, set: window.__set }; })), 'heap MB', (h.usedSize / 1e6).toFixed(0), 'backing MB', ((h.backingStorageSize ?? 0) / 1e6).toFixed(0)); void m; };
await j.passar(4000, 33); await est('inicio');
for (let v = 0; v < 6; v++) {
  const s = v % 2 ? -1 : 1;
  for (let k = 0; k < 14; k++) { await j.ev((s) => { const c = window.__GALAPAGO__.corpo; c.cancelarRota(); c.pos = { x: c.pos.x + s * 32 * 5, y: c.pos.y }; }, s); if (v === 2 && k % 5 === 0) await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); await j.passar(500, 33); await new Promise((r) => setTimeout(r, 200)); }
  await est(`volta ${v}`);
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
