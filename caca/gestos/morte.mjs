// Morta, com o traço em curso: ela para?
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const est = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.origem, c = g.corpo; const s = JSON.parse(g.registro()).sobrevivencia; return { x: +(o.x + c.pos.x / 32).toFixed(2), z: +(o.y + c.pos.y / 32).toFixed(2), rota: c.emRota(), vida: s.vida, morte: !document.getElementById('morte').hidden }; });
for (let k = 0; k < 3; k++) await j.ev(() => document.getElementById('ferirVida').click());
await j.passar(100); console.log(await est());
await T('Start', [60, 420, 1]); for (let k = 1; k <= 10; k++) { await T('Move', [60 + 12 * k, 420, 1]); await j.passar(17, 17); } await T('End', [180, 420, 1]);
await j.passar(400); console.log('andando', await est());
await j.ev(() => document.getElementById('ferirVida').click()); await j.passar(20); const a = await est(); console.log('ferida de novo', a); await j.ev(() => { for (let k = 0; k < 3; k++) document.getElementById('zerarTrecho').click(); }); let n = 0; while (!(await est()).morte && n++ < 60) await j.passar(100, 20); console.log('morreu', n, await est());
await j.passar(1200); console.log('1,2 s depois', await est());
await T('Start', [60, 420, 1]); for (let k = 1; k <= 10; k++) { await T('Move', [60 + 12 * k, 420, 1]); await j.passar(17, 17); } await T('End', [180, 420, 1]);
await j.passar(500); console.log('traço novo sobre a tela da morte', await est());
console.log(j.erros); await j.fechar(); process.exit(0);
