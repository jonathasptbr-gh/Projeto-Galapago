import { abrir } from '../gestos/base.mjs';
const j = await abrir({ semente: 7, largura: 400, altura: 860, pref: { 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const est = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo, s = JSON.parse(g.registro()).sobrevivencia; return JSON.stringify({ x: +(o.x + c.pos.x / 32).toFixed(2), z: +(o.y + c.pos.y / 32).toFixed(2), rota: c.emRota(), ed: g.edicoesRelevo.length, rel: !document.getElementById('relatorio').hidden, fome: s.fome, sono: s.sono, vida: s.vida, dorm: s.dormindo, morte: !document.getElementById('morte').hidden, aviso: document.getElementById('avisoNec').textContent }); });
const traco = async (y) => { await T('Start', [80, y, 1]); for (let k = 1; k <= 10; k++) { await T('Move', [80 + 15 * k, y, 1]); await j.passar(17, 17); } await T('End', [230, y, 1]); await j.passar(60); };
await j.passar(500); console.log('inicio', await est());
// relatório; toques na faixa livre abaixo do painel; hab cratera no padrão do jogo
console.log('hab padrão cratera:', await j.ev(() => localStorage.getItem('galapago-hab-cratera')));
await j.ev(() => document.getElementById('relatorioAgora').click()); await j.passar(100);
const r = await j.ev(() => { const r = document.getElementById('relatorio').getBoundingClientRect(); return [r.top, r.bottom].map(Math.round); });
console.log('painel y', r, 'de 860; sob o dedo:', await j.ev((y) => document.elementFromPoint(150, y)?.id, r[1] + 50));
const y = r[1] + 50;
await j.passar(1000); console.log('CONTROLE pausado sem tocar', await est());
await traco(y); console.log('traço pausado', await est()); await j.passar(1000); console.log('  1 s pausado', await est());
await T('Start', [150, y, 2]); await j.passar(500); await T('End', [150, y, 2]); await j.passar(100); console.log('segurar pausado', await est());
await traco(y);
await j.ev(() => document.querySelector('#relatorioOpcoes button, #relatorio button').click()); await j.passar(100); console.log('fechou', await est()); await j.passar(1500); console.log('1,5 s depois', await est());
await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(500);
// morte
for (let k = 0; k < 4; k++) await j.ev(() => document.getElementById('ferirVida').click());
await j.ev(() => { for (let k = 0; k < 3; k++) document.getElementById('zerarTrecho').click(); });
let n = 0; while (!JSON.parse(await est()).morte && n++ < 250) await j.passar(200, 33);
console.log('MORREU parada', await est()); await j.passar(500); console.log('controle: 0,5 s sem tocar', await est());
await traco(600); await j.passar(900); console.log('traço depois de morta', await est());
console.log(j.erros); await j.fechar(); process.exit(0);
