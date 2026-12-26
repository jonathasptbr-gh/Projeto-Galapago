import { servir } from './serv.mjs';
import { abrirChromium } from '/home/user/Projeto-Galapago/tools/navegador.mjs';
import { writeFileSync } from 'node:fs';
export const SAIDA = '/tmp/claude-0/s/252021847031/scratchpad/fotos';
export async function abrir({ x, z, semente = 42, w = 480, h = 480, dsf = 1 }) {
  const base = await servir(process.env.DIST ?? '/tmp/claude-0/s/252021847031/scratchpad/dist4');
  const b = await abrirChromium();
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  const erros = [];
  p.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) erros.push(m.text().slice(0, 600)); });
  p.on('pageerror', (e) => erros.push(e.message));
  await p.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.__preso = false; window.__fila = [];
    window.requestAnimationFrame = (f) => (window.__preso ? (window.__fila.push(f), 0) : raf(f));
  });
  const u = new URL(base);
  u.searchParams.set('semente', semente); u.searchParams.set('debug', '1'); if (process.env.SRGB) u.searchParams.set('srgb', '1');
  if (x !== undefined) { u.searchParams.set('x', Math.round((x - 40) / 16) * 16); u.searchParams.set('z', Math.round((z - 40) / 16) * 16); }
  await p.goto(u.href);
  await p.waitForFunction(() => { if (document.querySelector("#loading")?.className.includes("err")) throw new Error(document.querySelector("#loading").textContent); return window.__GALAPAGO__?.lc7?.micro && document.querySelector('#loading')?.classList.contains("off"); }, null, { timeout: 60000 });
  await p.evaluate(() => {
    window.__preso = true;
    const G = window.__GALAPAGO__, L = G.lc7;
    let t = performance.now();
    window.andar = (n = 1, dt = 33) => { for (let i = 0; i < n; i++) { t += dt; L.quadro(t); } };
    // Anda sem pagar o desenho.
    window.andarCego = (n, dt = 33) => { const r = G.pipeline.render; G.pipeline.render = () => {}; try { andar(n, dt); } finally { G.pipeline.render = r; } };
    window.hora = (dia, hora, est = 0) => { G.tempo.pularPara({ estacao: est, diaDaEstacao: dia, hora }); G.tempo.definirVelocidade(0); };
    document.querySelectorAll('body > *:not(canvas)').forEach((e) => { if (!e.querySelector('canvas')) e.style.visibility = 'hidden'; });
    window.ler = () => {
      const gl = G.pipeline.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, a = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a;
    };
    window.desenhar = () => { G.pipeline.render(G.scene, L.cam()); return ler(); };
  });
  return { p, b, erros };
}
/** PNG a partir do quadro, sem depender do compositor. */
export async function foto(p, nome) {
  const url = await p.evaluate(() => {
    const G = window.__GALAPAGO__, a = desenhar(), gl = G.pipeline.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(a.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
    x.putImageData(im, 0, 0); return c.toDataURL('image/png');
  });
  writeFileSync(`${SAIDA}/${nome}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
