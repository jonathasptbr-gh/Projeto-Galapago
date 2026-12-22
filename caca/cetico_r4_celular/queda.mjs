// A rede do APARELHO cai 1,5 s (CDP offline) e volta, com 4G simulado, o service worker ligado e o caminho do jogador (tela de abertura, toque em ENTRAR).
// uso: node queda.mjs codigo|lobo|controle|depois   (controle: sem queda; depois: queda igual, mas com o worker já no comando)
import { abrirPreview, abrirChromium } from '../../tools/navegador.mjs';
const modo = process.argv[2]; const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const url = await abrirPreview(); const nav = await abrirChromium();
const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable');
const rede = (offline) => cdp.send('Network.emulateNetworkConditions', { offline, latency: 60, downloadThroughput: 700e3, uploadThroughput: 3e5 });
await rede(false);
const ped = {}, falhou = []; page.on('request', (r) => { const n = new URL(r.url()).pathname.split('/').pop(); ped[n] = (ped[n] ?? 0) + 1; });
page.on('requestfailed', (r) => falhou.push(`${new URL(r.url()).pathname.split('/').pop()} ${r.failure()?.errorText}`));
const queda = async () => { console.log('rede cai'); await rede(true); await dorme(1500); await rede(false); console.log('rede voltou'); };
const espera = (re) => page.waitForRequest((r) => re.test(r.url()), { timeout: 60000 });
await page.addInitScript(() => { for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) WebGL2RenderingContext.prototype[f] = () => {}; });
const pjs = espera(/assets\/index-.*js/); page.goto(url).catch(() => {}); await pjs;
if (modo === 'codigo') { await dorme(200); await queda(); }
else {
  await page.waitForSelector('#sementeEntrar', { state: 'visible', timeout: 60000 });
  await page.fill('#sementeCampo', '7');
  if (modo === 'depois') { await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 }); console.log('worker no comando'); }
  const pl = espera(/Lobo\.glb/); await page.tap('#sementeEntrar'); 
  if (modo !== 'controle') { await pl; await dorme(150); await queda(); }
}
const t0 = Date.now(); let e;
while (Date.now() - t0 < 50000) { e = await page.evaluate(() => { const l = document.getElementById('loading'); return { classe: l?.className, texto: l?.textContent, abertura: !document.getElementById('abertura')?.hidden, jogo: !!window.__GALAPAGO__, botoes: l?.querySelectorAll('button').length, online: navigator.onLine }; }).catch(() => null); if (e?.jogo && e.classe === 'off') break; await dorme(1000); }
console.log(modo, `${Math.round((Date.now() - t0) / 1000)} s depois:`, JSON.stringify(e)); console.log('falharam:', falhou.join(' | ') || 'nenhum');
console.log('pedidos:', JSON.stringify(Object.fromEntries(Object.entries(ped).filter(([n]) => /index-|Lobo|three/.test(n)))));
console.log('ESPERADO: jogo:true ou abertura:true, ou um botão');
process.exit(0);
