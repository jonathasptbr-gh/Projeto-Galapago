// CF1 (diagonal, outra semente, dedo tremendo) e controles; CF2 (outra semente, giro contrário, controle sem rota)
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const sem = Number(process.argv[2] ?? 7), modo = process.argv[3];
const j = await abrir({ base: await servir(), semente: sem, largura: 360, altura: 640, pref: modo === 'fimsem' ? { 'galapago-camera-auto': '0' } : {} });
await j.passar(500);
await j.ev(() => { const g = window.__GALAPAGO__; window.__ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); window.__ev.push(...e); return e; }; });
const est = () => j.ev(() => { const g = window.__GALAPAGO__, c = g.corpo, f = c.traco.at(-1), X = g.origem.x + c.pos.x / 32, Z = g.origem.y + c.pos.y / 32; return { X, Z, d: f ? Math.hypot(f.x - c.pos.x, f.y - c.pos.y) / 32 : null, rota: c.emRota(), fins: window.__ev.filter((e) => e === 'rota:fim').length, esb: window.__ev.filter((e) => /batida|esbarr|bloq|golpe/.test(e)).length, yaw: +(g.rig.yaw * 57.2958).toFixed(1) }; });
const p = (n, e) => console.log(sem, modo, n, JSON.stringify(e, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v));
if (modo.startsWith('fim')) {
  await j.toque('touchStart', [[180, 420, 1]]); let x = 180, y = 420;
  for (let k = 0; k < 12; k++) { x += 5; y -= 8; await j.toque('touchMove', [[x, y, 1]]); await j.passar(33); }
  p('fim do arraste', await est());
  if (modo === 'fimsolta') await j.toque('touchEnd', []);
  for (let s = 1; s <= 10; s++) { if (modo === 'fimtreme') await j.toque('touchMove', [[x + (s % 2), y, 1]]); await j.passar(1000); p(`+${s}s`, await est()); }
  if (modo !== 'fimsolta') { await j.toque('touchEnd', []); await j.passar(2000); p('soltou +2s', await est()); }
} else {
  if (modo !== 'girosemrota') { await j.toque('touchStart', [[180, 560, 1]]); for (let k = 1; k <= 22; k++) { await j.toque('touchMove', [[180, 560 - k * 18, 1]]); await j.passar(33); } await j.toque('touchEnd', []); await j.passar(1000); }
  p('antes', await est());
  await j.toque('touchStart', [[300, 10, 2]]); for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[300 - k * 20, 10, 2]]); await j.passar(33); }
  p('girou -200px (-70)', await est());
  if (modo === 'girosolta') await j.toque('touchEnd', []);
  for (let s = 1; s <= 5; s++) { await j.passar(500); p(`+${s / 2}s`, await est()); }
}
console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
