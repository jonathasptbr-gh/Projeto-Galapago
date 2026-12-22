// QUADRO-3b: "corrida travada" (guia: arrastar o mesmo dedo desenha a rota nova SEM PARAR a corrida). Velocidade antes, durante e depois do arrasto.
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 412, altura: 915, pref: { 'galapago-camera-auto': '0' } });
await j.passar(1000);
const est = () => j.ev(() => { const g = window.__GALAPAGO__; return { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32, corre: g.corpo.correndo(), t: g.tempo.segundos, z0: g.corpo.z }; });
await j.toque('touchStart', [[206, 600, 1]]);
for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[206, 600 - k * 40, 1]]); await j.passar(17); }
await j.toque('touchEnd', []); await j.passar(700);
const med = async (nome, ms, f) => { const a = await est(); if (f) await f(); else await j.passar(ms); const b = await est(); console.log(nome, 'm/s:', (Math.hypot(b.x - a.x, b.z - a.z) / (ms / 1000)).toFixed(2), 'correndo', a.corre, '→', b.corre); };
await med('trotando            ', 300);
await j.toque('touchStart', [[206, 500, 1]]); await j.passar(500);
await med('segurando (corrida) ', 300);
await j.toque('touchMove', [[206, 470, 1]]); await j.passar(170);
await med('arrastando o traço  ', 400, async () => { for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[206, 470 - k * 25, 1]]); await j.passar(50); } });
await j.toque('touchEnd', []); await j.passar(150);
await med('soltou              ', 300);
console.log(j.erros); await j.fechar(); process.exit(0);
