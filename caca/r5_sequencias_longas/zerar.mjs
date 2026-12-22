import { abrir, save } from './base.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await abrir({ semente: sem, pref: { 'galapago-vida-v1': save(sem, { sono: .8 }) } });
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo; const o = []; let q = 0; const f = async (n, fn) => { for (let i = 0; i < n; i++) { __caca.quadro(1000 / 60); if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (fn?.()) return true; } };
  const b = document.getElementById('zerarTrecho'); const rep = document.getElementById('reporNecessidades'), sob = document.getElementById('sobrevivencia');
  const col = c._religado?.col ?? (await f(5), c._religado.col); const arv = col.lista().filter((k) => k.tipo === 'arvore');
  const lugares = []; for (let x = 24; x < g.mundo.largura - 24; x++) for (let y = 24; y < g.mundo.alturaGrade - 24; y++) { const p = { x: (x + .5) * 32, y: (y + .5) * 32 }; if (g.mundo.bloqueio({ x, y }, 'superficie') || g.profundidadeAgua(g.origem.x + x + .5, g.origem.y + y + .5) > .02) continue; let d = 1e9, n = 0; for (const k of arv) { const e = Math.hypot(k.a.x - p.x, k.a.y - p.y) / 32; d = Math.min(d, e); if (e < 3) n++; } if (d > .8) lugares.push({ p, d, n }); }
  lugares.sort((a, b) => b.n - a.n); const L = [...lugares.slice(0, 3), ...lugares.sort((a, b) => b.d - a.d).slice(0, 2)];
  for (const lg of L) { const W = g.mundo.largura; c.cancelarRota(); c._autoEspera = 0; c.pos = { ...lg.p }; await f(300); await f(1500, () => c.autonomia === 'vagar'); await f(20);
    while (!b.textContent.includes('SONO')) b.click(); const a0 = c.autonomia; b.click(); const l = [];
    await f(60 * 9, () => { const s = c.autonomia + (c.bloqueio.quieta ? 'Q' : '') + (c.emRota() ? 'R' : ''); if (l[l.length - 1]?.[0] !== s) l.push([s, aviso()]); });
    const p = P(); let wk = 0; await f(300, () => { if (c.emDeslocamento()) wk++; }); const p2 = P(); o.push({ d: +lg.d.toFixed(1), n: lg.n, a0, l, wk, mov: Math.hypot(p2[0] - p[0], p2[1] - p[1]), clipe: g.world.wolf.faseMarcha()?.clipe }); rep.click(); sob.click(); sob.click(); await f(60); }
  return o; });
for (const x of r) console.log(JSON.stringify(x)); await j.fechar(); process.exit(0);
