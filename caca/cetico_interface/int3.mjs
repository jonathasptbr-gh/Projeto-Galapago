// 1a visita com rede de celular (Mbps), semente 1234 digitada, entra apos N s; 2a sem rede. arg: segundos mbps
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
const N = +(process.argv[2] ?? 3), M = +(process.argv[3] ?? 20); const base = process.env.BASE;
const nav = await abrirChromium(); const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true });
await ctx.addInitScript(() => { const P = WebGL2RenderingContext.prototype; for (const f of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','drawRangeElements']) P[f] = () => {}; });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const abrir = async (s, lento) => { const p = await ctx.newPage(); if (lento) { const c = await ctx.newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: M * 125000, uploadThroughput: M * 125000 }); }
  await p.goto(base, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#aberturaForm', { state: 'visible' }); await p.fill('#sementeCampo', '1234'); await espera(s * 1000); const ctl = await p.evaluate(() => !!navigator.serviceWorker.controller); await p.tap('#sementeEntrar');
  await p.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 120000 }); await espera(4000); return [p, ctl]; };
const medir = (p) => p.evaluate(async () => { let sem = 0, com = 0; __GALAPAGO__.scene.traverse((o) => { if (o.isInstancedMesh && /^Folhas_/.test(o.userData.malha ?? '')) (o.geometry.getAttribute('position')?.count > 3 ? com++ : sem++); }); const k = await (await caches.open('galapago-web-arquivos')).keys(); return { com, sem, t3NoCache: k.filter((r) => /flora_t3/.test(r.url)).length }; });
const [a, ctl] = await abrir(N, true); console.log(`visita 1, ${M} Mbps, entrou em ${N} s, worker no controle ao entrar: ${ctl}`, await medir(a)); await espera(8000); console.log('8 s depois', await medir(a)); await a.close();
await ctx.setOffline(true); const [b] = await abrir(0); console.log('visita 2 sem rede: ESPERADO sem=0; OBTIDO', await medir(b));
await b.close(); await ctx.setOffline(false); const [c] = await abrir(0); await c.close(); await ctx.setOffline(true); const [d] = await abrir(0); console.log('CONTROLE (uma visita com rede no meio), sem rede:', await medir(d));
await nav.close(); process.exit(0);
