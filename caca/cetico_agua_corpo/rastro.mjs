// Rastro por TRAÇO REAL (CDP) num lago, em vários ritmos; + relógio real do Chromium (relogio:false).
import { abrir } from '../agua_corpo/abrir.mjs';
const sem = Number(process.argv[2] ?? 7), real = process.argv[3] === 'real';
const j = await abrir({ semente: sem, relogio: !real, largura: 400, altura: 860, pref: { 'galapago-camera-auto': '0' } });
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
if (!real) await j.passar(300); else await dorme(1500);
await j.ev(async () => { const b = document.getElementById('testeNadaLago'); b.click(); });
console.log(await j.ev(() => document.getElementById('testeNadaLago').textContent + ' rota=' + window.__GALAPAGO__.corpo.emRota()));
if (real) {
  const r = await j.ev(() => new Promise((ok) => { const g = window.__GALAPAGO__, c = g.corpo, v = new Set(), dts = []; let ant = 0; const f = (t) => { if (ant) dts.push(t - ant); ant = t; for (const e of g.rastroAgua().epicentros) if (e.tipo === 'passo') v.add(e.t0); if (c.emRota()) requestAnimationFrame(f); else ok({ ondas: v.size, quadros: dts.length, dtMin: Math.min(...dts), dtMax: Math.max(...dts), m60: dts.filter((d) => Math.abs(d - 16.67) < 0.2).length }); }; requestAnimationFrame(f); }));
  console.log('RELÓGIO REAL semente', sem, r); await j.fechar(); process.exit(0);
}
const p0 = await j.ev(() => { const g = window.__GALAPAGO__, c = g.corpo, a = c.rota.at(-1), p = { ...c.pos }; const d = Math.hypot(a.x - p.x, a.y - p.y); g.rig.yaw = Math.atan2(-(a.x - p.x) / d, -(a.y - p.y) / d); c.cancelarRota(); return { x: p.x / 32 + g.origem.x, y: p.y / 32 + g.origem.y }; });
for (const [nome, seq] of [['60 exato', [1000 / 60]], ['60 carimbo 0,1 ms', [16.6, 16.7, 16.7]], ['60 ±0,3 ms', [16.4, 17, 16.6]], ['72', [1000 / 72]], ['90', [1000 / 90]], ['120', [1000 / 120]], ['50', [20]], ['30', [1000 / 30]]]) {
  await j.ev(async (p) => { const g = window.__GALAPAGO__, c = g.corpo, L = () => ({ x: (p.x - g.origem.x) * 32, y: (p.y - g.origem.y) * 32 }); c.cancelarRota(); c.pos = L(); for (let k = 0; k < 60; k++) window.__caca.quadro(50); c.cancelarRota(); c.pos = L(); window.__caca.quadro(16.67); }, p0);
  let k = 0; const q = () => j.ev((d) => { const g = window.__GALAPAGO__; window.__caca.quadro(d); window.__v ??= new Set(); for (const e of g.rastroAgua().epicentros) if (e.tipo === 'passo') window.__v.add(e.t0); }, seq[k++ % seq.length]);
  await j.ev(() => { window.__v = new Set(); });
  await j.toque('touchStart', [[200, 600, 1]]); await q();
  for (let i = 1; i <= 20; i++) { await j.toque('touchMove', [[200, 600 - i * 13, 1]]); await q(); }
  await j.toque('touchEnd', []);
  const r = await j.ev(async ([seq, p]) => { const g = window.__GALAPAGO__, c = g.corpo; let k = 0, t = 0, molh = 0; while (c.emRota() && t < 8000) { const d = seq[k++ % seq.length]; window.__caca.quadro(d); t += d; if (g.profundidadeAgua(c.pos.x / 32 + g.origem.x, c.pos.y / 32 + g.origem.y) > .05) molh += d; for (const e of g.rastroAgua().epicentros) if (e.tipo === 'passo') window.__v.add(e.t0); if (k % 32 === 0) await new Promise((r) => setTimeout(r, 0)); } return { ondas: window.__v.size, andou: +(Math.hypot(c.pos.x / 32 + g.origem.x - p.x, c.pos.y / 32 + g.origem.y - p.y)).toFixed(1), s: t / 1000, molhadoS: +(molh / 1000).toFixed(1) }; }, [seq, p0]);
  console.log(sem, nome.padEnd(20), JSON.stringify(r));
}
console.log(j.erros); await j.fechar(); process.exit(0);
