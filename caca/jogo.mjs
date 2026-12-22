// Bancada da caça a bugs: abre o jogo de verdade (web/dist) no Chromium.
//   const j = await abrir({ semente: 42, desenho: false, largura: 240, altura: 480, pref: {'galapago-x':'1'}, query: 'debug=1' });
//   await j.ev(() => window.__GALAPAGO__.corpo.pos)      // avalia na página
//   await j.passar(1000, 16.7)  // relógio virtual: avança N ms de jogo em quadros de dt ms
//   await j.toque('touchStart', [[x,y,id],...])  // CDP: touchStart/Move/End/Cancel; lista = dedos que FICAM na tela
//   j.erros                      // pageerror + console.error
//   await j.fechar()
// desenho:false troca os gl.draw* por nada (rápido; as contas de CPU, os
// uniforms e os buffers seguem de verdade). relogio:true (padrão) segura o
// requestAnimationFrame e o performance.now depois do boot.
import { abrirPreview, abrirChromium } from '../tools/navegador.mjs';

export async function abrir(o = {}) {
  const { semente = 42, desenho = false, largura = 240, altura = 480, pref = {}, query = '', relogio = true, base } = o;
  const url = base ?? await abrirPreview();
  const nav = await abrirChromium();
  const ctx = await nav.newContext({ viewport: { width: largura, height: altura }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(`console: ${m.text()}`); });
  await page.addInitScript(({ pref, desenho, relogio }) => {
    if (!sessionStorage.getItem('caca')) { // só na 1ª abertura: reload preserva o save
      sessionStorage.setItem('caca', '1');
      for (const [k, v] of Object.entries(pref)) localStorage.setItem(k, v);
    }
    window.__caca = { desenho, virtual: false, fila: new Map(), t: 0, n: 1e6 };
    const c = window.__caca;
    const P = WebGL2RenderingContext.prototype;
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'multiDrawArraysWEBGL']) {
      const velho = P[f];
      if (velho) P[f] = function (...a) { if (c.desenho) return velho.apply(this, a); };
    }
    if (relogio) {
      const agora = performance.now.bind(performance);
      const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
      performance.now = () => (c.virtual ? c.t : agora());
      window.requestAnimationFrame = (f) => {
        const id = ++c.n;
        c.fila.set(id, f);
        if (!c.virtual) raf((t) => { if (!c.virtual && c.fila.delete(id)) f(t); });
        return id;
      };
      window.cancelAnimationFrame = (id) => { c.fila.delete(id); caf(id); };
      c.ligar = () => { c.t = agora(); c.virtual = true; };
      c.quadro = (dt) => { c.t += dt; const fs = [...c.fila.values()]; c.fila.clear(); for (const f of fs) f(c.t); };
      c.passar = async (ms, dt) => {
        let k = 0;
        for (let s = 0; s < ms - 1e-6; s += dt) { c.quadro(dt); if (++k % 8 === 0) await new Promise((r) => setTimeout(r, 0)); }
      };
    }
  }, { pref, desenho, relogio });
  await page.goto(`${url}?semente=${semente}${query ? `&${query}` : ''}`, { waitUntil: 'domcontentloaded' });
  const pronto = async () => {
    await page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 120_000 });
    if (relogio) await page.evaluate(() => window.__caca.ligar());
  };
  await pronto();
  const cdp = await ctx.newCDPSession(page);
  return {
    page, erros, url, ctx,
    ev: (f, a) => page.evaluate(f, a),
    passar: (ms, dt = 1000 / 60) => page.evaluate(([m, d]) => window.__caca.passar(m, d), [ms, dt]),
    toque: (type, pontos) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pontos.map(([x, y, id = 0]) => ({ x, y, id })) }),
    recarregar: async () => { await page.reload({ waitUntil: 'domcontentloaded' }); await pronto(); },
    fechar: () => nav.close(),
  };
}
