import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1', 'galapago-hab-cratera': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const est = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo; const s = JSON.parse(g.registro()).sobrevivencia; return { x: +(o.x + c.pos.x / 32).toFixed(2), z: +(o.y + c.pos.y / 32).toFixed(2), rota: c.emRota(), ed: g.edicoesRelevo.length, yaw: +g.rig.yaw.toFixed(2), rel: s.relatorio, fome: s.fome, sono: s.sono, vida: s.vida, morta: s.morta, aviso: document.getElementById('avisoNec')?.textContent, morte: !document.getElementById('morte').hidden }; });
console.log('ids', await j.ev(() => [...document.querySelectorAll('#configPanel button')].map((b) => b.id + '=' + b.textContent.slice(0, 40)).filter((s) => /RELAT|TRECHO|FERIR|REPOR|FRUTO|SONO/i.test(s)).join(' | ')));
console.log('antes', await est());
await j.ev(() => document.getElementById('relatorioAgora').click()); await j.passar(100);
console.log('relatório', await est());
console.log(await j.ev(() => { const r = document.getElementById('relatorio').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; }));
// abaixo do painel há canvas?
const y = await j.ev(() => { for (let y = innerHeight - 4; y > 90; y -= 4) if (document.elementFromPoint(120, y)?.id === 'game') return y; return -1; });
console.log('canvas livre em y', y);
if (y > 0) {
  await T('Start', [120, y, 1]); await j.passar(500); await T('End', [120, y, 1]); await j.passar(300);
  console.log('segurou fora do painel, pausado:', await est());
  await T('Start', [60, y, 1]); for (let k = 1; k <= 10; k++) { await T('Move', [60 + 12 * k, y, 1]); await j.passar(17, 17); } await T('End', [180, y, 1]); await j.passar(300);
  console.log('traçou fora do painel, pausado:', await est());
}
console.log(j.erros); await j.fechar(); process.exit(0);
