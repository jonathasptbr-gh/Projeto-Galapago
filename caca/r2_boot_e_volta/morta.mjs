// Recarregar com a tela de morte aberta: onde recomeça?
import { abrir, est, curto, por } from './apoio.mjs';
const j = await abrir({ semente: 42 });
const ini = await est(j); console.log('nascimento', curto(ini));
await j.ev(() => { const g = window.__GALAPAGO__; const o = g.origem; g.corpo.pos = { x: g.corpo.pos.x + 60 * 32, y: g.corpo.pos.y }; });
for (let k = 0; k < 6; k++) { await j.passar(1500); await new Promise((r) => setTimeout(r, 400)); }
await j.ev(() => { const g = window.__GALAPAGO__, o = g.origem; g.corpo.pos = { x: g.corpo.pos.x + 50 * 32, y: g.corpo.pos.y }; });
for (let k = 0; k < 6; k++) { await j.passar(1500); await new Promise((r) => setTimeout(r, 400)); }
console.log('longe', curto(await est(j)), await j.ev(() => location.search));
for (let i = 0; i < 10; i++) await j.ev(() => document.getElementById('ferirVida').click());
for (let i = 0; i < 4; i++) await j.ev(() => document.getElementById('estadoTeste').click());
for (let i = 0; i < 40 && await j.ev(() => document.getElementById('morte').hidden); i++) await j.passar(500);
console.log('morte', await j.ev(() => [document.getElementById('morte').hidden, document.getElementById('morte').textContent, localStorage.getItem('galapago-vida-v1')]));
await j.recarregar(); await j.passar(200);
console.log('DEPOIS', curto(await est(j)), 'esperado nascer em', ini.x, ini.z);
console.log(j.erros); await j.fechar(); process.exit(0);
