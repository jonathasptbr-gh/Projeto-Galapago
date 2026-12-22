// Morte -> recomeço: o que sobra; e a noite: dorme, relatório, recarga com ele aberto, escolha.
import { abrir, LIG, clicar, est } from './apoio.mjs';
const j = await abrir({ pref: LIG });
await j.passar(600); const ini = await est(j); console.log('início', ini.pos, ini.t);
await clicar(j, 'faseTeste'); await clicar(j, 'faseTeste'); await clicar(j, 'baixarFomeSono');
await j.ev(() => window.__GALAPAGO__.tempo.pularPara({ ...window.__GALAPAGO__.tempo.estado(), hora: 23 })); await j.passar(500);
// toque nela
const p = await j.ev(() => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone(); v.y += 0.4; v.project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; });
await j.toque('touchStart', [[...p, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(900);
let e = await est(j); console.log('noite: dormindo', e.s.dormindo, 'relatorio', e.s.relatorio, e.s.opcoes, 'h', e.h);
await j.recarregar(); await j.passar(500); e = await est(j);
console.log('recarga: dormindo', e.s.dormindo, 'relatorio', e.s.relatorio, e.s.opcoes, 'h', e.h, e.s.fase, 'escondido', await j.ev(() => document.getElementById('relatorio').hidden));
await j.ev(() => document.querySelector('#relatorioOpcoes button')?.click()); await j.passar(1000); e = await est(j); console.log('escolheu', e.s.pesos, 'relatorio', e.s.relatorio);
console.log(j.erros); await j.fechar(); process.exit(0);
await clicar(j, 'relogioTeste'); await clicar(j, 'relogioTeste');
await j.ev(() => { for (let k = 0; k < 3; k++) document.getElementById('zerarTrecho').click(); for (let k = 0; k < 4; k++) document.getElementById('ferirVida').click(); });
const nav = j.page.waitForEvent('load', { timeout: 60000 });
for (let k = 0; k < 90 && (await j.ev(() => document.getElementById('morte').hidden)); k++) await j.passar(100);
console.log('morte', await j.ev(() => [document.getElementById('morte').textContent, localStorage.getItem('galapago-vida-v1')]));
await j.passar(3300).catch(() => {}); await nav;
await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 60000 }); await j.ev(() => window.__caca.ligar());
await j.passar(500); e = await est(j);
console.log('recomeço', e.pos, e.t, e.s.fase, 'idade', e.s.idadeDias, 'vida', e.s.vida, 'pesos', e.s.pesos, 'escala', e.s.escala, 'morte escondida', await j.ev(() => document.getElementById('morte').hidden));
console.log(j.erros); await j.fechar(); process.exit(0);
