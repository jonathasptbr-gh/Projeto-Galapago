// Robô: ações sorteadas de jogador com invariantes a cada quadro.  node macaco.mjs <semente> <segundos reais> [sobrev 0|1]
import { abrir } from './base.mjs';
const S = +(process.argv[2] ?? 1), LIM = +(process.argv[3] ?? 140) * 1000, SOB = process.argv[4] ?? '0', T0 = Date.now();
let st = S * 7919 + 13; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; }; const RI = (a, b) => a + R() * (b - a), E = (l) => l[Math.floor(R() * l.length)];
let W = 360, H = 740;
const j = await abrir({ semente: [42, 7, 123, 2024, 99][S % 5], largura: W, altura: H, pref: { 'galapago-sobrevivencia': SOB, 'galapago-hab-fogo': '1', 'galapago-hab-cratera': '1', 'galapago-hab-vento': '1', 'galapago-hab-agua': R() < 0.5 ? '1' : '0' } });
await j.ev(() => {
  const g = window.__GALAPAGO__, m = (window.__mon = { v: [], trocas: 0, tele: 0, ant: null, preso: 0, q: 0 });
  const num = (...a) => a.every(Number.isFinite);
  const ler = () => { const c = g.corpo, o = g.origem, r = g.world.wolf.root, k = g.rig; const n = r.position.clone(); n.y += .5; n.project(k.camera);
    const tr = c.traco, u = tr.length ? tr[tr.length - 1] : null, a = tr[0];
    return { x: o.x + c.pos.x / 32, z: o.y + c.pos.y / 32, y: r.position.y, h: c.z / 32, ox: o.x, oz: o.y, px: c.pos.x, py: c.pos.y, ang: Math.atan2(c.olhar.y, c.olhar.x), rota: c.emRota(), sprint: c._sprint, ar: c.noAr(), bote: c._bote, yaw: k.yaw, fx: k.focus.x, fy: k.focus.y, fz: k.focus.z, alt: k.height, nx: n.x, ny: n.y, ntr: tr.length, tx: u && o.x + u.x / 32, tz: u && o.y + u.y / 32, ax: a && o.x + a.x / 32, az: a && o.y + a.y / 32, marca: c.marcaId, rt: c.rotaT, tot: c.totalRota, clipe: g.world.wolf.clipe ?? '', at: c.atordoadoT, emp: Math.hypot(c._empurraoExt.x, c._empurraoExt.y), aj: k.ajustePitch, barr: c._barrado, ponte: !!c._naPonte, carga: c._cargaAtiva, pausa: c._pausaT, q: c.bloqueio.quieta, hes: c.hesitarS, desl: c.emDeslocamento(), auto: c.autonomia, vb: c.velocidadeBase() }; };
  m.ler = ler;
  const viol = (t, d) => { m.v.push([t, m.q, d]); };
  m.quadro = (dt) => {
    const a = m.ant ?? ler(); window.__caca.quadro(dt); m.q++; if (m.q % 90 === 0 && g.corpo && JSON.stringify([...document.querySelectorAll('#caixaVida')].map((e) => parseFloat(e.style.width) < 45)) === '[true]') document.getElementById('reporNecessidades').click(); const b = ler(); if (!(m.tele > 0)) m.dist = (m.dist ?? 0) + Math.hypot(b.x - a.x, b.z - a.z); m.ant = b;
    if (!num(b.x, b.z, b.y, b.fx, b.fy, b.fz, b.yaw, b.alt, b.nx, b.ny, b.h)) return viol('NAN', b);
    const troca = a.ox !== b.ox || a.oz !== b.oz; const s = Math.min(dt, 100) / 1000 + 1 / 60;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const max = (b.bote || a.bote) ? 96 * 1.5 / .42 * 1.55 : Math.max(110 * 1.7 * (b.ar || a.ar ? 1.5 : 1), b._av ?? 0) * 2;
    if (m.tele > 0) m.tele--; else {
      if (d * 32 > max * s + a.emp + 1) viol('VEL', { d: +(d * 32).toFixed(1), max: +(max * s).toFixed(1), troca, a, b });
      const dy = Math.abs((b.y - b.h) - (a.y - a.h)); if (dy > 0.3 + 1.5 * d && a.sprint === b.sprint) viol('ALT', { dy: +dy.toFixed(2), d: +d.toFixed(3), troca, a, b });
      if (Math.abs(b.fx - a.fx) + Math.abs(b.fz - a.fz) > 0.02 + 15 * s) viol('FOCO', { troca, a, b });
      if (Math.abs(b.fy - a.fy) > 0.03 + 6 * s) viol('FOCOY', { v: b.fy - a.fy, troca, a, b });
      if (Math.abs(b.nx) > 1 || Math.abs(b.ny) > 1) { if (!m.fora) viol('TELA', { nx: +b.nx.toFixed(2), ny: +b.ny.toFixed(2), alt: b.alt, tot: b.tot, a: null }); m.fora = 1; } else m.fora = 0;
      if (troca) { m.trocas++;
        if (a.ntr === b.ntr && b.ntr && !window.__dedo && (Math.hypot(b.tx - a.tx, b.tz - a.tz) > .05 || Math.hypot(b.ax - a.ax, b.az - a.az) > .05)) viol('TROCA_TRACO', { a, b });
        if (a.sprint && !b.sprint && b.rota) viol('TROCA_SPRINT', { a, b });
        if (a.rota && !b.rota && a.rt < a.tot - 60) viol('TROCA_ROTA', { a, b });
      } }
    if (b.sprint && !b.rota && !g.corpo._diretaAtiva) viol('SPRINT_SEM_ROTA', b);
    // preso: rota viva, sem andar, sem motivo
    const motivo = document.getElementById('relatorio')?.hidden === false || document.getElementById('morte')?.hidden === false || b.at > 0 || b.carga || b.pausa > 0 || b.q || b.hes > 0;
    m.jan ??= []; m.jan.push([b.x, b.z, b.rota && !motivo]); if (m.jan.length > 240) m.jan.shift();
    if (m.jan.length === 240 && m.jan.every((p) => p[2])) { let xs = m.jan.map((p) => p[0]), zs = m.jan.map((p) => p[1]); const cx = Math.max(...xs) - Math.min(...xs), cz = Math.max(...zs) - Math.min(...zs); if (cx < .5 && cz < .5) { viol(window.__dedo ? 'PRESO_DEDO' : 'PRESO', { barr: b.barr, des: g.corpo._desvios, dc: g.corpo._deslizeC && [g.corpo._deslizeC.tipo, +g.corpo._deslizeC.altura.toFixed(2), +(g.corpo._deslizeC.raio / 32).toFixed(2)], marca: b.marca, cx: +cx.toFixed(2), cz: +cz.toFixed(2), x: b.x, z: b.z, rt: b.rt, tot: b.tot, prof: g.profundidadeAgua(b.x, b.z), blo: g.mundo.bloqueio(g.mundo.celulaDe(g.corpo.pos), 0) }); m.jan = []; } }
  };
  m.passar = async (ms, dt) => { let k = 0; for (let s = 0; s < ms; s += dt) { m.quadro(dt); if (++k % 6 === 0) await new Promise((r) => setTimeout(r, 6)); } return m.v.splice(0); };
});
await j.page.exposeFunction('__tela', async (w, h) => { await j.page.setViewportSize({ width: w, height: h }); });
await j.page.exposeFunction('__log', (t) => console.log(String(t).slice(0, 1200)));
const fim = await j.ev(async ({ st, LIM, W, H, SOB, passoAte, so }) => {
  const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; }, RI = (a, b) => a + R() * (b - a), E = (l) => l[Math.floor(R() * l.length)];
  const PG = async (f, a) => f(a), g = window.__GALAPAGO__;
  Element.prototype.setPointerCapture = function (id) { alvoDe.set(id, this); };
  const alvoDe = new Map(), reg = {}, hist = [], dedos = new Map(); let prox = 100, T0 = Date.now(), nErr = 0; window.__errs = [];
  addEventListener('error', (e) => __errs.push(e.message + ' ' + e.error?.stack));
  const manda = (t, id, p) => { const el = alvoDe.get(id) ?? document.elementFromPoint(p[0], p[1]) ?? document.body; el.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'touch', isPrimary: dedos.size <= 1, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1, clientX: p[0], clientY: p[1], bubbles: true, cancelable: true })); if (t === 'pointerup' || t === 'pointercancel') alvoDe.delete(id); };
  const tela = async () => { await __tela(W, H); await new Promise((r) => setTimeout(r, 50)); };
  const passar = async (ms, dt = E([16.7, 16.7, 16.7, 8.3, 33, 50])) => { window.__dedo = dedos.size; const v = await __mon.passar(ms, dt);
    for (const [t, q, d] of v) { reg[t] ??= 0; if (reg[t]++ < 4) __log(`!! ${t} q${q} n${n} [${hist.slice(-7).join(' | ')}] ` + JSON.stringify(d, (k, x) => typeof x === 'number' ? +x.toFixed(2) : x)); }
    while (nErr < __errs.length) __log('!! ERRO ' + hist.slice(-7).join(' | ') + __errs[nErr++].slice(0, 600)); };
  const P = () => [RI(20, W - 20), RI(110, H - 20)];
  const desce = async (p = P()) => { const id = prox++; dedos.set(id, [...p]); manda('pointerdown', id, p); return id; };
  const sobe = async (id, tipo = 'touchEnd') => { const p = dedos.get(id); if (!p) return; dedos.delete(id); manda(tipo === 'touchEnd' ? 'pointerup' : 'pointercancel', id, p); };
  const move = () => { for (const [id, p] of dedos) if (p.ult !== p.join()) { manda('pointermove', id, p); p.ult = p.join(); } };
  const j = { toca: async () => move() }, lst = () => 0;
  const arrasta = async (id, n, dx, dy, ms = 17) => { for (let i = 0; i < n; i++) { const p = dedos.get(id); if (!p) return; p[0] = Math.min(W - 2, Math.max(2, p[0] + dx + RI(-3, 3))); p[1] = Math.min(H - 2, Math.max(60, p[1] + dy + RI(-3, 3))); move(); await passar(ms, 16.7); } };
  const cl = async (id) => { __mon.tele = 90; document.getElementById(id)?.click(); };
  const IDS = [...document.querySelectorAll('#lugaresBox button')].map((b) => b.id).filter((i) => i !== 'testeCorrerArvore');
  const acoes = {
  traco: [8, async () => { const id = await desce(); const a = RI(0, 6.28), l = RI(4, 14); await arrasta(id, Math.round(RI(4, 18)), Math.cos(a) * l, Math.sin(a) * l); if (R() < .3) await passar(RI(200, 3000)); await sobe(id); await passar(RI(100, 4000)); }],
  correr: [4, async () => { const id = await desce(); const a = RI(0, 6.28); await arrasta(id, 14, Math.cos(a) * 10, Math.sin(a) * 10); await sobe(id); await passar(200); const k = await desce(); await passar(RI(450, 3000)); if (R() < .5) { await arrasta(k, 10, RI(-10, 10), RI(-10, 10)); } await sobe(k); await passar(RI(200, 2500)); }],
  toque: [3, async () => { const id = await desce(); await passar(50, 16.7); await sobe(id); await passar(RI(20, 600)); }],
  tocarNela: [1, async () => { const p = await PG(() => { const b = __mon.ler(); return [b.nx, b.ny]; }); const id = await desce([Math.max(3, Math.min(W - 3, (p[0] + 1) / 2 * W)), Math.max(61, Math.min(H - 3, (1 - p[1]) / 2 * H))]); await passar(50, 16.7); await sobe(id); await passar(800); }],
  duplo: [4, async () => { const p = P(); for (let k = 0; k < 2; k++) { const id = await desce(p); await passar(40, 16.7); await sobe(id); await passar(60, 16.7); } await passar(RI(50, 900)); }],
  segurar: [1, async () => { const id = await desce(); await passar(RI(400, 900)); await sobe(id); await passar(300); }],
  pinca: [2, async () => { const a = await desce([120, 400]), b = await desce([240, 400]); const s = E([-1, 1]); for (let i = 0; i < 8; i++) { dedos.get(a)[0] += s * 5; dedos.get(b)[0] -= s * 5; await j.toca('touchMove', lst()); await passar(17, 16.7); } await sobe(a); await passar(RI(0, 300)); await sobe(b); }],
  doisDedos: [2, async () => { const a = await desce(), id2 = R() < .5; if (id2) await arrasta(a, 5, 8, -6); const b = await desce(); await arrasta(b, 6, RI(-12, 12), RI(-4, 4)); if (R() < .5) await arrasta(a, 5, RI(-12, 12), -5); await sobe(R() < .5 ? a : b); await passar(RI(0, 500)); for (const k of [...dedos.keys()]) await sobe(k); }],
  cancela: [1, async () => { const a = await desce(); await arrasta(a, Math.round(RI(0, 8)), 8, -5); if (R() < .4) await passar(500); await sobe(a, 'touchCancel'); await passar(300); }],
  gira: [1, async () => { [W, H] = [H, W]; await tela(); await passar(300); }],
  giraDedo: [1, async () => { const a = await desce(); await arrasta(a, 5, 6, -6); [W, H] = [H, W]; await tela(); const p = dedos.get(a); p[0] = Math.min(p[0], W - 3); p[1] = Math.min(p[1], H - 3); await arrasta(a, 5, 6, -3); await sobe(a); await passar(500); }],
  painel: [1, async () => { const a = R() < .6 ? await desce() : 0; if (a) await arrasta(a, 5, 6, -6); await PG(() => document.getElementById('config').click()); await passar(400); if (a) await sobe(a); await PG(() => document.getElementById('configFechar').click()); await passar(300); }],
  aba: [1, async () => { const a = R() < .6 ? await desce() : 0; if (a) await arrasta(a, 5, 6, -6); const v = (s) => PG((s) => { Object.defineProperty(document, 'visibilityState', { value: s, configurable: true }); Object.defineProperty(document, 'hidden', { value: s === 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, s); await v('hidden'); await PG((t) => { __caca.t += t; }, RI(100, 60000)); await v('visible'); await passar(300); if (a) await sobe(a); }],
  clima: [1, async () => { await cl('climaForcado'); await passar(200); }],
  modo: [1, async () => { await cl('modo'); await passar(200); }],
  cratera: [1, async () => { await PG(() => { __mon.tele = 5; __GALAPAGO__.editarRelevo(Math.random() < .7 ? 'cratera' : 'aterro'); }); await passar(800); }],
  fogo: [1, async () => { await PG(() => { const g = __GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos); g.fogo.acender({ x: c.x + 2, y: c.y + 2 }, { umidade: 0, vento: 1 }, g.agua); }).catch(() => {}); await passar(500); }],
  tele: [1, async () => { const i = E(IDS); await cl(i); hist.push(i); await passar(2500); }],
  corridaLonga: [4, async () => { await PG((an) => { const g = __GALAPAGO__, c = g.corpo, p = [{ ...c.pos }]; for (let k = 1; k < 12; k++) p.push({ x: c.pos.x + Math.cos(an) * k * 60, y: c.pos.y + Math.sin(an) * k * 60 }); c.tracar(p, g.mundo, true, g.alvos); c.finalizarRota(g.alvos); }, RI(0, 6.28)); await passar(300); const k = await desce(); await passar(RI(800, 3500)); await sobe(k); await passar(1500); }],
  opcoes: [2, async () => { const i = E(['sobrevivencia', 'cameraAuto', 'puloAuto', 'habAgua', 'habVento', 'habCratera', 'habFogo', 'caminhoModo', 'dieta', 'relogioTeste', 'zerarTrecho', 'reporNecessidades', 'baixarFomeSono', 'afinidadeTeste', 'faseTeste', 'relatorioAgora', 'pularLua', 'molharTeste', 'chamarMicro', 'frutosMaduros', 'testeRajada', 'testeSoproPulo', 'testePrimavera', 'testeNoiteVagalumes', 'testeSolTroca']); const a = R() < .5 ? await desce() : 0; if (a) await arrasta(a, Math.round(RI(0, 8)), RI(-9, 9), RI(-9, 9)); await cl(i); hist.push(i); await passar(RI(100, 3000)); if (a) await sobe(a); await passar(500); }],
  interrompe: [3, async () => { const a = await desce(); await arrasta(a, Math.round(RI(2, 14)), RI(-10, 10), RI(-10, 10)); const k = E(['cratera', 'duplo', 'tele', 'aba', 'gira', 'clima', 'modo']); hist.push(k); if (k === 'duplo') { await sobe(a); await passar(60, 16.7); } await acoes[k][1](); if (dedos.has(a)) { await arrasta(a, 5, RI(-10, 10), RI(-10, 10)); await sobe(a); } await passar(RI(200, 2000)); }],
  bichos: [SOB === '1' ? 2 : 0, async () => { await cl(E(['chamarBichos', 'predadorPerto', 'reporNecessidades', 'faseTeste'])); await passar(1500); }],
};

  const saco = Object.entries(acoes).filter(([k]) => !so || so.includes(k)).flatMap(([n, [p]]) => Array(p).fill(n)); let n = 0;
  while (Date.now() - T0 < LIM) { const a = E(saco); hist.push(a); n++; try { await acoes[a][1](); } catch (e) { __log('falha ' + a + ' ' + e.stack.slice(0, 300)); }
    for (const k of [...dedos.keys()]) await sobe(k);
    if (document.getElementById('relatorio')?.hidden === false && R() < .5) document.querySelector('#relatorio button')?.click();
    if (n % 11 === 0) { await passar(4000, 33); const c = g.corpo; if (!c.emRota() && !c.emInercia() && c._sprint) __log('!! REPOUSO sprint'); if (c.noAr() || !Number.isFinite(c.z)) __log('!! REPOUSO no ar ' + hist.slice(-7).join(' | ')); const f = Math.hypot(g.rig.focus.x - g.world.wolf.root.position.x, g.rig.focus.z - g.world.wolf.root.position.z); if (!c.emRota() && f > 1.5) { reg.FOCO_LONGE = 1; __log('!! REPOUSO foco longe ' + f.toFixed(2) + ' ' + hist.slice(-7).join(' | ')); } const cs = c._cortarContato(g.mundo, c.pos, { x: c.pos.x + .01, y: c.pos.y }); void cs; }
    if (n % 9 === 0) { await passar(500); const c = g.corpo, q = c.bloqueio.quieta || document.getElementById('relatorio')?.hidden === false; const id = await desce([W / 2, H / 2]); await arrasta(id, 6, 10, -8); const r = c.emRota(); await sobe(id); if (!r && !q) { reg.SURDO = (reg.SURDO ?? 0) + 1; __log('!! SURDO ' + hist.slice(-9).join(' | ') + ' at ' + c.atordoadoT); } await passar(500); } }
  return { n, q: __mon.q, trocas: __mon.trocas, reg, erros: __errs.length, d: __mon.dist };
}, { st, LIM: LIM - (Date.now() - T0), W, H, SOB, so: process.argv[5]?.split(',') });
console.log(`semente ${S} sob ${SOB}`, JSON.stringify(fim), 'erros', j.erros.length, j.erros[0] ?? ''); await j.fechar(); process.exit(0);
