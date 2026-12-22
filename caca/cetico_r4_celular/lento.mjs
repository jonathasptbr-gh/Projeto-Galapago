// App instalado; só o index.html demora (a rede responde, mas tarde) ou dá 503. O resto da rede está normal.
import { servir } from '../r4_celular/servidor.mjs'; import { abrirChromium } from '../../tools/navegador.mjs';
import http from 'node:http';
const dorme = (ms) => new Promise((r) => setTimeout(r, ms)); let atraso = 0, erro = 0;
const { url: fonte } = await servir();
const s = http.createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname; if (p === '/') { if (erro) { r.writeHead(erro); return r.end('fora do ar'); } await dorme(atraso); }
  const f = await fetch(fonte + q.url.slice(1)); r.writeHead(f.status, { 'content-type': f.headers.get('content-type') ?? '' }); r.end(Buffer.from(await f.arrayBuffer()));
});
await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${s.address().port}/`;
const nav = await abrirChromium(); const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true });
let page = await ctx.newPage(); await page.goto(url); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60000 }); await page.close();
for (const [nome, a, er, off] of [['controle rápido', 0, 0, 0], ['controle sem rede', 0, 0, 1], ['index em 6 s', 6000, 0, 0], ['index em 20 s', 20000, 0, 0], ['503', 0, 503, 0]]) {
  atraso = a; erro = er; await ctx.setOffline(!!off); page = await ctx.newPage(); const t0 = Date.now(); page.goto(url).catch(() => {}); let em = null;
  while (Date.now() - t0 < 28000 && !(er && Date.now() - t0 > 8000)) { if (await Promise.race([page.evaluate(() => { const x = document.getElementById('abertura'); return !!x && !x.hidden; }).catch(() => false), dorme(1000)])) { em = Date.now() - t0; break; } await dorme(150); }
  console.log(`${nome}: abertura em ${em ?? 'NUNCA'} ms; ESPERADO poucos segundos (cópia guardada existe)`); await Promise.race([page.close(), dorme(2000)]);
}
process.exit(0);
