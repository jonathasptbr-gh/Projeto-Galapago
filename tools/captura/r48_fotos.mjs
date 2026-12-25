// R48 (ensaio, só neste ramo): várias fotos do mesmo lugar numa abertura só do jogo.
// node tools/captura/r48_fotos.mjs <roteiro.json> <pasta> [dist]
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { abrirChromium } from '../navegador.mjs';
import { createServer } from 'node:http';

const [roteiro, pasta, dist = 'dist'] = process.argv.slice(2);
const { semente, lugar, extra = '', fotos } = JSON.parse(readFileSync(roteiro, 'utf8'));
mkdirSync(pasta, { recursive: true });
const web = new URL('../../web/', import.meta.url).pathname;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml' };
const srv = createServer((q, r) => {
  const c = `${web}${dist}${decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')}`;
  if (c.includes('..') || !existsSync(c)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TIPOS[c.split('.').pop()] ?? 'application/octet-stream' }).end(readFileSync(c));
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const porta = srv.address().port;
const [ox, oz] = lugar.map((v) => Math.round((v - 40) / 16) * 16);
const b = await abrirChromium();
const p = await b.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
p.on('pageerror', (e) => console.log('ERRO', e.message.slice(0, 600)));
p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 1500)); });
await p.addInitScript(() => {
  window.__q = 0; let g;
  Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get: () => g, set(v) { g = v; const o = v.pipeline.render.bind(v.pipeline); v.pipeline.render = (...a) => { window.__antes?.(); window.__q++; return o(...a); }; } });
});
await p.goto(`http://127.0.0.1:${porta}/?semente=${semente}&debug=1&x=${ox}&z=${oz}${extra}`, { waitUntil: 'domcontentloaded' });
const quadros = async (n) => { const q = await p.evaluate(() => window.__q); await p.waitForFunction((v) => window.__q >= v, q + n, { timeout: 240_000, polling: 50 }); };
await p.waitForFunction(() => window.__q >= 4, null, { timeout: 240_000 });
await p.addStyleTag({ content: 'body *:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}' });
for (const f of fotos) {
  const t = Date.now();
  await p.evaluate((f) => {
    const G = window.__GALAPAGO__;
    if (f.hora !== undefined || f.estacao !== undefined) G.tempo.pularPara({ estacao: f.estacao ?? 0, diaDaEstacao: f.dia ?? 14, hora: f.hora ?? 11 });
    if (f.js) (0, eval)(f.js);
    window.__antes = () => {
      const [ox, oz] = G.janela.origem;
      G.corpo.rota = [];
      G.corpo.pos.x = (f.lobo[0] - ox) * 32; G.corpo.pos.y = (f.lobo[1] - oz) * 32;
      if (f.yaw !== undefined) G.rig.yaw = f.yaw;
      if (f.altura) G.rig.setHeight(f.altura);
      const o = G.origem;
      if (f.foco) G.rig.focusOn(f.foco[0] - (f.local ? o.x : 0), f.foco[1], f.foco[2] - (f.local ? o.y : 0));
      if (f.tempo !== undefined) window.__r48tempo = window.__seq ?? f.tempo;
      window.__r48?.quadro?.();
    };
  }, f);
  await quadros(f.quadros ?? 3);
  for (let k = 0; k < (f.seq ?? 1); k++) {
    if (f.seq) { await p.evaluate((t) => { window.__seq = t; }, (f.tempo ?? 10) + k * f.passo); await quadros(1); }
    await p.screenshot({ path: `${pasta}/${f.nome}${f.seq ? `_${String(k).padStart(3, '0')}` : ''}.${f.tipo ?? 'png'}`, ...(f.tipo ? { type: 'jpeg', quality: 92 } : {}) });
  }
  const s = await p.evaluate(() => { const s = window.__GALAPAGO__.pipeline.getStats(); return { ch: s.calls, tri: s.triangles, r48: window.__r48?.conta?.() }; });
  console.log(f.nome, JSON.stringify(s), `${Date.now() - t}ms`);
}
await b.close();
process.exit(0);
