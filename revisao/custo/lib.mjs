// Bancada da área custo: abre ${ALVO}/web/dist, conta desenho por passe e categoria, CPU por quadro, heap.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
let PW = null; // uma cópia só do Playwright por processo
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/json', '.png': 'image/png' };
const servir = (raiz) => new Promise((ok) => {
  const s = http.createServer(async (q, r) => {
    let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p === '/') p = '/index.html';
    try { const b = await readFile(join(raiz, p)); r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
  }); s.unref();
  s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/`));
});
export async function abrir(ALVO, { semente = 42, xz = null, pref = {}, largura = 412, altura = 915, interno = false, query = '' } = {}) {
  const { chromium } = PW ??= createRequire(`${ALVO}/web/`)('@playwright/test');
  const nav = await chromium.launch({ channel: 'chromium', executablePath: process.env.GALAPAGO_CHROMIUM, headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const url = await servir(`${ALVO}/web/dist/`);
  const ctx = await nav.newContext({ viewport: { width: largura, height: altura }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage(); const erros = [];
  page.on('pageerror', (e) => erros.push(e.stack ?? e.message)); page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
  await page.addInitScript(({ pref, interno }) => {
    if (!sessionStorage.getItem('c')) { sessionStorage.setItem('c', '1'); for (const [k, v] of Object.entries(pref)) localStorage.setItem(k, v); }
    const c = window.__c = { virtual: false, fila: new Map(), t: 0, n: 1e6, i0: 0, ouvintes: 0, progs: 0, ultimos: [] };
    const P = WebGL2RenderingContext.prototype;
    let sem = 12345; Math.random = () => { sem = (sem + 0x6d2b79f5) | 0; let t = Math.imul(sem ^ (sem >>> 15), 1 | sem); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    c.nulo = true; // false = desenha de verdade
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) { const v = P[f]; P[f] = function (...a) { if (!c.nulo) return v.apply(this, a); }; }
    const lp = P.linkProgram; P.linkProgram = function (p) { c.progs++; return lp.call(this, p); };
    const ae = EventTarget.prototype.addEventListener, re = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (...a) { c.ouvintes++; return ae.apply(this, a); };
    EventTarget.prototype.removeEventListener = function (...a) { c.ouvintes--; return re.apply(this, a); };
    const agora = performance.now.bind(performance); c.agora = agora;
    const raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window);
    // interno: dentro do quadro o relógio anda com o tempo real (os orçamentos em ms funcionam)
    performance.now = () => (c.virtual ? c.t + (interno && c.i0 ? agora() - c.i0 : 0) : agora());
    window.requestAnimationFrame = (f) => { const id = ++c.n; c.fila.set(id, f); if (!c.virtual) raf((t) => { if (!c.virtual && c.fila.delete(id)) f(t); }); return id; };
    window.cancelAnimationFrame = (id) => { c.fila.delete(id); caf(id); };
    c.ligar = () => { c.t = agora(); c.virtual = true; };
    c.quadro = (dt) => { c.t += dt; const fs = [...c.fila.values()]; c.fila.clear(); c.i0 = agora(); for (const f of fs) f(c.t); const d = agora() - c.i0; c.i0 = 0; return d; };
    c.passar = async (ms, dt) => { let k = 0; for (let s = 0; s < ms - 1e-6; s += dt) { c.quadro(dt); if (++k % 8 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  }, { pref, interno });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  const t0 = Date.now();
  await page.goto(`${url}?semente=${semente}${xz ? `&x=${xz[0]}&z=${xz[1]}` : ''}${query}`, { waitUntil: 'domcontentloaded' });
  const olho = process.env.OLHO && setInterval(async () => console.log(((Date.now() - t0) / 1000) | 0, await page.evaluate(() => document.querySelector('#loading')?.className + '|' + document.querySelector('#loading')?.textContent.slice(0, 80)).catch((e) => e.message), erros.slice(0, 2)), 5000);
  await page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 170_000 }); clearInterval(olho);
  await page.evaluate(() => {
    const g = window.G = window.__GALAPAGO__, c = window.__c; c.ligar();
    const PX = window.PX = 32, r = g.pipeline.renderer;
    c.conta = null;
    const cat = (o, m) => { let n = o.name || o.parent?.name || o.type; return n.split(':').slice(0, 2).join(':').replace(/[-_]?\d+.*$/, '') || o.type; };
    const alvo = () => { const a = r.getRenderTarget(); return a ? (a.texture?.name || (a.depthTexture ? 'd' : 'rt')) + a.width : 'tela'; };
    const rb = r.renderBufferDirect;
    r.renderBufferDirect = function (cam, cena, geo, mat, obj, grp) {
      const i = r.info.render, a = i.calls, b = i.triangles; rb.call(this, cam, cena, geo, mat, obj, grp);
      if (c.conta) { const k = alvo() + '|' + cat(obj, mat); const e = c.conta[k] ??= [0, 0, 0]; e[0] += i.calls - a; e[1] += i.triangles - b; e[2] += obj.isInstancedMesh ? obj.count : (geo.isInstancedBufferGeometry ? (geo.instanceCount === Infinity ? 1 : geo.instanceCount) : 1); }
    };
    window.mundoPos = () => ({ x: g.origem.x + g.corpo.pos.x / PX, z: g.origem.y + g.corpo.pos.y / PX });
    window.por = (x, z) => { g.corpo.cancelarRota(); g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado'; g.corpo.pos = { x: (x - g.origem.x) * PX, y: (z - g.origem.y) * PX }; g.corpo.olhar = { x: 0, y: -1 }; g.rig.yaw = 0; };
    window.ir = (x, z, fator) => { const a = mundoPos(), p = []; for (let i = 1; i <= 24; i++) p.push({ x: (a.x + (x - a.x) * i / 24 - g.origem.x) * PX, y: (a.z + (z - a.z) * i / 24 - g.origem.y) * PX }); return g.corpo.comandar({ acao: 'mover', alvo: p[23], pontos: p }, g.mundo, g.alvos); };
    window.livre = (x, z) => { const p = { x: (x - g.origem.x) * PX, y: (z - g.origem.y) * PX }, cc = g.mundo.celulaDe(p); return g.mundo.dentro(cc) && g.mundo.bloqueio(cc, 'superficie') !== 'terreno' && g.profundidadeAgua(x, z) < 0.04; };
    window.seg = () => g.corpo.comandar({ acao: 'segurar' }, g.mundo, g.alvos);
    // corredor reto livre e seco de L m, o mais perto do meio da janela
    window.corredor = (L) => { const o = g.origem, s = (x, z) => ({ x: (x - o.x) * PX, y: (z - o.y) * PX }); let best = null, bd = 1e9;
      for (let x = o.x + 14; x < o.x + 66; x += 1) for (let z = o.y + 14; z < o.y + 66; z += 1) for (let a = 0; a < 8; a++) {
        const x1 = x + Math.cos(a * Math.PI / 4) * L, z1 = z + Math.sin(a * Math.PI / 4) * L; if (x1 < o.x + 14 || z1 < o.y + 14 || x1 > o.x + 66 || z1 > o.y + 66) continue;
        const d = Math.hypot((x + x1) / 2 - (o.x + 40), (z + z1) / 2 - (o.y + 40)); if (d >= bd) continue;
        let bom = g.mundo.caminhoLivre(s(x, z), s(x1, z1), 'superficie');
        for (let k = 0; bom && k <= L; k += 0.5) { const t = k / L; if (g.profundidadeAgua(x + (x1 - x) * t, z + (z1 - z) * t) > 0) bom = false; }
        if (bom) { bd = d; best = { x, z, x1, z1 }; } }
      return best; };
    window.gc2 = async () => { for (let k = 0; k < 3; k++) { gc(); await new Promise((r) => setTimeout(r, 50)); } return performance.memory.usedJSHeapSize; };
    window.pronta = async (n = 400) => { for (let k = 0; k < n; k++) { c.quadro(1000 / 60); await new Promise((r) => setTimeout(r, 0)); const q = g.registro ? null : null; if (k > 20 && !g.corpo.emRota?.()) { if (++window.__est > 20) break; } } };
  });
  return { page, ctx, cdp, erros, url, bootMs: Date.now() - t0, ev: (f, a) => page.evaluate(f, a), passar: (ms, dt = 1000 / 60) => page.evaluate(([m, d]) => window.__c.passar(m, d), [ms, dt]), fechar: () => nav.close() };
}
export const mediana = (l) => { const o = [...l].sort((a, b) => a - b); return o.length % 2 ? o[o.length >> 1] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2; };
