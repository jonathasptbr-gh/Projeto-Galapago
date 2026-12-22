// O mesmo gesto a 60, 30, 20 fps e irregular (16-70 ms): distância, estamina, necessidades, câmera.
import { abrir } from '../jogo.mjs'; import { servir } from './servidor.mjs';
const { url } = await servir((p) => (p === '/sw.js' ? '404' : undefined));
const j = await abrir({ base: url, largura: 360, altura: 800, pref: { 'galapago-sobrevivencia': '1' } }); await j.passar(300);
const P0 = await j.ev(() => ({ ...__GALAPAGO__.corpo.pos }));
for (const [n, dts] of [['60', [16.667]], ['30', [33.333]], ['20', [50]], ['irregular', [16.7, 33.3, 16.7, 70, 25, 16.7]]]) {
  await j.ev((p) => { const c = __GALAPAGO__.corpo; c.cancelarRota(); c.cancelarSegurar(); c.pos = { ...p }; c.energia = 1; c.olhar = { x: 0, y: -1 }; }, P0); await j.passar(1500);
  const a = await j.ev(() => ({ p: { ...__GALAPAGO__.corpo.pos }, s: __GALAPAGO__.tempo.segundos }));
  await j.toque('touchStart', [[180, 560, 1]]); for (let k = 1; k <= 20; k++) { await j.toque('touchMove', [[180, 560 - k * 14, 1]]); await j.passar(17); } await j.toque('touchEnd', []);
  await j.toque('touchStart', [[180, 420, 2]]); const r = await j.ev(async (dts) => { const w = __caca; let t = 0, i = 0, m = null; const c = __GALAPAGO__.corpo; const o = []; while (t < 3000) { const d = dts[i++ % dts.length]; w.quadro(d); t += d; if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0)); } return { t, en: +c.energia.toFixed(3), sp: c._sprint, x: c.pos.x, y: c.pos.y, s: __GALAPAGO__.tempo.segundos }; }, dts); await j.toque('touchEnd', []);
  console.log(n, 'andou', (Math.hypot(r.x - a.p.x, r.y - a.p.y) / 32).toFixed(2), 'm; energia', r.en, 'sprint', r.sp, 'relógio', Math.round(r.s - a.s)); }
console.log(j.erros.slice(1)); await j.fechar(); process.exit(0);
