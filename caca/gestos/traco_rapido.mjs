// O MESMO arrasto de dedo (240 px), devagar e depressa, deve render o mesmo traço.
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, largura: 400, altura: 860, pref: { 'galapago-camera-auto': '0' } });
const medir = async (nome, dx, dy, n, fps) => {
  await j.passar(500);
  await j.ev(() => { const c = window.__GALAPAGO__.corpo; c.cancelarRota(); c.dirigir({ x: 0, y: 0 }); });
  const p0 = JSON.parse(await j.ev(() => window.__GALAPAGO__.registro())).debug.traco_perdidos;
  const x0 = 200 - dx / 2, y0 = 480 - dy / 2;
  await j.toque('touchStart', [[x0, y0, 1]]);
  for (let k = 1; k <= n; k++) { await j.toque('touchMove', [[x0 + dx * k / n, y0 + dy * k / n, 1]]); await j.passar(1000 / fps, 1000 / fps); }
  const r = await j.ev(() => { const c = window.__GALAPAGO__.corpo; return { m: c.totalTraco() / 32, rota: c.emRota() }; });
  await j.toque('touchEnd', []);
  await j.passar(34, 17);
  const f = await j.ev(() => ({ m: window.__GALAPAGO__.corpo.totalTraco() / 32, rota: window.__GALAPAGO__.corpo.emRota() }));
  const p1 = JSON.parse(await j.ev(() => window.__GALAPAGO__.registro())).debug.traco_perdidos;
  console.log(`${nome} ${n} eventos a ${fps} fps = ${(Math.hypot(dx, dy) / (n / fps)).toFixed(0)} px/s, passo ${(Math.hypot(dx, dy) / n).toFixed(0)} px: traço ${f.m.toFixed(1)} m, rota=${f.rota}, pontos perdidos ${p1 - p0}`);
};
for (const [nome, dx, dy] of [['lado ', 240, 0], ['baixo', 0, 240], ['cima ', 0, -240]]) {
  await medir(nome, dx, dy, 24, 60);
  await medir(nome, dx, dy, 6, 60);
  await medir(nome, dx, dy, 4, 60);
  await medir(nome, dx, dy, 4, 30);
  await medir(nome, dx, dy, 3, 30);
  await medir(nome, dx, dy, 2, 30);
}
console.log(j.erros); await j.fechar(); process.exit(0);
