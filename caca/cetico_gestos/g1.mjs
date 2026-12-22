// GEST-1: tempo REAL (sem relógio virtual), dedo a 120 Hz, quadro custando ~N ms; e um engasgo só, em relógio virtual.
import { abrir } from '../gestos/base.mjs';
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
{
  const j = await abrir({ semente: 7, largura: 400, altura: 860, relogio: false });
  await dorme(1500);
  await j.ev(() => { window.__ocupa = 0; window.__ev = []; window.__fr = 0;
    const f = () => { window.__fr++; const t = performance.now(); while (performance.now() - t < window.__ocupa); requestAnimationFrame(f); }; f();
    document.getElementById('game').addEventListener('pointermove', (e) => window.__ev.push([Math.round(e.clientX), Math.round(e.clientY), e.getCoalescedEvents().length])); });
  for (const ocupa of [0, 25]) for (const [nome, dx, dy, ms] of [['baixo devagar', 0, 300, 600], ['baixo rápido', 0, 300, 160], ['lado devagar', 300, 0, 600], ['lado rápido', 300, 0, 130]]) {
    await j.ev((o) => { window.__ocupa = o; window.__ev = []; window.__fr = 0; window.__GALAPAGO__.corpo.cancelarRota(); }, ocupa);
    await dorme(400);
    const p0 = JSON.parse(await j.ev(() => window.__GALAPAGO__.registro())).debug.traco_perdidos;
    const x0 = 200 - dx / 2, y0 = 480 - dy / 2; const ps = [];
    ps.push(j.toque('touchStart', [[x0, y0, 1]])); await dorme(20);
    await j.ev(() => { window.__fr = 0; });
    const t0 = performance.now(); let k;
    do { await dorme(8); k = Math.min(1, (performance.now() - t0) / ms); ps.push(j.toque('touchMove', [[x0 + dx * k, y0 + dy * k, 1]])); } while (k < 1);
    ps.push(j.toque('touchEnd', [])); await Promise.all(ps); const dur = performance.now() - t0;
    await dorme(60);
    const r = await j.ev(() => ({ m: +(window.__GALAPAGO__.corpo.totalTraco() / 32).toFixed(1), rota: window.__GALAPAGO__.corpo.emRota(), ev: window.__ev, fr: window.__fr }));
    const p1 = JSON.parse(await j.ev(() => window.__GALAPAGO__.registro())).debug.traco_perdidos;
    let ant = [x0, y0], mx = 0; for (const e of r.ev) { mx = Math.max(mx, Math.hypot(e[0] - ant[0], e[1] - ant[1])); ant = e; }
    console.log(`REAL +${ocupa}ms/quadro ${nome} (${ms} ms, ${ps.length - 2} moves enviados, ${r.ev.length} pointermove chegaram, ${r.fr} quadros em ${dur.toFixed(0)} ms, maior passo ${mx.toFixed(0)} px): traço ${r.m} m rota=${r.rota} perdidos ${p1 - p0}`);
  }
  await j.fechar();
}
const j = await abrir({ semente: 7, largura: 400, altura: 860 });
for (const alt of [null, 1.4]) {
  if (alt) await j.ev((a) => { const r = window.__GALAPAGO__.rig; r.setHeight(r.height * a); }, alt);
  for (const hitch of [0, 120]) {
    await j.passar(700); await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota());
    await j.toque('touchStart', [[200, 330, 1]]); let y = 330;
    for (let k = 0; k < 24; k++) { const ms = k === 12 && hitch ? hitch : 1000 / 60; y = Math.min(630, y + ms * 0.7); await j.toque('touchMove', [[200, y, 1]]); await j.passar(ms, ms); if (y >= 630) break; }
    while (y < 630) { y = Math.min(630, y + 11.7); await j.toque('touchMove', [[200, y, 1]]); await j.passar(17, 17); }
    await j.toque('touchEnd', []); await j.passar(34, 17);
    console.log(`700 px/s baixo 300 px, altura x${alt ?? 1}, engasgo ${hitch} ms: traço ${(await j.ev(() => window.__GALAPAGO__.corpo.totalTraco() / 32)).toFixed(1)} m`);
  }
}
console.log(j.erros); await j.fechar(); process.exit(0);
