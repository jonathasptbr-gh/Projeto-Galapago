// arg: controle (espera os 3 s) | recarrega (na tela de morte). Semente 7.
import { abrir, est } from '../r2_boot_e_volta/apoio.mjs';
const modo = process.argv[2]; const j = await abrir({ semente: 7 });
const p = async () => { const e = await est(j); return [e.x, e.z, 't', e.t]; };
console.log(modo, 'nasceu', await p());
for (const m of [50, 45]) { await j.ev((m) => { const g = window.__GALAPAGO__; g.corpo.pos = { x: g.corpo.pos.x, y: g.corpo.pos.y + m * 32 }; }, m); for (let k = 0; k < 6; k++) { await j.passar(1000, 33); await new Promise((r) => setTimeout(r, 400)); } }
await j.ev(() => { for (let i = 0; i < 10; i++) document.getElementById('ferirVida').click(); for (let i = 0; i < 4; i++) document.getElementById('estadoTeste').click(); });
for (let i = 0; i < 60 && await j.ev(() => document.getElementById('morte').hidden); i++) await j.passar(300, 33);
console.log('morreu em', await p(), await j.ev(() => location.search));
if (modo === 'recarrega') await j.recarregar();
else { await j.ev(() => { window.__velha = 1; }); await j.passar(4000, 33).catch(() => {}); await j.page.waitForFunction(() => !window.__velha && window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 60000 }); await j.ev(() => window.__caca.ligar()); }
await j.passar(200, 33); console.log('RENASCEU', await p(), await j.ev(() => location.search));
process.exit(0);
