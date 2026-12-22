import { abrir, save } from './base.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await abrir({ semente: sem, pref: { 'galapago-vida-v1': save(sem, { sono: .8 }) } });
j.page.on("console", (m) => m.text()[0] === "R" && console.log(m.text()));
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo; const o = []; let q = 0; const f = async (n, fn) => { for (let i = 0; i < n; i++) { __caca.quadro(1000 / 60); if (++q % 8 === 0) await new Promise((r) => setTimeout(r, 0)); if (fn?.()) return true; } };
  const b = document.getElementById('zerarTrecho'); const rep = document.getElementById('reporNecessidades'), sob = document.getElementById('sobrevivencia');
  const col = c._religado?.col ?? (await f(5), c._religado.col); const arv = col.lista().filter((k) => k.tipo === 'arvore');
  const lugares = []; for (let x = 24; x < g.mundo.largura - 24; x++) for (let y = 24; y < g.mundo.alturaGrade - 24; y++) { const p = { x: (x + .5) * 32, y: (y + .5) * 32 }; if (g.mundo.bloqueio({ x, y }, 'superficie') || g.profundidadeAgua(g.origem.x + x + .5, g.origem.y + y + .5) > .02) continue; let d = 1e9, n = 0; for (const k of arv) { const e = Math.hypot(k.a.x - p.x, k.a.y - p.y) / 32; d = Math.min(d, e); if (e < 3) n++; } if (d > .7 && d < 1.3) lugares.push({ p, d, n }); }
  const L = []; for (let i = 0; i < 10; i++) L.push(lugares[Math.floor(lugares.length * (i + .5) / 10)]);
  for (const lg of L) { const W = g.mundo.largura; c.cancelarRota(); c._autoEspera = 0; c.pos = { ...lg.p }; await f(20); await f(900, () => c.autonomia === 'vagar'); await f(3);
    while (!b.textContent.includes('SONO')) b.click(); const a0 = c.autonomia; b.click(); const l = [];
    await f(60 * 7, () => { const s = c.autonomia + (c.bloqueio.quieta ? 'Q' : '') + (c.emRota() ? 'R' : ''); if (l[l.length - 1]?.[0] !== s) l.push([s, aviso()]); });
    const p = P(); let wk = 0; await f(300, () => { if (c.emDeslocamento()) wk++; }); const p2 = P(); console.log("R" + JSON.stringify({ d: +lg.d.toFixed(1), n: lg.n, a0, l, wk, mov: Math.hypot(p2[0] - p[0], p2[1] - p[1]), clipe: g.world.wolf.faseMarcha()?.clipe })); rep.click(); sob.click(); sob.click(); await f(60); }
  return o; });
for (const x of r) console.log(JSON.stringify(x)); await j.fechar(); process.exit(0);
