// Corrida contínua em "tempo de quadro" — porte do fora/corrida.cjs para o build
// 3a4d39c (M-L3/L4/L6/L7/L8/L10). O corpo anda V/60 u por quadro (60 fps
// emulados, relógio virtual), a resposta do Worker chega ms*60/1000*FATOR
// quadros depois do pedido (Worker sequencial emulado), e em cada quadro mede:
//  (1) se a pegada da câmera (chão no y do foco e 3 u abaixo) cobre célula sem
//      chunk montado na cena;
//  (2) trocas: pré-construída, adiada, síncrona;
//  (3) o JS do quadro FORA do render (pré + pós), separado em troca
//      (rebase/herança/Mundo/cena/copas), descarte, refeitos, prefetch (com o
//      passo da montagem, o Mundo.criar e o preparar), clone da mensagem;
//  (4) árvores do próximo anel (copas que o Worker mandou, em chunk NÃO montado)
//      cuja sombra cai na pegada da câmera.
// uso: node corrida2.cjs <tag> ; env V, ANG (graus), N (quadros), FATOR, THROTTLE, H, DIST, OUT
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIST = process.env.DIST || '/tmp/claude-0/s/402062612561/scratchpad/corrida/dist';
const OUTDIR = process.env.OUT || '/tmp/claude-0/s/402062612561/scratchpad/corrida/out';
const TAG = process.argv[2] || 'x';
const V = Number(process.env.V || 5.84), ANG = Number(process.env.ANG || 0);
const H = Number(process.env.H || 18.75);
const HORA = process.env.HORA ? Number(process.env.HORA) : null;
// quadros: o bastante para 1 troca inicial + 2 de regime no eixo mais lento
const N = Number(process.env.N || 30 + Math.ceil((16 * 4) / (V * Math.max(Math.abs(Math.cos(ANG * Math.PI / 180)), Math.abs(Math.sin(ANG * Math.PI / 180)))) * 60));
const RCADA = Number(process.env.RCADA || 4);
const FATOR = Number(process.env.FATOR || 1), THROTTLE = Number(process.env.THROTTLE || 1);
fs.mkdirSync(OUTDIR, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIST, p.replace(/^\/Projeto-Galapago/, ''));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 195, height: 422 } });
  const logs = [];
  p.on('console', async (m) => { const t = m.text(); if (/GALAPAGO_(TAREFA|JANELA|PREFETCH|DESCARTE|REFEITOS|BOOT)|rror/.test(t)) { let j = t; try { const a = await Promise.all(m.args().map((x) => x.jsonValue())); j = JSON.stringify(a); } catch {} logs.push(j.slice(0, 3000)); } });
  p.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
  await p.addInitScript(({ FATOR, RCADA }) => {
    window.__q = 0; window.__RCADA = RCADA; window.__f = []; window.__wk = []; window.__copas = new Map();
    const realNow = performance.now.bind(performance); window.__realNow = realNow;
    let offset = 0, virt = 0;
    performance.now = () => realNow() - offset;
    const raf0 = window.requestAnimationFrame.bind(window);
    window.__ligarVirtual = () => { virt = performance.now(); window.__virtual = true; };
    // quadro corrente: marcas de tempo REAIS
    window.__Q = null;
    window.requestAnimationFrame = (cb) => raf0(() => {
      if (window.__virtual) { virt += 1000 / 60; offset = realNow() - virt; }
      const Q = { t0: realNow(), seg: {} }; window.__Q = Q;
      if (window.__wkTick) { const a = realNow(); window.__wkTick(); Q.seg.entrega = realNow() - a; }
      Q.tCb = realNow();
      cb(performance.now());
      Q.tFim = realNow();
      if (window.__fechar) window.__fechar(Q);
    });
    // Worker emulado: sequencial, cada pedido leva ms*FATOR (ms medido pelo próprio Worker)
    const W = window.Worker;
    window.Worker = function (...a) { const w = new W(...a); const fila = []; let h = null;
      const pedidos = new Map(); let livreEm = 0;
      Object.defineProperty(w, 'onmessage', { configurable: true, set(f) { h = f; }, get() { return h; } });
      const pm = w.postMessage.bind(w);
      w.postMessage = (msg, ...r) => { if (msg && msg.id !== undefined) { pedidos.set(msg.id, window.__q); window.__wk.push({ q: window.__q, pedido: msg.id, origem: [msg.origemX, msg.origemZ], chunks: msg.chunks ? msg.chunks.length : 25, so: !!msg.soChunks }); } return pm(msg, ...r); };
      w.addEventListener('message', (ev) => {
        const a0 = realNow(); const d = ev.data; const clone = realNow() - a0;
        try { const c = d.dados && d.dados.estatico && d.dados.estatico.copas; if (c) for (let i = 0; i < c.length; i += 4) window.__copas.set(c[i].toFixed(2) + ',' + c[i + 1].toFixed(2), [c[i], c[i + 1], c[i + 2], c[i + 3]]); } catch {}
        if (!window.__virtual) { h && h(ev); return; }
        const q0 = pedidos.has(d.id) ? pedidos.get(d.id) : window.__q;
        const dur = Math.max(1, Math.round((d.ms || 0) * 60 / 1000 * FATOR));
        const fim = Math.max(q0, livreEm) + dur; livreEm = fim;
        const entrega = Math.max(window.__q + 1, fim);
        fila.push({ q: entrega, ev, clone });
        fila.sort((x, y) => x.q - y.q);
        window.__wk.push({ q: window.__q, chega: d.id, ms: d.ms, entrega, clone: +clone.toFixed(2), novos: d.dados && d.dados.gramaChunks ? d.dados.gramaChunks.length : null, tempos: d.dados && d.dados.ms });
      });
      window.__wkTick = () => { while (fila.length && fila[0].q <= window.__q) { const { ev, clone } = fila.shift(); window.__wk.push({ q: window.__q, entregue: ev.data.id }); if (window.__Q) window.__Q.seg.clone = (window.__Q.seg.clone || 0) + clone; h && h(ev); } };
      return w; };
    let g;
    Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get() { return g; }, set(v) { g = v; const o = v.pipeline.render.bind(v.pipeline);
      v.pipeline.render = (...a) => { const Q = window.__Q; const tPre = realNow(); window.__q++;
        if (window.__medir) window.__medir();
        const tR = realNow();
        // Render por software é o gargalo de parede: com o relógio virtual, só 1 de RCADA quadros
        // desenha de verdade (mais o quadro da troca e o seguinte). O JS medido é o de FORA do render.
        const desenha = !window.__virtual || window.__RCADA <= 1 || window.__q % window.__RCADA === 0 || (Q && Q.troca) || window.__trocaAnt;
        window.__trocaAnt = !!(Q && Q.troca);
        const x = desenha ? o(...a) : undefined; const tR1 = realNow();
        if (Q) { Q.tPre = tPre; Q.render = tR1 - tR; Q.tR1 = tR1; }
        if (window.__mover) window.__mover();
        if (Q) Q.tMover = realNow() - tR1;
        return x; }; } });
  }, { FATOR, RCADA });
  await p.goto(`http://127.0.0.1:${srv.address().port}/Projeto-Galapago/?semente=42&qualidade=alta`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__q >= 6, null, { timeout: 900000 });
  if (THROTTLE > 1) { const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); }
  if (HORA !== null) { await p.evaluate((h) => { const G = window.__GALAPAGO__; G.tempo.definirVelocidade && G.tempo.definirVelocidade(0); G.tempo.pularPara({ hora: h }); }, HORA); await p.waitForFunction((q) => window.__q >= q, (await p.evaluate(() => window.__q)) + 3); }
  await p.evaluate(({ V, ANG, H }) => {
    const G = window.__GALAPAGO__; const rn = window.__realNow;
    const a = ANG * Math.PI / 180; const ux = Math.cos(a), uz = Math.sin(a);
    G.corpo._autonomia = () => {}; G.rig.setHeight(H); const yaw = Math.atan2(-ux, -uz);
    // --- ganchos de tempo (sem editar o código: instâncias e protótipos) ---
    const seg = (k, dt) => { const Q = window.__Q; if (Q) Q.seg[k] = (Q.seg[k] || 0) + dt; };
    const marca = (k) => { const Q = window.__Q; if (Q) Q[k] = rn(); };
    const ger = G.gerente, cena = G.cenaJanela;
    const prever0 = ger.prever.bind(ger);
    ger.prever = (...x) => { marca('tJanela'); const r = prever0(...x); const Q = window.__Q; if (Q) Q.mudou = r.mudou; return r; };
    const desc0 = cena.processarDescarte.bind(cena);
    cena.processarDescarte = (...x) => { marca('tJanelaFim'); const t = rn(); const r = desc0(...x); seg('descarte', rn() - t); return r; };
    const ref0 = cena.processarRefeitos.bind(cena);
    cena.processarRefeitos = (...x) => { const t = rn(); const r = ref0(...x); seg('refeitos', rn() - t); marca('tPrefetch'); return r; };
    const dren0 = G.corpo.drenarEventos.bind(G.corpo);
    G.corpo.drenarEventos = (...x) => { marca('tPrefetchFim'); return dren0(...x); };
    const prep0 = cena.preparar.bind(cena);
    cena.preparar = (...x) => { const t = rn(); const c = prep0(...x); seg('preparar', rn() - t);
      const passo0 = c.passo.bind(c); c.passo = (...y) => { const t1 = rn(); const r = passo0(...y); seg('passo', rn() - t1); return r; }; return c; };
    const apl0 = cena.aplicar.bind(cena);
    cena.aplicar = (...x) => { const t = rn(); const r = apl0(...x); seg('aplicar', rn() - t); const Q = window.__Q; if (Q) Q.troca = 'pre'; return r; };
    const atu0 = cena.atualizar.bind(cena);
    cena.atualizar = (...x) => { const t = rn(); const r = atu0(...x); seg('atualizarSinc', rn() - t); const Q = window.__Q; if (Q) Q.troca = 'sinc'; return r; };
    const M = G.mundo.constructor; const criar0 = M.criar;
    M.criar = function (...x) { const t = rn(); const r = criar0.apply(this, x); seg('mundoCriar', rn() - t); return r; };
    const embrulha = (proto, nome, k) => { const f = proto[nome]; if (!f) return; proto[nome] = function (...x) { const t = rn(); const r = f.apply(this, x); seg(k, rn() - t); return r; }; };
    // marcas dentro da fase dados: 1ª chamada no quadro (tempo desde o início do atualizarPrefetch)
    const marcaPrim = (proto, nome, k) => { const f = proto[nome]; if (!f) return; proto[nome] = function (...x) { const Q = window.__Q; if (Q && Q.tPrefetch && !(Q.marcas && k in Q.marcas)) { Q.marcas = Q.marcas || {}; Q.marcas[k] = +(rn() - Q.tPrefetch).toFixed(2); } return f.apply(this, x); }; };
    marcaPrim(G.superficie.constructor.prototype, 'preencherLama', 'sup');
    marcaPrim(G.agua.constructor.prototype, 'definirChao', 'agua');
    const criar1 = M.criar; M.criar = function (...x) { const r = criar1.apply(this, x); const Q = window.__Q; if (Q && Q.tPrefetch) { Q.marcas = Q.marcas || {}; Q.marcas.mundoFim = +(rn() - Q.tPrefetch).toFixed(2); } return r; };
    const prep1 = cena.preparar; cena.preparar = (...x) => { const Q = window.__Q; if (Q && Q.tPrefetch) { Q.marcas = Q.marcas || {}; Q.marcas.preparar = +(rn() - Q.tPrefetch).toFixed(2); } return prep1(...x); };
    embrulha(M.prototype, 'copiarEscavadasDe', 'heranca');
    embrulha(G.superficie.constructor.prototype, 'copiarSobreposicaoDe', 'heranca');
    embrulha(G.superficie.constructor.prototype, 'preencherUmidadeFora', 'heranca');
    embrulha(G.agua.constructor.prototype, 'copiarSobreposicaoDe', 'heranca');
    embrulha(G.agua.constructor.prototype, 'preencherFaixaNova', 'heranca');
    // --- medida da pegada ---
    window.__f = []; window.__q0 = window.__q; window.__ligarVirtual();
    window.__mover = () => { G.corpo.pos.x += ux * V / 60 * 32; G.corpo.pos.y += uz * V / 60 * 32; G.rig.yaw = yaw; G.rig.updatePosition(); };
    let grupoChunks = null;
    window.__medir = () => {
      const cam = G.rig.camera; cam.updateMatrixWorld(true);
      const inv = cam.projectionMatrixInverse.elements, wm = cam.matrixWorld.elements;
      const v3 = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
      const canto = (nx, ny, yP) => { const A = v3(wm, ...v3(inv, nx, ny, -1)), B = v3(wm, ...v3(inv, nx, ny, 1)); const t = (yP - A[1]) / (B[1] - A[1]); return [A[0] + (B[0] - A[0]) * t, A[2] + (B[2] - A[2]) * t]; };
      const cj = G.cenaJanela; const o = cj.origem;
      if (!grupoChunks || grupoChunks.parent !== cj.grupoConteudo) { grupoChunks = null; for (const c of cj.grupoConteudo.children) if (c.name === 'chunks') grupoChunks = c; }
      const montados = new Set(grupoChunks ? grupoChunks.children.map((c) => c.name.slice(6)) : []);
      const res = {}; let quad0 = null;
      for (const [rot, dy] of [['foco', 0], ['baixo3', -3]]) {
        const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => canto(x, y, G.rig.focus.y + dy));
        if (dy === 0) quad0 = cs;
        let folga = Infinity; for (const [x, z] of cs) folga = Math.min(folga, x - o[0], z - o[1], o[0] + 80 - x, o[1] + 80 - z);
        const falt = new Set();
        const [a0, a1, , a3] = cs; for (let i = 0; i <= 1.0001; i += 0.02) for (let j = 0; j <= 1.0001; j += 0.02) { const x = a0[0] + (a1[0] - a0[0]) * i + (a3[0] - a0[0]) * j, z = a0[1] + (a1[1] - a0[1]) * i + (a3[1] - a0[1]) * j; const k = Math.floor(x / 16) + ',' + Math.floor(z / 16); if (!montados.has(k)) falt.add(k); }
        res[rot] = { folga: +folga.toFixed(2), faltando: falt.size };
      }
      // (4) sombra de árvore de chunk não montado caindo na pegada (plano do foco)
      const sol = G.world.sun; sol.updateMatrixWorld(true); sol.target.updateMatrixWorld(true);
      const sp = sol.matrixWorld.elements, tp = sol.target.matrixWorld.elements;
      let dx = tp[12] - sp[12], dy = tp[13] - sp[13], dz = tp[14] - sp[14]; const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      let sombra = 0, sombraForaPegada = 0; const diag = { n: 0, semCam: 0, comCam: 0, melhor: -1e9, hh: 0 }; const yF = G.rig.focus.y;
      const sombraAtiva = sol.castShadow !== false && sol.intensity > 0 && dy < -0.02;
      if (sombraAtiva && quad0) {
        const sc = sol.shadow.camera; sc.updateMatrixWorld(true);
        const pm = sc.projectionMatrix.clone().multiply(sc.matrixWorldInverse).elements;
        const naSombraCam = (x, y, z) => { const w = pm[3] * x + pm[7] * y + pm[11] * z + pm[15]; const X = (pm[0] * x + pm[4] * y + pm[8] * z + pm[12]) / w, Y = (pm[1] * x + pm[5] * y + pm[9] * z + pm[13]) / w; return Math.abs(X) <= 1 && Math.abs(Y) <= 1; };
        // quad convexo: distância assinada às arestas (dentro: todas >= -r)
        const E = []; for (let i = 0; i < 4; i++) { const A = quad0[i], B = quad0[(i + 1) % 4]; let nx = B[1] - A[1], nz = -(B[0] - A[0]); const L = Math.hypot(nx, nz); nx /= L; nz /= L; E.push([A[0], A[1], nx, nz]); }
        const cx = (quad0[0][0] + quad0[2][0]) / 2, cz = (quad0[0][1] + quad0[2][1]) / 2;
        const sgn = (E[0][2] * (cx - E[0][0]) + E[0][3] * (cz - E[0][1])) > 0 ? 1 : -1;
        const dentro = (x, z, r) => { for (const e of E) if (sgn * (e[2] * (x - e[0]) + e[3] * (z - e[1])) < -r) return false; return true; };
        for (const [x, z, raio, topo] of window.__copas.values()) {
          if (montados.has(Math.floor(x / 16) + ',' + Math.floor(z / 16))) continue;
          const rc = raio / 2.2; const hh = Math.max(0, Math.min(15, topo - yF));
          const naCam = naSombraCam(x, yF + hh * 0.7, z);
          { const tx0 = x + dx * hh / -dy, tz0 = z + dz * hh / -dy; let best = -1e9; for (let s2 = 0.3; s2 <= 1.0001; s2 += 0.1) { const px = x + (tx0 - x) * s2, pz = z + (tz0 - z) * s2; let m = 1e9; for (const e of E) m = Math.min(m, sgn * (e[2] * (px - e[0]) + e[3] * (pz - e[1]))); best = Math.max(best, m + rc); } diag.melhor = Math.max(diag.melhor, best); if (best >= 0) { diag.semCam++; if (naCam) diag.comCam++; } diag.n++; diag.hh = Math.max(diag.hh, hh); }
          if (!naCam) continue;
          const tx = x + dx * hh / -dy, tz = z + dz * hh / -dy;
          let toca = false; for (let s = 0.3; s <= 1.0001 && !toca; s += 0.1) toca = dentro(x + (tx - x) * s, z + (tz - z) * s, rc);
          if (!toca) continue;
          sombra++; if (!dentro(x, z, rc)) sombraForaPegada++;
        }
      }
      const pos = G.corpo.pos;
      const Q = window.__Q; if (Q) Q.m = { o: [o[0], o[1]], corpo: [+(pos.x / 32).toFixed(1), +(pos.y / 32).toFixed(1)], ...res, montados: montados.size, sombra, sombraForaPegada, diag, yF: +yF.toFixed(2), solY: +dy.toFixed(3), sol: [+dx.toFixed(3), +dz.toFixed(3)], hora: +G.tempo.estado().hora.toFixed(2) };
    };
    window.__fechar = (Q) => {
      if (!Q.m) return; const r = (v) => +v.toFixed(2);
      const pre = (Q.tPre ?? Q.tFim) - Q.tCb, pos = Q.tR1 ? Q.tFim - Q.tR1 - (Q.tMover || 0) : 0;
      const s = Q.seg;
      const janela = Q.tJanela && Q.tJanelaFim ? Q.tJanelaFim - Q.tJanela : 0;
      const prefetch = Q.tPrefetch && Q.tPrefetchFim ? Q.tPrefetchFim - Q.tPrefetch : 0;
      window.__f.push({ q: window.__q - window.__q0, ...Q.m, js: r(pre + pos + (s.entrega || 0) + (s.clone || 0)), pre: r(pre), pos: r(pos), render: r(Q.render || 0), janela: r(janela), prefetch: r(prefetch), mudou: !!Q.mudou, troca: Q.troca || null, marcas: Q.marcas || null,
        seg: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, r(v)])) });
    };
  }, { V, ANG, H });
  const t0 = Date.now(); const cargaIni = require('os').loadavg();
  await p.waitForFunction((n) => window.__f.length >= n, N, { timeout: 7000000, polling: 2000 });
  const dados = await p.evaluate(() => ({ f: window.__f, wk: window.__wk, copas: window.__copas.size, amostra: [...window.__copas.values()].slice(0, 3) }));
  fs.writeFileSync(path.join(OUTDIR, `corrida-${TAG}.json`), JSON.stringify({ cfg: { TAG, V, ANG, H, FATOR, THROTTLE, N, RCADA, HORA }, seg: (Date.now() - t0) / 1000, carga: [cargaIni, require('os').loadavg()], dados, logs }, null, 0));
  console.log(JSON.stringify({ tag: TAG, quadros: dados.f.length, seg: (Date.now() - t0) / 1000, copas: dados.copas, amostra: dados.amostra }));
  await b.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
