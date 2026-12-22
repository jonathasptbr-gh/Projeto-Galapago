import { abrir } from './base.mjs';
const j = await abrir({ semente: 42 });
const T = (t, ...p) => j.toque('touch' + t, p);
const yaw = () => j.ev(() => +(window.__GALAPAGO__.rig.yaw * 180 / Math.PI).toFixed(0));
await T('Start', [120, 440, 1]); for (let k = 1; k <= 20; k++) { await T('Move', [120, 440 - 14 * k, 1]); await j.passar(17, 17); } await T('End', [120, 160, 1]);
await j.passar(300); console.log('andando, yaw', await yaw());
await T('Start', [20, 40, 2]); for (let k = 1; k <= 10; k++) { await T('Move', [20 + 20 * k, 40, 2]); await j.passar(17, 17); }
const s = [await yaw()]; for (let k = 0; k < 8; k++) { await j.passar(250); s.push(await yaw()); }
console.log('girou 70° na barra e deixou o dedo parado nela; yaw a cada 0,25 s:', s.join(' '), 'rota', await j.ev(() => window.__GALAPAGO__.corpo.emRota()));
await T('End', [220, 40, 2]); await j.fechar(); process.exit(0);
