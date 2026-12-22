// Traço que acaba logo depois (ou em cima) de pedra/tronco baixo e largo: o pulo automático pousa dentro do obstáculo?
import { abrir } from './abrir.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 42) }); await j.passar(300);
const r = await j.ev(() => {
  const g = window.__GALAPAGO__, c = g.corpo, m = g.mundo, PX = 32, o = g.origem; c.passo(1 / 60, m, []);
  let s = 5; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); const cl = g.janela.largura;
  const L = g.cenaJanela.colisoresCorpo().filter((k) => k.altura > .12 && k.altura <= .45 && (k.tipo === 'tronco' || k.raio > .35)).map((k) => ({ ax: k.ax - o.x, ay: k.az - o.y, bx: k.bx - o.x, by: k.bz - o.y, r: k.raio, t: k.tipo, h: k.altura })).filter((k) => k.ax > 10 && k.ay > 10 && k.ax < cl - 10 && k.ay < cl - 10);
  const d = (k, x, y) => { const ex = k.bx - k.ax, ey = k.by - k.ay, l = ex * ex + ey * ey, t = l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - k.ax) * ex + (y - k.ay) * ey) / l)); return Math.hypot(x - k.ax - ex * t, y - k.ay - ey * t); };
  const R = {};
  for (const alem of [0.4, 0.7, 1, 1.5]) { const q = (R['fim ' + alem + ' m além do eixo'] = { pulou: 0, acabouDentro: 0, ex: [] });
    for (let i = 0; i < 1500 && q.pulou < 80; i++) { const k = L[Math.floor(rnd() * L.length)]; if (!k) break; const t = .2 + .6 * rnd(), cx = k.ax + (k.bx - k.ax) * t, cy = k.ay + (k.by - k.ay) * t; const a = k.t === 'tronco' ? Math.atan2(k.by - k.ay, k.bx - k.ax) + Math.PI / 2 * (rnd() < .5 ? 1 : -1) + (rnd() - .5) * .6 : rnd() * 6.28;
      const P = (z) => ({ x: (cx + Math.cos(a) * z) * PX, y: (cy + Math.sin(a) * z) * PX }), p = P(-3); if (!m.andavel(m.celulaDe(p), 'superficie') || L.some((z) => d(z, p.x / PX, p.y / PX) < z.r + .4)) continue; let f = false; for (let z = -3; z < 2; z += .25) if (m.falesiaEm(P(z))) f = true; if (f) continue;
      c.cancelarRota(); c._puloT = 0; c._recargas = {}; c.z = 0; c.pos = p; c.olhar = { x: Math.cos(a), y: Math.sin(a) }; const pts = []; for (let z = -3; z <= alem + 1e-6; z += .1) pts.push(P(z)); c.comandar({ acao: 'mover', pontos: pts }, m, []); c.drenarEventos(); let ob = false;
      for (let n = 0; n < 420; n++) { c.passo(1 / 60, m, []); if (c.drenarEventos().some((e) => e.startsWith('pulo:obstaculo'))) ob = true; if (!c.emRota() && !c.emInercia() && !c.noAr()) break; }
      if (!ob) continue; q.pulou++; const dd = d(k, c.pos.x / PX, c.pos.y / PX); if (dd < k.r) { q.acabouDentro++; if (q.ex.length < 2) q.ex.push([k.t, 'r' + k.r.toFixed(2), 'h' + k.h.toFixed(2), 'dist ao eixo ' + dd.toFixed(2)].join(' ')); } } }
  return R; }); console.log(JSON.stringify(r, null, 1)); await j.fechar(); process.exit(0);
