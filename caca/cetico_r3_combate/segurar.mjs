import { abrir, fim } from '../r3_combate/base.mjs';
// Segurar com CRATERA ligada: longe do fim (controle: corrida), perto do fim (defeito), parada (controle: cratera).
const j = await abrir({ semente: +(process.argv[2] ?? 13), pref: { 'galapago-hab-cratera': '1' } }); await j.passar(1000);
const est = () => j.ev(() => { const g = __GALAPAGO__, c = g.corpo; return { rota: c.emRota(), resta: (c.totalRota - c.rotaT) / 32, n: g.edicoesRelevo.length, x: g.origem.x + c.pos.x / 32, y: g.origem.y + c.pos.y / 32, des: c.emDeslocamento() }; });
let sinal = 1;
for (const falta of [2.5, 1.2, 0.8, 0.6, 0.4, null]) {
  await j.toque('touchStart', [[240, 300, 1]]); sinal = -sinal; for (let k = 1; k <= 14; k++) { await j.toque('touchMove', [[240 + sinal * k * 7, 300 - k * 2, 1]]); await j.passar(17); } await j.toque('touchEnd', []);
  if (falta === null) await j.passar(6000); else for (let k = 0; k < 500; k++) { const a = await est(); if (!a.rota || a.resta < falta) break; await j.passar(17); }
  const a = await est(); await j.eventos(); await j.toque('touchStart', [[100, 420, 5]]); let p = a, r = 'nada';
  for (let k = 0; k < 40; k++) { await j.passar(1000 / 60); const b = await est(), e = (await j.eventos()).map((x) => x[1]).filter((x) => /cratera|sprint:on/.test(x)); if (e.length) { r = `${e} a ${(Math.hypot(b.x - p.x, b.y - p.y) * 60).toFixed(2)} m/s, emDeslocamento ${p.des}`; break; } p = b; }
  await j.passar(100); await j.toque('touchEnd', []); await j.passar(3000); const c = await est();
  console.log(falta === null ? 'PARADA' : `dedo a ${a.resta.toFixed(2)} m do fim`, '|', r, '| crateras', a.n, '->', c.n);
}
await fim(j);
