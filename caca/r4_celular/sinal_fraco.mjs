// PWA já instalada e com a cópia offline inteira. Reabre com: rede normal | sem rede | servidor 503 | sinal fraco (conecta e não responde).
import { servir } from './servidor.mjs'; import { abrirChromium } from '../../tools/navegador.mjs';
let modo = 'normal'; const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const { url } = await servir(() => (modo === 'mudo' ? 'mudo' : modo === '404' ? '404' : undefined));
const nav = await abrirChromium(); const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true });
let page = await ctx.newPage(); await page.goto(url); // tela de abertura: não monta o jogo, só instala
await page.evaluate(() => navigator.serviceWorker.ready); for (let i = 0; i < 40 && !(await page.evaluate(() => !!navigator.serviceWorker.controller)); i++) await dorme(250);
console.log('cache pronto:', await page.evaluate(async () => (await (await caches.open('galapago-web-arquivos')).keys()).length), 'arquivos');
await page.close();
for (const m of ['normal', 'offline', '404', 'mudo']) {
  modo = m; await ctx.setOffline(m === 'offline'); page = await ctx.newPage(); const t0 = Date.now();
  page.goto(url).catch(() => {}); let em = null;
  const lim = m === 'mudo' ? 60000 : 15000;
  while (Date.now() - t0 < lim) { const v = await Promise.race([page.evaluate(() => { const a = document.getElementById('abertura'); return !!a && !a.hidden; }).catch(() => false), dorme(1000).then(() => false)]); if (v) { em = Date.now() - t0; break; } await dorme(200); }
  console.log(`${m}: tela de abertura em ${em === null ? `NUNCA (esperou ${lim / 1000} s; url ${page.url()})` : em + ' ms'}`);
  await Promise.race([page.close(), dorme(3000)]);
}
process.exit(0);
