// Prova de "jogo igual": relógio na mão, desenho nulo e impressão digital, quadro a quadro, de TUDO o que o jogo
// manda à GPU (uniforms, buffers, texturas, ordem dos draws) e do estado do corpo. Uso: ROT=<roteiro> SEM=<semente> HAB=<habilidades> node fita.mjs <dist> <saida.json> [quadros]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
const [dist, saida, nq = '150'] = process.argv.slice(2);
const req = createRequire(new URL('../web/package.json', import.meta.url));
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
await page.addInitScript((hab) => { for (const h of hab) localStorage.setItem('galapago-hab-' + h, '1'); }, (process.env.HAB ?? '').split(',').filter(Boolean));
await page.addInitScript(() => {
  let agora = 1000, fila = [], idr = 0;
  const real = performance.now.bind(performance), rafReal = window.requestAnimationFrame.bind(window);
  performance.now = () => agora; Date.now = () => 1.7e12 + agora;
  let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  window.requestAnimationFrame = (f) => { fila.push([++idr, f]); return idr; };
  window.cancelAnimationFrame = (id) => { fila = fila.filter((x) => x[0] !== id); };
  // Mensagens do Worker: contadas para saber quando ele sossegou.
  let ultimaMsg = 0, ultimoPost = -1; const W = window.Worker;
  window.Worker = class extends W { constructor(...a) { super(...a); super.addEventListener('message', () => { ultimaMsg = real(); }); } postMessage(...a) { ultimoPost = real(); super.postMessage(...a); } };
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
    agora: () => agora,
    async sossegar(ms = 80) { while (ultimoPost > ultimaMsg ? real() - ultimoPost < 4000 : real() - ultimaMsg < ms) await espera(5); },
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

page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
const r = await page.evaluate(async ([nq, rot, sem]) => {
  const r = [], F = window.__fita, g = window.__GALAPAGO__, c = document.querySelector('canvas');
  const { corpo } = g, bar = document.getElementById('bar') ?? document.querySelector('[id*=bar]');
  c.setPointerCapture = () => {}; if (bar) bar.setPointerCapture = () => {};
  corpo._autoEspera = rot === 'solta' ? 0.5 : 1e9; corpo.autonomia = 'parado';
  // O que o corpo recebe, na ordem, com a resposta: tem de ser igual nos dois builds.
  const log = [], olha = {}; let q = 0;
  const curto = (p) => (p ? `${p.x.toFixed(4)},${p.y.toFixed(4)}` : String(p));
  for (const m of ['comandar', 'dirigir', 'tracar', 'finalizarRota', 'cancelarRota', 'cancelarSegurar', 'porEm', 'rebasear']) {
    const o = corpo[m].bind(corpo); let dentro = false;
    corpo[m] = (...a) => {
      const res = o(...a); if (dentro) return res;
      const x = m === 'comandar' ? `${a[0].acao} ${a[0].acao === 'mover' ? a[0].pontos.map(curto).join(' ') : ''} ${a[0].destino ? curto(a[0].destino) : ''}`
        : m === 'tracar' ? `${a[2]} ${a[0].length} ${a[0].slice(-3).map(curto).join(' ')}` : m === 'dirigir' || m === 'porEm' ? curto(a[0]) : m === 'rebasear' ? a.join() : '';
      log.push(`${q} ${m} ${x} => ${typeof res === 'string' || typeof res === 'boolean' ? res : ''} dedo=${corpo.dedoNoTraco}`); olha[m === 'comandar' ? a[0].acao : m] = (olha[m === 'comandar' ? a[0].acao : m] ?? 0) + 1; return res;
    };
  }
  const p = (id, tipo, x, y, alvo = c, atraso = 0) => { const e = new PointerEvent('pointer' + tipo, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }); Object.defineProperty(e, 'timeStamp', { value: F.agora() - atraso }); alvo.dispatchEvent(e); };
  const k = (tipo, code) => window.dispatchEvent(new KeyboardEvent('key' + tipo, { code, bubbles: true }));
  const tela = (w, h) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: h, configurable: true }); window.dispatchEvent(new Event('resize')); };
  const aba = (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
  /** Um dedo que desce em `i0`, anda por `pts` (um por quadro) e sai (ou é cancelado). */
  const plano = new Map(), em = (i, f) => plano.set(i, [...(plano.get(i) ?? []), f]);
  const traco = (i0, id, pts, fim = 'up', fica = 0) => { em(i0, () => p(id, 'down', ...pts[0])); pts.slice(1).forEach((x, n) => em(i0 + 1 + n, () => p(id, 'move', ...x))); em(i0 + pts.length + fica, () => p(id, fim, ...pts.at(-1))); return i0 + pts.length + fica; };
  const reta = (x, y, dx, dy, n) => Array.from({ length: n + 1 }, (_, i) => [x + (dx * i) / n, y + (dy * i) / n]);
  const toque = (i, x, y, id = 1, dura = 3) => { em(i, () => p(id, 'down', x, y)); em(i + dura, () => p(id, 'up', x, y)); };
  if (rot === 'gestos') {
    traco(10, 1, reta(195, 430, 110, -170, 12));                        // traço comum
    toque(40, 60, 300);                                                  // um toque: tiro com FOGO
    toque(75, 100, 600); toque(83, 104, 604);                            // duplo: bote na rota
    em(130, () => p(1, 'down', 200, 700)); em(165, () => p(1, 'up', 200, 700)); // segurar com rota: corre e para
    traco(175, 1, reta(100, 700, 200, -300, 14));
    em(200, () => p(1, 'down', 200, 500));                               // segurar e arrastar: corrida travada
    reta(200, 500, -120, 90, 12).slice(1).forEach((x, n) => em(230 + n, () => p(1, 'move', ...x)));
    em(245, () => p(1, 'up', 80, 590));
    em(265, () => p(1, 'down', 200, 500)); em(300, () => p(1, 'up', 200, 500));
    traco(310, 1, reta(200, 600, 40, 20, 6), 'up', 150);                 // dedo parado no fim do traço já andado
    toque(475, 300, 300); toque(481, 300, 302);                          // bote parada
    em(530, () => p(1, 'down', 195, 700)); em(565, () => p(1, 'up', 195, 700)); // cratera
    traco(575, 1, reta(195, 500, -80, 60, 8), 'cancel');                 // traço interrompido
    traco(600, 1, reta(195, 500, 80, 60, 20), 'up', 20);                 // dois dedos: o segundo gira
    em(606, () => p(2, 'down', 300, 300)); for (let n = 1; n < 8; n++) em(606 + n, () => p(2, 'move', 300 - n * 6, 300)); em(616, () => p(2, 'up', 252, 300));
    em(660, () => p(1, 'down', 100, 500)); em(690, () => p(2, 'down', 250, 500)); // pinça no meio do segurar
    for (let n = 1; n < 8; n++) em(690 + n, () => { p(1, 'move', 100 - n * 4, 500); p(2, 'move', 250 + n * 6, 500); });
    em(700, () => p(1, 'up', 72, 500)); em(702, () => p(2, 'up', 292, 500));
    toque(715, 195, 600); em(716, () => p(3, 'down', 20, 20)); em(717, () => p(3, 'up', 20, 20));
    toque(740, 40, 300); traco(752, 1, reta(200, 400, 90, 90, 10));      // toque e logo um traço novo
    traco(780, 1, reta(200, 600, 60, 100, 14), 'up', 10); em(788, () => aba('hidden')); em(792, () => aba('visible'));
    traco(820, 1, reta(200, 600, 60, 100, 14), 'up', 10); em(826, () => tela(844, 390)); em(850, () => tela(390, 844));
  } else if (rot === 'lento') {
    corpo._checarEsbarrao = () => {};
    traco(5, 1, reta(60, 420, 260, 200, 10)); em(30, () => p(1, 'down', 60, 420));
    let x = 60; for (let n = 0; n < 60; n++) em(60 + n, () => { x += n === 0 ? 17 : n < 12 ? nq % 10 : 6; p(1, 'move', x, 420); });
    em(125, () => p(1, 'up', x, 420)); for (const i of [59, 64, 68, 75, 90, 124, 135]) em(i, () => log.push(`${i} correndo=${corpo.correndo()} rota=${corpo.emRota()} total=${corpo.totalRota.toFixed(0)}`));
  } else if (rot === 'teclado') {
    const seg = (i, f, code) => { em(i, () => k('down', code)); em(f, () => k('up', code)); };
    seg(10, 80, 'KeyW'); seg(30, 60, 'ShiftLeft'); seg(50, 52, 'Space'); em(90, () => k('down', 'ShiftLeft')); seg(100, 200, 'KeyD'); em(140, () => k('up', 'ShiftLeft')); seg(150, 153, 'Space'); seg(157, 159, 'Space');
    traco(210, 1, reta(195, 430, 110, -170, 12)); seg(235, 300, 'KeyA'); seg(240, 280, 'ShiftRight'); em(250, () => corpo.levarGolpe({ x: 1, y: 0 }, 20, 0.2));
    traco(310, 1, reta(195, 430, -110, -170, 12), 'up', 40); seg(320, 325, 'KeyS'); seg(340, 343, 'Space');
    seg(370, 460, 'KeyD'); em(380, () => p(1, 'down', 200, 700)); em(420, () => p(1, 'up', 200, 700)); // dedo segura com ela no teclado
    toque(430, 100, 300); toque(437, 100, 300); em(470, () => k('down', 'KeyW')); em(480, () => window.dispatchEvent(new Event('blur')));
    seg(500, 560, 'KeyW'); em(510, () => { g.rig.yaw += 0.7; }); seg(520, 590, 'ShiftLeft'); seg(600, 603, 'Space');
  } else if (rot === 'troca') {
    const { janela: j } = g; corpo.porEm({ x: (j.largura - 26) * 32, y: (j.altura / 2) * 32 }); corpo._checarEsbarrao = () => {};
    let i = 10; for (let n = 0; n < 5; n++) { i = traco(i, 1, reta(60, 430, 300, -20, 25), n % 2 ? 'up' : 'cancel', 60) + 12; if (n === 1) i += 5; }
    for (let t = 25; t < nq; t += 37) toque(t, 330, 330, 4, 2);
    em(20, () => { corpo._sprint = true; });
  } else if (rot === 'acaso' || rot === 'solta') {
    let s = 7919 * sem + 1; const u = () => (s = (s * 16807) % 2147483647) / 2147483647, dedos = new Map(), teclas = new Set();
    const T = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space'];
    for (let i = 5; i < nq; i++) em(i, () => {
      for (const [id, d] of [...dedos]) {
        if (u() < 0.75 && d.anda) { d.x += d.vx + (u() - 0.5) * 6; d.y += d.vy + (u() - 0.5) * 6; p(id, 'move', d.x, d.y, d.alvo, u() * 40); }
        if (u() < 0.03) d.anda = !d.anda;
        if (u() < d.sai) { p(id, u() < 0.06 ? 'cancel' : 'up', d.x, d.y, d.alvo, u() * 30); dedos.delete(id); }
      }
      if (u() < (dedos.size ? 0.012 : 0.09)) { const id = 1 + Math.trunc(u() * 4); if (!dedos.has(id)) { const d = { x: 30 + u() * 330, y: 100 + u() * 650, vx: (u() - 0.5) * 24, vy: (u() - 0.5) * 24, anda: u() < 0.5, sai: u() < 0.5 ? 0.25 : 0.025, alvo: bar && u() < 0.06 ? bar : c }; dedos.set(id, d); p(id, 'down', d.x, d.y, d.alvo); } }
      if (sem % 2 === 0 && u() < 0.05) { const t = T[Math.trunc(u() * 6)]; if (teclas.delete(t)) k('up', t); else { teclas.add(t); k('down', t); } }
      if (u() < 0.003) { corpo.levarGolpe({ x: u() - 0.5, y: u() - 0.5 }, 30, 0.3); }
      if (u() < 0.002) { aba('hidden'); aba('visible'); }
      if (u() < 0.002) corpo.eventos.push('esbarrao:arvore'), corpo.esbarraoEm = { de: { ...corpo.pos }, arvore: { x: corpo.pos.x + 20, y: corpo.pos.y } };
    });
  }
  // A abertura: os quadros correm, sem gravar, até a primeira troca de janela passar e o Worker sossegar.
  if (rot !== 'troca') { let n = 0; for (; n < 90; n++) { await F.sossegar(150); await F.quadro(); } log.length = 0; for (const c of Object.keys(olha)) delete olha[c]; }
  const org0 = String(g.janela.origem);
  for (; q < nq; q++) {
    await F.sossegar(150);
    for (const f of plano.get(q) ?? []) f();
    // De vez em quando um quadro engasgado: o gesto é decidido depois da fila.
    r.push(await F.quadro(rot !== 'teclado' && q % 97 === 96 ? 240 : 1000 / 60));
    await new Promise((ok) => setTimeout(ok, 0));
  }
  return { q: r, log, olha, trocou: String(g.janela.origem) !== org0, yaw: g.rig.yaw, fim: { pos: g.corpo.pos }, perdidos: JSON.parse(g.registro()).debug.traco_perdidos };
}, [+nq, process.env.ROT ?? 'gestos', +(process.env.SEM ?? 1)]);
writeFileSync(saida, JSON.stringify(r)); console.log('total', Date.now() - t0, 'ms', JSON.stringify({ ...r.fim, trocou: r.trocou, perdidos: r.perdidos, olha: r.olha }));
await b.close(); srv.close();
