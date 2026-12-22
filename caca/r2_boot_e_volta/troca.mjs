// ALEATÓRIA / semente ruim na abertura e no link; Worker que cai já no boot
import { createRequire } from 'node:module'; import { servir } from '../clima_tempo/servidor.mjs'; import { abrirChromium } from '../../tools/navegador.mjs';
const base = await servir(); const nav = await abrirChromium(); const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage(); await p.addInitScript(() => { const P = WebGL2RenderingContext.prototype; for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[f] = () => {}; });
for (const s of ['-1', '99999999999', 'abc', '', '1.5', '-0', '1e3']) { await p.goto(base + '?semente=' + s, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1200); console.log('link', JSON.stringify(s), await p.evaluate(() => [document.getElementById('abertura').hidden, document.getElementById('sementeAviso').textContent, document.getElementById('sementeCampo').value])); }
await p.route(/prefetch_worker/, async (r) => { const q = await r.fetch(); await r.fulfill({ response: q, body: "self.onmessage=()=>{throw new Error('worker caiu no boot')};" }); });
await p.goto(base + '?semente=42'); await p.waitForFunction(() => window.__GALAPAGO__, null, { timeout: 60000 }).catch(() => console.log('nao abriu')); await p.waitForTimeout(5000);
console.log('Worker cai no boot:', await p.evaluate(() => { const e = document.getElementById('loading'); return [e.className, getComputedStyle(e).opacity, e.textContent, document.elementFromPoint(120, 240)?.id]; }));
await nav.close(); process.exit(0);
