// Site fala por um intermediário TCP; a queda derruba TODAS as conexões vivas e recusa novas por 1,5 s (troca de antena), depois volta.
// uso: node atualiza.mjs <regex do arquivo em curso> [segundos de queda]   ; 1ª visita, worker ligado, abertura e ENTRAR por toque. Sem regex = controle.
import http from 'node:http'; import { servir } from '../r4_celular/servidor.mjs'; import { abrirChromium } from '../../tools/navegador.mjs';
const alvo = process.argv[2] ? new RegExp(process.argv[2]) : null, seg = Number(process.argv[3] ?? 1.5); const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const { url: fonte } = await servir(); let fora = false, jaCaiu = false; const vivos = new Set(), ped = {};
const s = http.createServer(async (q, r) => {
  const nome = q.url.split('?')[0].split('/').pop() || 'index.html'; ped[nome] = (ped[nome] ?? 0) + 1;
  const f = await fetch(fonte + q.url.slice(1)); const b = Buffer.from(await f.arrayBuffer());
  r.writeHead(f.status, { 'content-type': f.headers.get('content-type') ?? '', 'content-length': b.length });
  for (let i = 0; i < b.length; i += 65536) { // ~1,3 MB/s por arquivo
    if (r.destroyed) return; r.write(b.subarray(i, i + 65536));
    if (alvo && !jaCaiu && alvo.test(nome)) { jaCaiu = true; fora = true; console.log(`rede cai baixando ${nome}, ${vivos.size} conexões`); await dorme(150); for (const c of vivos) c.destroy(); setTimeout(() => { fora = false; console.log('rede voltou'); }, seg * 1000); return; }
    await dorme(50);
  } r.end();
});
s.on('connection', (c) => { if (fora) return c.destroy(); vivos.add(c); c.on('close', () => vivos.delete(c)); });
await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${s.address().port}/`;
const nav = await abrirChromium(); const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true }); const page = await ctx.newPage();
await page.addInitScript(() => { for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) WebGL2RenderingContext.prototype[f] = () => {}; });
page.goto(url).catch(() => {});
let tocou = false, e; const t0 = Date.now();
while (Date.now() - t0 < 70000) {
  e = await page.evaluate(() => { const l = document.getElementById('loading'), a = document.getElementById('abertura'); return { tela: l?.className, texto: l?.textContent, aberturaVisivel: !!a && !a.hidden, jogo: !!window.__GALAPAGO__, botoes: l?.querySelectorAll('button').length, sw: !!navigator.serviceWorker.controller }; }).catch(() => null);
  if (e?.aberturaVisivel && !tocou) { tocou = true; await page.tap('#sementeEntrar'); console.log('tocou ENTRAR; worker no comando:', e.sw); }
  if (e?.jogo && e.tela === 'off') break; await dorme(100);
}
console.log(`${alvo ?? 'controle'} aos ${Math.round((Date.now() - t0) / 1000)} s:`, JSON.stringify(e)); console.log('pedidos', JSON.stringify(Object.fromEntries(Object.entries(ped).filter(([n]) => /index|three|Lobo/.test(n))))); console.log('ESPERADO: jogo:true ou um botão');
process.exit(0);
