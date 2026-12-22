// Rotas sorteadas com os colisores reais (corpo puro): quantas ficam PARADAS para sempre com a rota viva (barrado) e o que as barra.
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480 });
await j.passar(300);
const r = await j.ev(async ([N]) => { const g = __GALAPAGO__, c = g.corpo, m = g.mundo; let st = 11; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  const res = { n: 0, barradas: 0, laco: 0, latMax: [], casos: [], pulosMax: 0, dentro: 0 }; const posS = { ...c.pos };
  const dT = (p, t) => { let q = 1e9; for (let i = 1; i < t.length; i++) { const a = t[i - 1], b = t[i], x = b.x - a.x, y = b.y - a.y, l = x * x + y * y || 1, u = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / l)); q = Math.min(q, Math.hypot(p.x - a.x - x * u, p.y - a.y - y * u)); } return q; };
  for (let n = 0; n < N; n++) { const p0 = { x: (10 + R() * (m.largura - 20)) * 32, y: (10 + R() * (m.alturaGrade - 20)) * 32 }; let a = R() * 6.283; const cur = (R() - .5) * .5; const pts = [p0]; for (let i = 0; i < 18; i++) { const u = pts.at(-1); pts.push({ x: u.x + Math.cos(a) * 16, y: u.y + Math.sin(a) * 16 }); a += cur; }
    c.cancelarRota(); c._esbarradas.clear(); c._recargas = {}; c._puloT = 0; c._naPonte = null; c.pos = { ...p0 }; c.tracar(pts, m, true, []); let t = 0, dm = 0, and = 0, pul = 0; c.drenarEventos();
    for (; t < 20 && c.emRota(); t += 1 / 60) { const x = c.pos.x, y = c.pos.y; c.passo(1 / 60, m, []); pul += c.drenarEventos().filter((e) => e === 'pulo:auto').length; if (t > 15) and += Math.hypot(c.pos.x - x, c.pos.y - y) / 32; if (c.emRota()) dm = Math.max(dm, dT(c.pos, pts) / 32); }
    res.n++; res.latMax.push(dm); res.pulosMax = Math.max(res.pulosMax, pul); if (c.emRota()) { if (and < .05) { res.barradas++; } else res.laco++; if (res.casos.length < 10) { const u = c._contatoUltimo; res.casos.push({ de: [g.origem.x + p0.x / 32, g.origem.y + p0.y / 32].map((v) => +v.toFixed(1)).join(), andouFim: +and.toFixed(2), falta_m: +((c.totalRota - c.rotaT) / 32).toFixed(1), barr: c.barrado(), col: u && u.tipo, alt: u && +u.altura.toFixed(2), pul }); } }
    if (n % 20 === 0) await new Promise((r) => setTimeout(r)); }
  c.cancelarRota(); c.pos = posS; res.latMax.sort((a, b) => a - b); const L = res.latMax; res.latMax = [.5, .9, .99, 1].map((q) => +L[Math.min(L.length - 1, Math.floor(L.length * q))].toFixed(2)); return res; }, [+(process.argv[3] ?? 500)]);
console.log({ ...r, casos: undefined }); console.table(r.casos); console.log(j.erros);
await j.fechar(); process.exit(0);
