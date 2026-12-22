import { abrir } from './abrir.mjs';
const sem = Number(process.argv[2] ?? 42), N = Number(process.argv[3] ?? 300), sprint = process.argv[4] === '1', porte=Number(process.argv[5]??1);
const j = await abrir({ semente: sem });
await j.passar(300);
const r = await j.ev(([N, sprint, porte]) => {
  const g = window.__GALAPAGO__, c = g.corpo, m = g.mundo, PX = 32; c.porte = porte;
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const W = g.janela.largura, H = g.janela.altura;
  c.passo(1 / 60, m, []);
  const col = [];
  // colisores reais: capturar pela cenaJanela
  for (const k of g.cenaJanela.colisoresCorpo()) col.push({ tipo: k.tipo, a: { x: (k.ax - g.origem.x) * PX, y: (k.az - g.origem.y) * PX }, b: { x: (k.bx - g.origem.x) * PX, y: (k.bz - g.origem.y) * PX }, raio: k.raio * PX, altura: k.altura, ponte: k.ponte });
  const d2 = (p, k) => { const ex = k.b.x - k.a.x, ey = k.b.y - k.a.y, l = ex * ex + ey * ey; const t = l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - k.a.x) * ex + (p.y - k.a.y) * ey) / l)); return Math.hypot(p.x - k.a.x - ex * t, p.y - k.a.y - ey * t); };
  const dentro = (p) => { let w = null, f = 0; for (const k of col) { if (k.altura <= 0.12*porte) continue; const x = k.raio - d2(p, k); if (x > f) { f = x; w = k; } } return w ? { tipo: w.tipo, fundo: +(f / PX).toFixed(2), altura: +w.altura.toFixed(2), raio: +(w.raio / PX).toFixed(2) } : null; };
  const out = { n: 0, chegou: 0, preso: [], dentro: [], lento: [], giro: [] , ncol: col.length, W, H, porte: c.porte};
  let tent = 0;
  while (out.n < N && tent++ < N * 20) {
    const p = { x: (12 + rnd() * (W - 24)) * PX, y: (12 + rnd() * (H - 24)) * PX };
    const a = rnd() * 6.2832, L = 8 * PX, q = { x: p.x + Math.cos(a) * L, y: p.y + Math.sin(a) * L };
    if (!m.andavel(m.celulaDe(p), 'superficie') || m.falesiaEm(p) || dentro(p)) continue;
    if (col.some((k) => d2(p, k) < k.raio + 10)||col.some((k) => d2(q, k) < k.raio + 10)) continue;
    c.cancelarRota(); c._puloT = 0; c._recargas = {}; c.energia = 1; c._naPonte = null; c.z = 0; c._sprintCaudaT = 0; c._bote = false; c._esbarraoT=0; c.atordoadoT=0;
    c.pos = { ...p }; c.olhar = { x: Math.cos(a), y: Math.sin(a) };
    const pts = []; for (let i = 0; i <= 32; i++) pts.push({ x: p.x + (q.x - p.x) * i / 32, y: p.y + (q.y - p.y) * i / 32 });
    c.comandar({ acao: 'mover', pontos: pts }, m, []);
    if (sprint) c.comandar({ acao: 'segurar' }, m, []);
    c.drenarEventos(); out.n++;
    let parado = 0, k = 0, ev = [], giro = 0, ou = null, dw = null, prof = 0, alt=0;
    for (; k < 60 * 14 && c.emRota(); k++) {
      const b = { ...c.pos };
      if (sprint) c.energia = 1;
      c.passo(1 / 60, m, []);
      for (const e of c.drenarEventos()) if (/pulo|esbarr|ponte/.test(e)) ev.push(e);
      const mv = Math.hypot(c.pos.x - b.x, c.pos.y - b.y);
      parado = mv < 0.05 ? parado + 1 : 0;
      if (!c.noAr()) { const d = dentro(c.pos); if (d && d.fundo > (dw?.fundo ?? 0.03)) dw = d; }
      if (mv > .05) { const an = Math.atan2(c.pos.y - b.y, c.pos.x - b.x); if (ou !== null) { const da = Math.abs(Math.atan2(Math.sin(an - ou), Math.cos(an - ou))); if (da > 1) giro++; } ou = an; }
      if (parado > 120) break;
    }
    const inf = { p: [+(p.x / PX + g.origem.x).toFixed(1), +(p.y / PX + g.origem.y).toFixed(1)], ang: +a.toFixed(2), fim: [+(c.pos.x / PX + g.origem.x).toFixed(2), +(c.pos.y / PX + g.origem.y).toFixed(2)], falta: +(Math.hypot(q.x - c.pos.x, q.y - c.pos.y) / PX).toFixed(1), s: +(k / 60).toFixed(1), ev: [...new Set(ev)].join() };
    if (dw) out.dentro.push({ ...inf, ...dw });
    if (giro > 6) out.giro.push({ ...inf, giro });
    if (parado > 120) {
      const viz = col.filter((k) => d2(c.pos, k) < k.raio + 0.6 * PX).map((k) => `${k.tipo} r${(k.raio / PX).toFixed(2)} h${k.altura.toFixed(2)} d${((d2(c.pos, k)-k.raio)/PX).toFixed(2)}`);
      const f = { x: c.pos.x + Math.cos(a) * 8, y: c.pos.y + Math.sin(a) * 8 };
      let ing = false; for (let t = 0; t < 6.28; t += .5) if (m.falesiaEm({ x: c.pos.x + Math.cos(t) * 14, y: c.pos.y + Math.sin(t) * 14 })) ing = true;
      out.preso.push({ ...inf, viz: viz.join('|'), falesia: ing });
    } else if (k >= 60 * 14) { const viz = col.filter((k) => d2(c.pos, k) < k.raio + 0.8 * PX && k.altura > 0.12*porte).map((k) => `${k.tipo} r${(k.raio / PX).toFixed(2)} h${k.altura.toFixed(2)}`); for (const o of m.objetos) if (o.tipo==='arvore' && Math.hypot((o.celula[0]+.5)*PX-c.pos.x,(o.celula[1]+.5)*PX-c.pos.y)<1.3*PX) viz.push('arvore'); let ing=false; for (let t = 0; t < 6.28; t += .5) if (m.falesiaEm({ x: c.pos.x + Math.cos(t) * 14, y: c.pos.y + Math.sin(t) * 14 })) ing = true; out.lento.push({...inf,giro,viz:viz.join('|'),falesia:ing}); } else out.chegou++;
  }
  return out;
}, [N, sprint, porte]);
const pf = r.preso.filter((x) => x.falesia).length;
console.log(`sem ${sem} sprint ${sprint} porte ${r.porte} rotas ${r.n} chegou ${r.chegou} preso ${r.preso.length} (falesia ${pf}) lento ${r.lento.length} dentro ${r.dentro.length} giro ${r.giro.length} col ${r.ncol} jan ${r.W}`);
for (const x of r.preso.filter((x) => !x.falesia).slice(0, 12)) console.log(' preso', JSON.stringify(x));
for (const x of r.lento.slice(0, 12)) console.log(' lento', JSON.stringify(x));
for (const x of r.dentro.slice(0, 4)) console.log(' dentro', JSON.stringify(x));
for (const x of r.giro.slice(0, 2)) console.log(' giro', JSON.stringify(x));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
