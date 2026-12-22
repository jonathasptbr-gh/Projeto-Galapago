// uso: node rede.mjs <trecho do nome do arquivo> [corta|404] ; a rede cai UMA vez no download desse arquivo (1ª visita) e volta logo depois.
import { servir } from './servidor.mjs'; import { abrirChromium } from '../../tools/navegador.mjs';
const [alvo, modo = 'corta'] = process.argv.slice(2);
let falhas = 0, pedidos = 0;
const { url } = await servir((p) => { if (!p.includes(alvo)) return; pedidos++; if (falhas === 0 || process.env.SEMPRE) { falhas++; return modo; } });
const nav = await abrirChromium(); const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.addInitScript(() => { for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'multiDrawArraysWEBGL']) if (WebGL2RenderingContext.prototype[f]) WebGL2RenderingContext.prototype[f] = () => {}; });
const t0 = Date.now(); await page.goto(url + '?semente=42', { waitUntil: 'domcontentloaded' });
const est = () => page.evaluate(() => { const l = document.getElementById('loading'); const g = window.__GALAPAGO__; let nada = 0, com = 0; g?.scene.traverse((o) => { if (o.isInstancedMesh && /^Folhas_/.test(o.userData.malha ?? '')) (o.geometry.getAttribute('position')?.count > 3 ? com++ : nada++); });
  const r = l.getBoundingClientRect(); return { jogo: !!g, tela: l.className, texto: l.textContent, botoesNaTela: l.querySelectorAll('button').length, tocaEm: document.elementFromPoint(120, 240)?.id, copasSemFolha: nada, copasComFolha: com }; });
for (const s of [12, 25, 45]) { await new Promise((r) => setTimeout(r, Math.max(0, t0 + s * 1000 - Date.now()))); const e = await est(); console.log(`${s} s`, JSON.stringify(e)); if (e.jogo && s > 20) break; }
console.log(`${alvo}: falhou ${falhas}x, pedido ${pedidos}x (ESPERADO: nova tentativa ou botão de tentar; pedidos ≥ 2)`);
await nav.close(); process.exit(0);
