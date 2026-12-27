import { abrir } from './jogo.mjs';
const t0 = Date.now();
const j = await abrir({ semente: 42 });
console.log('boot', Date.now() - t0);
console.log(await j.ev(() => Object.keys(window.__GALAPAGO__).join(' ')));
const p = () => j.ev(() => { const g = window.__GALAPAGO__; return { pos: g.corpo.pos, est: g.corpo.estado, yaw: g.rig.yaw }; });
console.log(await p());
await j.toque('touchStart', [[120, 240, 1]]);
for (let k = 1; k < 10; k++) { await j.toque('touchMove', [[120 + k * 8, 240 - k * 10, 1]]); await j.passar(50); }
await j.toque('touchEnd', []);
const t1 = Date.now();
await j.passar(5000);
console.log('5 s de jogo em', Date.now() - t1, 'ms', await p(), j.erros);
await j.page.screenshot({ path: '/dev/null', type: 'png' }).catch(() => {});
await j.fechar(); process.exit(0);
