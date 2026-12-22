// N trocas de janela em linha (ou vaivém); mede memória, cena e custo do quadro.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const [modo = 'reta', trocas = 36, x0 = 0, est = ''] = process.argv.slice(2);
const base = await servir();
const j = await abrir({ base, semente: 42, pref: { 'galapago-sobrevivencia': '1' }, query: x0 !== '0' ? `x=${x0}&z=${x0}` : '' });
const cdp = await j.ctx.newCDPSession(j.page);
await cdp.send('HeapProfiler.enable'); await cdp.send('Performance.enable');
await j.ev(() => {
  const g = window.__GALAPAGO__;
  window.__t = { ms: [], n: 0, ox: g.origem.x, oz: g.origem.y, trocas: 0 };
  window.__anda = async (alvoTrocas, vx, vz) => {
    const T = window.__t; let q = 0; T.ms.length = 0; const real = Date.now();
    while (T.trocas < alvoTrocas && q < 6000) {
      const c = g.corpo; c.pos.x += vx * 32 * 0.05; c.pos.y += vz * 32 * 0.05;
      const a = performance.timeOrigin + 0; const t0 = window.__agora();
      window.__caca.quadro(50); T.ms.push(window.__agora() - t0); q++;
      if (g.origem.x !== T.ox || g.origem.y !== T.oz) { T.trocas++; T.ox = g.origem.x; T.oz = g.origem.y; }
      if (q % 3 === 0) await new Promise(r => setTimeout(r, 0));
    }
    const s = [...T.ms].sort((a, b) => a - b);
    let objs = 0; g.world.scene?.traverse?.(() => objs++); if (!objs) (g.scene).traverse(() => objs++);
    const m = g.pipeline.renderer.info;
    return { trocas: T.trocas, q, med: +s[s.length >> 1].toFixed(2), p95: +s[Math.floor(s.length * .95)].toFixed(1), max: +s.at(-1).toFixed(0), geo: m.memory.geometries, tex: m.memory.textures, prog: m.programs?.length, objs, chunks: g.cenaJanela.chunksGuardados, dom: document.querySelectorAll('*').length, ls: JSON.stringify(localStorage).length, ox: g.origem.x };
  };
  const i = document.createElement('iframe'); document.body.append(i); const p = i.contentWindow.performance; window.__agora = () => p.now();
});
const t0 = Date.now(); const linhas = [];
let feitas = 0; let ida = 1;
while (feitas < +trocas && Date.now() - t0 < 120e3) {
  const passo = 4; feitas += passo; if (modo === 'vaivem') ida = -ida;
  const r = await j.ev(([a, v]) => window.__anda(a, v, modoZ), [feitas, 8 * ida]).catch(async () => j.ev(([a, v]) => window.__anda(a, v, 0), [feitas, 8 * ida]));
  await cdp.send('HeapProfiler.collectGarbage');
  const h = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value;
  linhas.push({ ...r, heapMB: +(h / 1048576).toFixed(1), s: Math.round((Date.now() - t0) / 1000) });
}
console.table(linhas); console.log('erros', j.erros.slice(0, 5)); await j.fechar(); process.exit(0);
