// Traço que TERMINA no tronco de uma árvore da mata, com os colisores reais do jogo (corpo puro, rápido). ESPERADO: 0 rotas sem fim.
import { abrir } from '../r2_sequencias/base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 240, altura: 480, query: process.argv[4] ?? '' });
await j.passar(300);
const r = await j.ev(async ([sorte]) => { const g = __GALAPAGO__, c = g.corpo, m = g.mundo;
  const vistos = new Set(); const orig = c._raioContato; c._raioContato = function (mm, k, l) { vistos.add(k); return orig.call(c, mm, k, l); };
  c._mundoDoPasso(m); for (let y = 2; y < m.alturaGrade - 2; y++) for (let x = 2; x < m.largura - 2; x++) c._cortarContato(m, { x: x * 32, y: y * 32 }, { x: x * 32 + 32, y: y * 32 + 32 });
  delete c._raioContato; const arv = [...vistos].filter((k) => k.tipo === 'arvore'); const cols = [...vistos];
  let st = 7; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; }; const res = { arv: arv.length, n: 0, lentas: 0, sem: 0, casos: [] };
  const posS = { ...c.pos };
  for (const k of arv) for (let v = 0; v < sorte; v++) { const a = R() * 6.283, de = { x: k.a.x + Math.cos(a) * 130, y: k.a.y + Math.sin(a) * 130 }; if (!m.dentro(m.celulaDe(de))) continue;
    if (cols.some((o) => o !== k && [0, .2, .4, .6, .8].some((t) => Math.hypot(o.a.x - de.x + (de.x - k.a.x) * t, o.a.y - de.y + (de.y - k.a.y) * t) < 40))) continue;
    const off = (R() * 2 - 1) * k.raio, f = { x: k.a.x - Math.sin(a) * off, y: k.a.y + Math.cos(a) * off };
    c.cancelarRota(); c._esbarradas.clear(); c._recargas = {}; c._puloT = 0; c.pos = { ...de }; const pts = []; for (let i = 0; i <= 12; i++) pts.push({ x: de.x + (f.x - de.x) * i / 12, y: de.y + (f.y - de.y) * i / 12 });
    c.tracar(pts, m, true, []); let t = 0, and = 0; for (; t < 20 && c.emRota(); t += 1 / 60) { const x = c.pos.x, y = c.pos.y; c.passo(1 / 60, m, []); if (t > 5) and += Math.hypot(c.pos.x - x, c.pos.y - y) / 32; }
    res.n++; if (c.emRota()) { res.sem++; const viz = cols.filter((o) => o !== k && Math.hypot(o.a.x - k.a.x, o.a.y - k.a.y) < 64).map((o) => o.tipo + '@' + (Math.hypot(o.a.x - k.a.x, o.a.y - k.a.y) / 32).toFixed(2)); if (res.casos.length < 12) res.casos.push({ de: [g.origem.x + de.x / 32, g.origem.y + de.y / 32].map((v) => +v.toFixed(2)), f: [g.origem.x + f.x / 32, g.origem.y + f.y / 32].map((v) => +v.toFixed(2)), raio: +(k.raio / 32).toFixed(2), off: +(off / 32).toFixed(2), and5a20: +and.toFixed(1), barr: c.barrado(), viz: viz.join(' ') }); } else if (t > 6) res.lentas++;
    if (res.n % 20 === 0) await new Promise((r) => setTimeout(r)); }
  c.cancelarRota(); c.pos = posS; return res; }, [+(process.argv[3] ?? 4)]);
console.log({ ...r, casos: undefined }); console.table(r.casos); console.log(j.erros);
await j.fechar(); process.exit(0);
