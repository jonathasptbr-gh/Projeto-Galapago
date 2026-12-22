// PWA: 1a visita com rede -> fecha -> abre SEM rede. O que falta?
import { abrir } from '../jogo.mjs';
const j = await abrir({ base: process.env.BASE,  semente: 42, relogio: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
await j.page.evaluate(() => navigator.serviceWorker.ready);
for (let i=0;i<40 && !(await j.ev(()=>!!navigator.serviceWorker.controller));i++) await espera(500);
await espera(4000);
const cache = () => j.ev(async () => { const c = await caches.open('galapago-web-arquivos'); const k = (await c.keys()).map((r) => new URL(r.url).pathname); return { n: k.length, t3: k.filter((x) => /flora_t3/.test(x)), ogg: k.filter((x) => /ogg/.test(x)).length }; });
console.log('visita 1: controlada', await j.ev(()=>!!navigator.serviceWorker.controller), await cache(), 'sons', (await j.ev(() => __GALAPAGO__.som())).bytes);
if (process.argv[2] === 'duas') { await j.recarregar(); await espera(5000); console.log('visita 2 com rede', await cache()); }
await j.ctx.setOffline(true);
const msgs = []; j.page.on('console', (m) => { if (['warning','error'].includes(m.type())) msgs.push(m.text().slice(0, 160)); });
await j.recarregar(); await espera(4000);
await j.toque('touchStart', [[200,300,1]]); await j.toque('touchEnd', []); await espera(1500); await j.passar(300);
const f = await j.ev(() => { let nada=0, com=0; __GALAPAGO__.scene.traverse((o) => { if (o.isInstancedMesh && /^Folhas_/.test(o.userData.malha ?? '')) (o.geometry.getAttribute('position')?.count > 3 ? com++ : nada++); }); return { copasSemMalha: nada, copasComMalha: com, som: __GALAPAGO__.som().decodificados }; });
console.log('sem rede:', f); console.log([...new Set(msgs)].slice(0, 12)); await j.fechar(); process.exit(0);
