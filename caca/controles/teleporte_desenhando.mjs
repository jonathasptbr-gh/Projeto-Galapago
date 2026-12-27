// Um dedo desenha o caminho; outro toca TELEPORTE › CAMPO. Ao chegar, o dedo que ficou mexe: para onde ela vai?
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 300, altura: 640, pref: { 'galapago-camera-auto': '0' } });
const est = () => j.ev(() => { const g = window.__GALAPAGO__, c = g.corpo, o = g.origem, w = (p) => [Math.round(o.x + p.x / 32), Math.round(o.y + p.y / 32)]; return { ela: w(c.pos), traco: c.traco.length ? [w(c.traco[0]), w(c.traco.at(-1))] : null, totalM: Math.round(c.totalRota / 32), rota: c.emRota(), botao: document.getElementById('ir_campo').textContent, tela: !document.getElementById('loading').classList.contains('off') }; });
await j.passar(1000, 17);
for (const comDedo of [false, true]) {
  if (comDedo) { await j.toque('touchStart', [[100, 420, 1]]); for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[100 + 8 * k, 420 - 6 * k, 1]]); await j.passar(17, 17); } }
  console.log(comDedo ? 'COM o dedo desenhando' : 'SEM dedo (controle)', 'antes', JSON.stringify(await est()));
  await j.ev(() => document.getElementById('ir_campo').click());
  let e; for (let k = 0; k < 900; k++) { await j.passar(34, 17); await new Promise((r) => setTimeout(r, 30)); e = await est(); if (!e.botao.includes('PROCURANDO') && !e.tela) break; }
  console.log('  chegou', JSON.stringify(e));
  if (comDedo) for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[164 - 6 * k, 372 - 6 * k, 1]]); await j.passar(17, 17); }
  await j.passar(300, 17); console.log('  0,3 s depois', JSON.stringify(await est()));
  if (comDedo) await j.toque('touchEnd', []);
  await j.passar(3000, 17); console.log('  3 s depois', JSON.stringify(await est()));
}
console.log(j.erros); await j.fechar(); process.exit(0);
