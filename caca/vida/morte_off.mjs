// Morre e desliga a opção nos 3 s da tela de morte.
import { abrir } from './apoio.mjs';
import { LIG, clicar, est } from './apoio.mjs';
const j = await abrir({ pref: LIG });
await j.passar(500);
await clicar(j, 'relogioTeste'); await clicar(j, 'relogioTeste'); // 60x
await clicar(j, 'zerarTrecho'); await clicar(j, 'zerarTrecho');
const morte = () => j.ev(() => { const m = document.getElementById('morte'); return { hidden: m.hidden, txt: m.textContent }; });
await clicar(j, 'ferirVida'); await clicar(j, 'ferirVida'); await clicar(j, 'ferirVida'); await clicar(j, 'ferirVida');
for (let k = 0; k < 60 && (await morte()).hidden; k++) await j.passar(100);
console.log('morreu', await morte());
const p0 = await est(j);
await j.page.keyboard.down('w'); await j.passar(1000); await j.page.keyboard.up('w');
const p1 = await est(j); console.log('morta, tecla W 1 s: andou', Math.hypot(p1.pos[0] - p0.pos[0], p1.pos[1] - p0.pos[1]).toFixed(2), 'm');
await clicar(j, 'sobrevivencia');
await j.passar(30000, 50);
const e = await est(j); console.log('30 s depois: ligada', e.s.ligada, 'morta', e.s.morta, await morte());
console.log(j.erros); await j.fechar(); process.exit(0);
