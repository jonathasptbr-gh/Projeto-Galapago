// Prova de "jogo igual": relógio na mão, desenho nulo e impressão digital, quadro a quadro, de TUDO o que o jogo
// manda à GPU (uniforms, buffers, texturas, ordem dos draws) e do estado do corpo. Uso: node fita.mjs <dist> <saida.json> [quadros]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
const [dist, saida, nq = '150'] = process.argv.slice(2);
const req = createRequire('/home/user/Projeto-Galapago/web/package.json');
const { chromium } = req('@playwright/test');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/json' };
const srv = createServer((q, r) => {
  let p = join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html';
  if (!existsSync(p) || !statSync(p).isFile()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' }); r.end(readFileSync(p));
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const t0 = Date.now(), url = `http://127.0.0.1:${srv.address().port}/?semente=42`;
const b = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
page.on('pageerror', (e) => console.log('ERRO', e.message));
await page.addInitScript(() => {
  let agora = 1000, fila = [], idr = 0;
  const real = performance.now.bind(performance), rafReal = window.requestAnimationFrame.bind(window);
  performance.now = () => agora; Date.now = () => 1.7e12 + agora;
  let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  window.requestAnimationFrame = (f) => { fila.push([++idr, f]); return idr; };
  window.cancelAnimationFrame = (id) => { fila = fila.filter((x) => x[0] !== id); };
  // Mensagens do Worker: contadas para saber quando ele sossegou.
  let ultimaMsg = 0; const W = window.Worker;
  window.Worker = class extends W { constructor(...a) { super(...a); super.addEventListener('message', () => { ultimaMsg = real(); }); } postMessage(...a) { ultimaMsg = real(); super.postMessage(...a); } };
  // A fita: FNV sobre nome + argumentos de cada chamada que muda a imagem.
  let h = 0, ligada = false, n = 0; const ids = new WeakMap(); let prox = 0;
  const f64 = new Float64Array(1), u8 = new Uint8Array(f64.buffer);
  const mix = (b) => { h = Math.imul(h ^ b, 0x01000193); };
  const num = (v) => { f64[0] = v; for (let i = 0; i < 8; i++) mix(u8[i]); };
  const val = (v) => {
    if (typeof v === 'number') num(v); else if (typeof v === 'boolean') mix(v ? 1 : 2); else if (v == null) mix(3);
    else if (ArrayBuffer.isView(v)) { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); num(b.length); for (let i = 0; i < b.length; i++) mix(b[i]); }
    else if (Array.isArray(v)) v.forEach(val); else if (typeof v === 'string') for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i));
    else { if (!ids.has(v)) ids.set(v, ++prox); num(ids.get(v)); }
  };
  const P = WebGL2RenderingContext.prototype, porNome = {};
  for (const nome of Object.getOwnPropertyNames(P)) {
    if (!/^(uniform|draw|buffer(Data|SubData)|tex(Sub)?Image|useProgram|bind(Texture|Framebuffer|VertexArray|Buffer)|enable|disable|blend|depth|cull|viewport|scissor|clear|colorMask|stencil|polygonOffset|activeTexture)/.test(nome)) continue;
    const d = Object.getOwnPropertyDescriptor(P, nome); if (typeof d.value !== 'function') continue;
    const orig = d.value, desenha = /^draw(Arrays|Elements|Range)/.test(nome);
    P[nome] = function (...a) {
      if (ligada) { const antes = h; h = 0x811c9dc5; val(nome); a.forEach(val); const meu = h; h = antes; num(meu); n++; (porNome[nome] ??= [0, 0]); porNome[nome][0]++; porNome[nome][1] = Math.imul(porNome[nome][1] ^ meu, 0x01000193); }
      return desenha ? undefined : orig.apply(this, a);
    };
  }
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__fita = {
    async sossegar(ms = 80) { while (real() - ultimaMsg < ms) await espera(10); },
    async quadro(dt = 1000 / 60) {
      agora += dt; h = 0x811c9dc5; n = 0; for (const k in porNome) delete porNome[k]; ligada = true;
      const q = fila; fila = []; for (const [, f] of q) f(agora); ligada = false;
      const gl = h >>> 0, chamadas = n; h = 0x811c9dc5;
      const c = window.__GALAPAGO__.corpo; [c.pos.x, c.pos.y, c.z, c.olhar.x, c.olhar.y, c.tracoT, c.traco.length].forEach((v) => num(+v || 0));
      const { rig, clima, tempo, scene } = window.__GALAPAGO__; [rig.focus.x, rig.focus.y, rig.focus.z, rig.yaw, rig.height, rig.ajustePitch, tempo.segundos].forEach(num);
      const G = window.__GALAPAGO__; val(G.agua.agua); val(G.fogo.calor); G.alvos.forEach((a) => { num(a.pos.x); num(a.pos.y); }); val(G.corpo.eventos); let ob = 0; scene.traverse((o) => { ob++; val(o.name + o.type); mix(o.visible ? 1 : 0); num(o.renderOrder); });
      return { gl, chamadas, estado: h >>> 0, objetos: ob, porNome: JSON.stringify(porNome) };
    },
  };
});
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 100000, polling: 200 });
console.log('boot', Date.now() - t0, 'ms');
const r = await page.evaluate(async ([nq, R2]) => {
  const r = [], F = window.__fita, g = window.__GALAPAGO__;
  g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado';
  const c = document.querySelector('canvas'); 
  const toque = (tipo, x, y) => c.dispatchEvent(new PointerEvent(tipo, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }));
  c.setPointerCapture = () => {};
  for (let i = 0; i < nq; i++) {
    await F.sossegar();
    if (i === 40) toque('pointerdown', 195, 430);
    if (i > 40 && i <= 52) toque('pointermove', 195 + (i - 40) * 9, 430 - (i - 40) * 14);
    if (i === 53) toque('pointerup', 303, 262);
    if (i === 100) g.editarRelevo('cratera');
    if (R2) {
      const cel = g.mundo.celulaDe(g.corpo.pos);
      if (i === 5) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) g.fogo.acender({ x: cel.x + dx, y: cel.y + dy });
      if (i === 15) g.clima.forcar(Object.keys(g.clima.cfg.estados).find((k) => /tempest/.test(k)) ?? null);
      if (i === 60) g.simularChuva(20);
      if (i === 70) g.tempo.pularPara({ estacao: 3, diaDaEstacao: 5, hora: 22 });
      if (i === 90) { toque('pointerdown', 195, 430); toque('pointerup', 195, 430); }
      if (i === 95) { toque('pointerdown', 230, 500); toque('pointerup', 230, 500); }
    }
    r.push(await F.quadro());
  }
  return { q: r, fim: { pos: g.corpo.pos, streaming: g.streaming(), stats: g.pipeline.getStats() } };
}, [+nq, process.env.R2 === '1']);
writeFileSync(saida, JSON.stringify(r)); console.log('total', Date.now() - t0, 'ms', JSON.stringify(r.fim), 'chamadas GL no último quadro', r.q.at(-1).chamadas);
await b.close(); srv.close();
