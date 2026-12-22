// localStorage que LANÇA (cookies bloqueados) ou CHEIO: o jogo abre, abre cratera, sobrevive, abre ⚙ e muda opções sem erro?
import { servir } from './servidor.mjs'; import { abrirChromium } from '../../tools/navegador.mjs';
const { url } = await servir((p) => (p === '/sw.js' ? '404' : undefined)); const nav = await abrirChromium(); const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
for (const m of ['lanca', 'cheio']) { const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true }); const p = await ctx.newPage(); const er = []; p.on('pageerror', (e) => er.push(e.message)); p.on('console', (c) => c.type() === 'error' && er.push(c.text()));
  await p.addInitScript((m) => { for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'multiDrawArraysWEBGL']) if (WebGL2RenderingContext.prototype[f]) WebGL2RenderingContext.prototype[f] = () => {};
    if (m === 'lanca') for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('negado', 'SecurityError'); } }); else Storage.prototype.setItem = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; }, m);
  await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => !document.getElementById('abertura').hidden, null, { timeout: 30000 }); await p.evaluate(() => document.getElementById('sementeEntrar').click());
  await p.waitForFunction(() => window.__GALAPAGO__, null, { timeout: 60000 }); await dorme(2500);
  await p.evaluate(() => __GALAPAGO__.editarRelevo('cratera')); await dorme(2500);
  console.log(m, await p.evaluate(async () => { const s = []; for (const id of ['config', 'sobrevivencia', 'cameraAuto', 'puloAuto', 'somLigado', 'modo']) { const e = document.getElementById(id); if (!e) { s.push(id + ' ?'); continue; } e.click(); await new Promise((r) => setTimeout(r, 300)); s.push(id + '=' + e.textContent); } return { crat: __GALAPAGO__.edicoesRelevo.length, tela: document.getElementById('loading').className, s }; }), 'erros', er); await ctx.close(); }
process.exit(0);
