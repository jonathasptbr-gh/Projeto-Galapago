// Bancada dos saves: UM endereço que serve o dist de várias versões (como o Pages), com regras de falha por pedido.
//   const s = await servidor({ v: '<pasta do dist>' }); s.dist = outra; s.regra = (p, q) => undefined | '404' | 'corta' | 'mudo' | <ms de atraso>
//   const n = await navegador({ sw: true }); const p = await n.pagina(url, { espera: true })
// Precisa de ALVO (cópia do repositório) só para achar o Playwright e tools/navegador.mjs.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { readdirSync, existsSync } from 'node:fs'; import { extname, join } from 'node:path';
export const S = process.env.SCRATCH ?? new URL('../../../', import.meta.url).pathname.replace(/\/$/, '');
const ALVO = process.env.ALVO ?? `${S}/atual`;
const { abrirChromium } = await import(`${ALVO}/tools/navegador.mjs`);
export const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
export const DIST = Object.fromEntries([['0.1.342', `${S}/base/web/dist`], ['atual', `${S}/atual/web/dist`],
  ...(existsSync(`${S}/wt-saves`) ? readdirSync(`${S}/wt-saves`).map((v) => [v, `${S}/wt-saves/${v}/web/dist`]) : [])]);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.ogg': 'audio/ogg' };
export async function servidor(dist) {
  const o = { dist, regra: () => undefined, pedidos: [], url: '' };
  const s = http.createServer(async (q, r) => {
    let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
    o.pedidos.push(p + new URL(q.url, 'http://x').search);
    const a = o.regra(p, q);
    if (a === 'mudo') return;
    if (a === '404') { r.writeHead(404); return r.end(); }
    if (typeof a === 'number') await dorme(a);
    let b; try { b = await readFile(join(o.dist, p)); } catch { o.faltou ??= []; o.faltou.push(p); r.writeHead(404); return r.end(); }
    const h = { 'content-type': T[extname(p)] ?? 'application/octet-stream', 'content-length': b.length, 'cache-control': o.cache ?? (p.endsWith('.html') || p.endsWith('sw.js') ? 'no-store' : 'max-age=600') };
    r.writeHead(200, h);
    if (a === 'corta') { r.write(b.subarray(0, b.length >> 1)); return setTimeout(() => q.socket.destroy(), 200); }
    r.end(b);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  o.url = `http://127.0.0.1:${s.address().port}/`;
  return o;
}
export async function navegador({ sw = false, pref = {} } = {}) {
  const nav = await abrirChromium();
  const ctx = await nav.newContext({ viewport: { width: 240, height: 480 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: sw ? 'allow' : 'block' });
  await ctx.addInitScript((pref) => {
    const P = WebGL2RenderingContext.prototype;
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'multiDrawArraysWEBGL']) if (P[f]) P[f] = () => {};
    try { if (!localStorage.getItem('prova-inicio')) { localStorage.setItem('prova-inicio', '1'); for (const [k, v] of Object.entries(pref)) localStorage.setItem(k, v); } } catch { /* about:blank */ }
  }, pref);
  const erros = [], avisos = [];
  return {
    nav, ctx, erros, avisos,
    async pagina(url, { espera = true, limite = 90000 } = {}) {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') erros.push(m.text().slice(0, 200)); if (m.type() === 'warning' && /E5c|GALAPAGO/.test(m.text())) avisos.push(m.text().slice(0, 200)); });
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: limite }).catch((e) => { if (espera) throw e; });
      if (espera) await pronto(p, limite);
      return p;
    },
    fechar: () => nav.close(),
  };
}
export const pronto = (p, limite = 90000) => p.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: limite });
export const versaoDe = (p) => p.evaluate(() => document.getElementById('versaoInfo')?.textContent);
export const guardado = (p) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
export const clicar = (p, id) => p.evaluate((i) => { const b = document.getElementById(i); if (!b) return false; b.click(); return true; }, id);
export const esconder = (p, sim = true) => p.evaluate((sim) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (sim ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, sim);
/** Diferença campo a campo de dois objetos: caminho -> [antes, depois]. */
export function diferenca(a, b, c = '', out = {}) {
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diferenca(a[k], b[k], c ? `${c}.${k}` : k, out); return out; }
  if (JSON.stringify(a) !== JSON.stringify(b)) out[c] = [a, b];
  return out;
}
