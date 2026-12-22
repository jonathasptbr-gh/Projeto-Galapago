// Robô: traços sorteados sobre o mapa real (corpo e colisores do jogo), medindo se ela chega.
// node robo.mjs <semente> <n> [tipo]   ESPERADO: traço livre (sem sólido, água nem degrau no caminho) acaba perto do fim, sem laço.
import { abrir } from '../r2_sequencias/base.mjs';
const [sem = 42, N = 400, so = ''] = process.argv.slice(2);
const j = await abrir({ semente: +sem, largura: 240, altura: 480, query: '' });
await j.passar(300);
const r = await j.ev(async ([N, sem, so, logs, porte, mono]) => { const g = __GALAPAGO__, c0 = g.corpo, m = g.mundo, P = 32;
  const vistos = new Set(); const orig = c0._raioContato; c0._raioContato = function (mm, k, l) { vistos.add(k); return orig.call(c0, mm, k, l); };
  c0._mundoDoPasso(m); for (let y = 2; y < m.alturaGrade - 2; y++) for (let x = 2; x < m.largura - 2; x++) c0._cortarContato(m, { x: x * 32, y: y * 32 }, { x: x * 32 + 32, y: y * 32 + 32 });
  delete c0._raioContato; const cols = [...vistos], lim = (() => { const p = c0.porte; c0.porte = porte; const l = c0.limitesContato(); c0.porte = p; return l; })();
  const mk = () => { const c = new c0.constructor(c0.defs); c.puloAuto = c0.puloAuto; c.porte = porte; c._autoEspera = 1e9; if (mono) { const pj = c._projetar; c._projetar = function (q, e) { const r = pj.call(this, q, e); return { s: Math.max(r.s, this.rotaT) }; }; } return c; };
  const eixo = (p, k) => { const x = k.b.x - k.a.x, y = k.b.y - k.a.y, l = x * x + y * y; const t = l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - k.a.x) * x + (p.y - k.a.y) * y) / l)); return Math.hypot(p.x - k.a.x - x * t, p.y - k.a.y - y * t); };
  let st = 77 + sem * 13; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  const sup = 0; const solido = (p, inf) => cols.find((k) => (k.tipo === 'arvore' || k.altura > lim.passaPorCima) && eixo(p, k) < k.raio + inf);
  const dentroMapa = (p) => p.x > 3 * P && p.y > 3 * P && p.x < (m.largura - 3) * P && p.y < (m.alturaGrade - 3) * P;
  const res = [], tr = []; const casos = [];
  const tipos = ['curto', 'longo', 'curva', 'laco', 'vaivem', 'tronco', 'pedra', 'caido', 'agua'];
  for (let i = 0, guarda = 0; i < N && guarda < N * 40; guarda++) {
    const tipo = so || tipos[Math.floor(R() * tipos.length)]; const c = mk(); c.rng = new c0.rng.constructor(1 + i);
    const mm = c._mundoDoPasso(m); const pt = tipo === 'ponte' ? cols.filter((k) => k.ponte) : null; if (pt && !pt.length) break; const kp = pt?.[Math.floor(R() * pt.length)]; const up = .2 + R() * .6, em = R() < .6;
    const de = kp ? { x: kp.a.x + (kp.b.x - kp.a.x) * up, y: kp.a.y + (kp.b.y - kp.a.y) * up } : { x: (8 + R() * (m.largura - 16)) * P, y: (8 + R() * (m.alturaGrade - 16)) * P };
    if (!kp && (mm.bloqueio(mm.celulaDe(de), 0) !== '' || solido(de, 0.45 * P))) continue;
    let a = R() * 6.283, L = tipo === 'curto' ? 0.5 + R() * 1.5 : 2 + R() * 7; const pts = [{ ...de }];
    const passo = 0.2 * P;
    if (['tronco', 'pedra', 'caido'].includes(tipo)) { const t = { tronco: 'arvore', pedra: 'pedra', caido: 'tronco' }[tipo]; const perto = cols.filter((k) => k.tipo === t && (t === 'arvore' || k.altura > lim.passaPorCima) && Math.hypot(k.a.x - de.x, k.a.y - de.y) < 8 * P && Math.hypot(k.a.x - de.x, k.a.y - de.y) > P); if (!perto.length) continue; const k = perto[Math.floor(R() * perto.length)]; const u = R(); const f = { x: k.a.x + (k.b.x - k.a.x) * u + (R() * 2 - 1) * k.raio * .8, y: k.a.y + (k.b.y - k.a.y) * u + (R() * 2 - 1) * k.raio * .8 }; a = Math.atan2(f.y - de.y, f.x - de.x); L = Math.hypot(f.y - de.y, f.x - de.x) / P; }
    const curv = tipo === 'curva' ? (R() * 2 - 1) * 0.5 : tipo === 'laco' ? (R() < .5 ? 1 : -1) * 6.283 * 1.15 / (L / 0.2) : 0; let p = { ...de }; const n = Math.max(2, Math.round(L * P / passo));
    for (let q = 1; q <= n; q++) { p = { x: p.x + Math.cos(a) * L * P / n, y: p.y + Math.sin(a) * L * P / n }; a += curv; if (tipo === 'vaivem' && q === Math.floor(n * .6)) a += 3.1416 + (R() - .5) * .4; pts.push(p); }
    if (kp) { pts.length = 1; L = 4 + R() * 3; const s1 = R() < .5 ? 1 : -1, e = Math.atan2((kp.b.y - kp.a.y) * s1, (kp.b.x - kp.a.x) * s1); let h = e + (R() * 2 - 1) * 1.4, p = { ...de }; for (let q = 0; q < L / .15; q++) { h += Math.atan2(Math.sin(e - h), Math.cos(e - h)) * .3; p = { x: p.x + Math.cos(h) * .15 * P, y: p.y + Math.sin(h) * .15 * P }; pts.push(p); } }
    if (!pts.every(dentroMapa)) continue; const fim = pts[pts.length - 1];
    const agua = pts.some((q) => mm.bloqueio(mm.celulaDe(q), 0) === 'terreno'); if (tipo === 'agua' && !agua) continue;
    i++;
    let terr = agua, sol = null; for (let q = 1; q < pts.length; q++) { sol ??= solido(pts[q], 0.4 * P) ?? null; if (Object.getPrototypeOf(m).limitarSegmento.call(mm, pts[q - 1], pts[q], 0) && Math.hypot((() => { const z = Object.getPrototypeOf(m).limitarSegmento.call(mm, pts[q - 1], pts[q], 0); return z.x - pts[q].x; })(), 0) > .5) terr = true; }
    c.pos = { ...de }; c.olhar = { x: Math.cos(R() * 6.283), y: Math.sin(R() * 6.283) };
    const vivo = R() < .6, Tdes = 0.2 + L * 0.08; let t = 0, and = 0, giro = 0, ant = null, inverte = 0, costas = 0, dentro = null, ev = [], perto = 1e9, tPerto = 0, arT = null; let ini = false, tJunto = null; if (logs.includes(i)) tr.push(i + ' traço ' + pts.filter((_, q) => q % 4 === 0 || q === pts.length - 1).map((p) => (p.x / P).toFixed(1) + ',' + (p.y / P).toFixed(1)).join(' ') + '\n sólidos ' + cols.filter((k) => pts.some((p) => eixo(p, k) < k.raio + 1.2 * P)).map((k) => [k.tipo, (k.a.x / P).toFixed(2), (k.a.y / P).toFixed(2), 'r', (k.raio / P).toFixed(2), 'h', k.altura.toFixed(2)].join(' ')).join(' ; '));
    if (!vivo) { c.tracar(pts, m, true, []); c.finalizarRota([]); }
    const pos = []; const correr = R() < .25; let seg = false;
    for (; t < 25; t += 1 / 60) {
      if (vivo && t <= Tdes + 1 / 60) { const q = Math.max(3, Math.min(pts.length, Math.ceil(pts.length * t / Tdes))); c.tracar(pts.slice(0, q), m, !ini, []); ini = true; }
      if (correr && !seg && t > Tdes + .2 && c.emRota()) { c.comandar({ acao: 'segurar' }, m, []); seg = true; }
      const x = c.pos.x, y = c.pos.y; pos.push(x, y); c.passo(1 / 60, m, []); const dx = c.pos.x - x, dy = c.pos.y - y, d = Math.hypot(dx, dy); and += d;
      ev.push(...c.drenarEventos());
      if (d > .05) { const h = Math.atan2(dy, dx); if (ant !== null) { const w = Math.atan2(Math.sin(h - ant), Math.cos(h - ant)); giro += Math.abs(w); if (Math.abs(w) > 2) inverte++; } ant = h; if ((dx * c.olhar.x + dy * c.olhar.y) / d < -.17) costas++; }
      const df = Math.hypot(c.pos.x - fim.x, c.pos.y - fim.y) / P; if (df < perto) { perto = df; tPerto = t; } if (df < 1.1) tJunto ??= t;
      if (logs.includes(i) && (Math.round(t * 60) % 6 === 0 || t > 6 && t < 6.12)) tr.push([i, t.toFixed(1), 'pos', (c.pos.x / P).toFixed(3), (c.pos.y / P).toFixed(3), "olhar", Math.round(Math.atan2(c.olhar.y, c.olhar.x) * 57.3), "ponte", !!c._naPonte, "saida", !!c._ponteSaida, "recarga", (c._recargas.pular ?? 0).toFixed(2), "z", c.z.toFixed(0), 'rotaT', (c.rotaT / P).toFixed(2), '/', (c.totalRota / P).toFixed(2), 'desv', c._desvios, 'lado', c._deslizeLado, ev.slice(-3).join('|')].join(' '));
      const k = cols.find((k) => (k.tipo === 'arvore' || k.altura > lim.passaPorCima) && !k.ponte && eixo(c.pos, k) < k.raio); if (k) { if (k.tipo === 'arvore' && c.noAr()) arT = 'arvore em pé no ar'; if (!c.noAr()) dentro = k.tipo; }
      if (!c.emRota() && !c.emInercia() && (!vivo || t > Tdes + .05)) break;
    }
    const df = Math.hypot(c.pos.x - fim.x, c.pos.y - fim.y) / P;
    const estado = !c.emRota() ? (ev.includes('esbarrao:arvore') ? 'esbarrao' : df > 1.5 ? 'ACABOU LONGE' : 'chegou') : c.barrado() ? 'BARRADA' : 'SEM FIM';
    const cat = terr ? 'terreno' : sol ? 'solido:' + sol.tipo : 'livre';
    let cob = 0; for (const q of pts) { let d = 1e9; for (let w = 0; w < pos.length; w += 2) d = Math.min(d, Math.hypot(pos[w] - q.x, pos[w + 1] - q.y)); cob = Math.max(cob, d / P); }
    const gasto = tJunto === null || L < 2 ? 0 : t - tJunto;
    res.push({ gasto, fimSol: solido(fim, 0.4 * P)?.tipo ?? '', tipo, cat, estado, t, L, and: and / P, giro: giro * 57.3, inverte, costas, dentro, arT, df });
    if (estado !== 'chegou' && estado !== 'esbarrao' || dentro || arT || giro > 25 || inverte > 3 || costas > 20 || t > 3 + L || (cob > 1.2 && estado !== 'esbarrao')) casos.push({ i, cob: +cob.toFixed(1), tipo, cat, estado, t: +t.toFixed(1), L: +L.toFixed(1), and: +(and / P).toFixed(1), giro: Math.round(giro * 57.3), inv: inverte, costas, df: +df.toFixed(2), perto: +perto.toFixed(2), dentro, arT, vivo, correr: seg, de: [de.x / P + g.origem.x, de.y / P + g.origem.y].map((v) => +v.toFixed(1)).join(), fim: [fim.x / P + g.origem.x, fim.y / P + g.origem.y].map((v) => +v.toFixed(1)).join() });
    if (i % 10 === 0) await new Promise((r) => setTimeout(r));
  }
  const tab = {}; for (const x of res) { const k = x.cat + ' / ' + x.estado; tab[k] = (tab[k] ?? 0) + 1; }
  const g2 = {}; for (const x of res) { const o = (g2['fim em ' + (x.fimSol || 'chão livre')] ??= { n: 0, 'rodeia >1,5 s': 0, 'rodeia >4 s': 0, 'sem fim em 25 s': 0, 'parou a >1,5 m': 0, 'esbarrou': 0 }); o.n++; if (x.estado === 'ACABOU LONGE') o['parou a >1,5 m']++; if (x.estado === 'esbarrao') o.esbarrou++; if (x.gasto > 1.5) o['rodeia >1,5 s']++; if (x.gasto > 4) o['rodeia >4 s']++; if (x.estado === 'SEM FIM') o['sem fim em 25 s']++; }
  return { g2, tr, n: res.length, tab, casos, cols: cols.length }; }, [+N, +sem, so, (process.argv[5] ?? '').split(',').filter(Boolean).map(Number), +(process.argv[7] ?? 1), process.argv[8] === 'mono']);
console.log('semente', sem, 'n', r.n, 'colisores', r.cols, r.tab); console.table(r.g2); console.log(r.tr.join('\n')); if (process.argv[6] !== 'curto') console.log(r.casos.map((c) => JSON.stringify(c)).join('\n').replaceAll('"', '')); console.log(j.erros);
await j.fechar(); process.exit(0);
