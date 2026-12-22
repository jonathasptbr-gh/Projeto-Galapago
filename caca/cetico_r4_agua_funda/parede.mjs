// Ela em pé na margem seca virada para a água, segura 2x por toque (crateras rente à margem), depois traços por toque do centro para 12 rumos. Vários lagos/rios por semente. args: semente query ncrateras nlugares
import { abrir, fim } from '../r4_agua_funda/base.mjs';
const [s, q, n, nl] = [+(process.argv[2] ?? 42), process.argv[3] ?? '', +(process.argv[4] ?? 2), +(process.argv[5] ?? 3)];
const j = await abrir({ semente: s, query: q, largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '0' } });
await j.passar(500);
const ls = await j.ev((nl) => { const G = __GALAPAGO__, [ox, oz] = G.janela.origem, r = []; const P = (u, v) => G.profundidadeAgua(u + .5, v + .5);
  for (let z = oz + 16; z < oz + 64; z += 2) for (let x = ox + 16; x < ox + 64; x += 2) for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (P(x, z) <= .02 && P(x + ux, z + uz) <= .15 && P(x + 2 * ux, z + 2 * uz) > .1 && P(x + 3 * ux, z + 3 * uz) > .15) { if (r.every((a) => Math.hypot(a.x - x, a.z - z) > 9)) r.push({ x: x + .5, z: z + .5, ux, uz }); }
  return r.slice(0, nl); }, nl);
let tr = 0, tot = 0;
for (const a of ls) { await j.ev(async (a) => { T.por(a.x, a.z); __GALAPAGO__.corpo.olhar = { x: a.ux, y: a.uz }; await __caca.passar(300, 16.7); }, a);
  const antes = await j.ev(() => __GALAPAGO__.edicoesRelevo.length);
  for (let k = 0; k < n; k++) { await j.toque('touchStart', [[60, 520, 1]]); await j.passar(700); await j.toque('touchEnd', []); await j.passar(500); } await j.passar(7000);
  const c = await j.ev((i) => { const G = __GALAPAGO__, e = G.edicoesRelevo; if (e.length <= i) return null; const l = e.at(-1); return [l.x, l.z, e.length - i, +G.profundidadeAgua(l.x, l.z).toFixed(2)]; }, antes);
  console.log('lugar', JSON.stringify(a), 'crateras', JSON.stringify(c)); if (!c || c[3] < .45) continue;
  for (let r = 0; r < 12; r++) { await j.ev(async (c) => { T.por(c[0], c[1]); await __caca.passar(150, 16.7); }, c); const u = [Math.cos(r * Math.PI / 6), Math.sin(r * Math.PI / 6)];
    await j.toque('touchStart', [[180, 380, 1]]); for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[180 + u[0] * 14 * k, 380 + u[1] * 14 * k, 1]]); await j.passar(33); } await j.toque('touchEnd', []);
    const R = await j.ev(async (c) => { const G = __GALAPAGO__; let a = T.m(), par = 0, o = null, k = 0; for (; k < 480 && G.corpo.emRota(); k++) { __caca.quadro(16.7); const m = T.m(); if (Math.hypot(m.x - a.x, m.z - a.z) < .0003) { par++; if (par > 5) o ??= m; } a = m; if (k % 60 === 0) await new Promise((r) => setTimeout(r, 0)); }
      let mx = 0; if (o) for (let i = 0; i < 16; i++) mx = Math.max(mx, G.mundo.inclinacaoNo(T.p(o.x + Math.cos(i * .3927) * .15, o.z + Math.sin(i * .3927) * .15))); return { s: +(k / 60).toFixed(1), parada: +(par / 60).toFixed(1), prof: o && +G.profundidadeAgua(o.x, o.z).toFixed(2), leito: Math.round(mx), saiu: +Math.hypot(a.x - c[0], a.z - c[1]).toFixed(2), rota: G.corpo.emRota() }; }, c);
    tot++; const t = R.parada > 2 && R.prof >= .45; if (t) tr++; if (R.parada > 1) console.log(`  rumo tela ${r * 30}°`, JSON.stringify(R), t ? 'TRAVADA NADANDO' : ''); } }
console.log(`s${s} n${n}: ESPERADO 0 travados em água funda; OBTIDO ${tr} de ${tot}`); await fim(j);
