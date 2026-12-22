// JAN-3 no jogo: tronco-ponte REAL do mapa cortado por uma linha de troca (mundo ≡ 8 mod 16); botão LEVAR À PONTE.
import { comecar } from './apoio.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await comecar({ semente: sem, pref: {} }); await j.andar(10);
const lev = () => j.ev(async () => { const g = window.__GALAPAGO__, k = window.__k, b = document.getElementById('testePonte'); b.click(); const t = g.corpo.traco, m = (p) => [g.origem.x + p.x / 32, g.origem.y + p.y / 32]; const r = { o: k.st().o, ini: t.length > 1 && m(t[0]), fim: t.length > 1 && m(t.at(-1)) }; return r; });
const vistos = new Set(); let achou = null;
for (let i = 0; i < 14 && !achou; i++) {
  let r = await lev(); 
  if (!r.fim || !/\(\d+ M\)/.test(r.txt)) { await j.andar(50, 12); r = await lev(); }
  if (!r.fim) { console.log('nada', r.txt); await j.andar(40, 12); continue; }
  const ch = r.fim.map(Math.round).join();
  if (!vistos.has(ch)) { vistos.add(ch);
    for (const e of process.argv[3] ? [+process.argv[3]] : [0, 1]) { const a = r.ini[e], b = r.fim[e], s = Math.sign(b - a), L = Math.floor((Math.max(a, b) - 8) / 16) * 16 + 8; const lo = Math.min(a, b), hi = Math.max(a, b); const u = (L - a) / (b - a), len = Math.hypot(r.fim[0] - r.ini[0], r.fim[1] - r.ini[1]), d0 = u * len, d1 = len - d0; if (L > lo && L < hi && Math.min(d0, d1) > 1.2) achou = d0 <= d1 ? { e, s, L, ini: r.ini, fim: r.fim } : { e, s: -s, L, ini: r.fim, fim: r.ini }; }
    console.log('ponte', r.ini.map((v) => +v.toFixed(1)), '->', r.fim.map((v) => +v.toFixed(1)), achou ? 'CORTADA' : ''); }
  if (!achou) await j.ev(async (d) => { const k = window.__k, e = k.eu(); k.por(e.x + d[0], e.z + d[1]); await k.andar(60, 12); }, [[28, 0], [0, 28], [-28, 0], [28, 28], [0, -28]][i % 5]);
}
if (achou) for (const [rot, lado] of [['COM TROCA', -1], ['CONTROLE', 0.3], ['COM TROCA', -1]]) {
  const r = await j.ev(async ([A, lado]) => { const g = window.__GALAPAGO__, k = window.__k; const P = (d) => A.e === 0 ? [A.L + A.s * d, A.ini[1]] : [A.ini[0], A.L + A.s * d];
    k.por(...P(lado < 0 ? -26 : 14)); await k.andar(70, 12); if (lado > 0) { } k.ev.length = 0; k.por(...A.ini); const pts = []; for (let i = 1; i <= 24; i++) pts.push({ x: (A.ini[0] + (A.fim[0] - A.ini[0]) * i / 24 - g.origem.x) * 32, y: (A.ini[1] + (A.fim[1] - A.ini[1]) * i / 24 - g.origem.y) * 32 }); g.corpo.comandar({ acao: 'mover', alvo: pts[23], pontos: pts }, g.mundo, g.alvos);
    const o0 = k.st().o; const s = await k.andar(200, 5, () => false); const iT = s.findIndex((q) => q.o.join() !== o0.join());
    return { o0, trocaQ: iT < 0 ? null : [s[iT].q, s[iT].o], ev: k.ev.filter((e) => /ponte|pulo/.test(e[1])).map((e) => e.join(' ')), q0: s[0].q }; }, [achou, lado]);
  console.log(rot, JSON.stringify(r));
}
console.log(j.erros); process.exit(0);
