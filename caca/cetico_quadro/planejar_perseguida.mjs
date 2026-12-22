// Cético QUADRO-3: velocidade antes / durante / depois do traço com o dedo, a partir de rota já em curso; semente 7. Controle: soltar na hora.
import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const j = await abrir({ base: await servir(), semente: 7, largura: 412, altura: 915, pref: { 'galapago-camera-auto': '0' } });
await j.passar(1000);
const est = () => j.ev(() => { const g = window.__GALAPAGO__; return [g.origem.x + g.corpo.pos.x / 32, g.origem.y + g.corpo.pos.y / 32, g.corpo.correndo(), g.corpo.energia, g.tempo.segundos]; });
const med = async (n, f) => { const a = await est(); const ms = await f(); const b = await est(); console.log(n, 'm/s', (Math.hypot(b[0]-a[0], b[1]-a[1]) / ms * 1000).toFixed(2), 'correndo', a[2], b[2], 'energia', a[3], b[3], 'relogio/s', ((b[4]-a[4]) / ms * 1000).toFixed(0)); };
const risca = async (x0, y0, dx, dy, n, dt) => { await j.toque('touchStart', [[x0, y0, 1]]); for (let k = 1; k <= n; k++) { await j.toque('touchMove', [[x0 + dx * k, y0 + dy * k, 1]]); await j.passar(dt); } };
await risca(206, 650, 0, -45, 10, 17); await j.toque('touchEnd', []); await j.passar(500);
await med('trote, dedo solto', async () => { await j.passar(500); return 500; });
await risca(206, 650, 0, -40, 5, 40); // novo traço já andando
await med('trote, desenhando', async () => { for (let k = 6; k <= 15; k++) { await j.toque('touchMove', [[206, 650 - 30 * k, 1]]); await j.passar(50); } return 500; });
await j.toque('touchEnd', []); await j.passar(150);
await med('trote, soltou     ', async () => { await j.passar(500); return 500; });
await j.toque('touchStart', [[206, 600, 1]]); await j.passar(450);
await med('corrida segurando ', async () => { await j.passar(400); return 400; });
for (let k = 1; k <= 4; k++) { await j.toque('touchMove', [[206, 600 - 25 * k, 1]]); await j.passar(50); }
await med('corrida arrastando', async () => { for (let k = 5; k <= 10; k++) { await j.toque('touchMove', [[206, 600 - 25 * k, 1]]); await j.passar(50); } return 300; });
await j.toque('touchEnd', []); await j.passar(100);
await med('corrida soltou    ', async () => { await j.passar(300); return 300; });
console.log(j.erros); await j.fechar(); process.exit(0);
