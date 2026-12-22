// Botes seguidos por duplo toque: quanto ela sai do lugar no QUADRO do pouso? node pouso_salto.mjs <semente>
import { abrir, save, leve } from './base.mjs';
const sem = +(process.argv[2] ?? 5), T0 = Date.now();
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-vida-v1': save(sem, {}, { idadeDias: 15, luas: 2 }) } }); await leve(j); await j.passar(200);
let botes = 0, saltos = [];
await j.ev(() => { window.B = { n: 0, s: [] }; let ant = null, bv = false, c0; window.roda = async (ms) => { for (let t = 0, k = 0; t < ms; t += 1000 / 60) { const g = __GALAPAGO__, c = g.corpo, o0 = g.origem.x + ',' + g.origem.y; const eraBote = !!c._bote, a = P(); __caca.quadro(1000 / 60); const p = P(), d = Math.hypot(p[0] - a[0], p[1] - a[1]); if (eraBote && !c._bote) B.n++; if (d > .4) B.s.push({ d: +d.toFixed(2), eraBote, agora: !!c._bote, z: +c.z.toFixed(1), rota: c.emRota(), janela: o0 !== g.origem.x + ',' + g.origem.y, cel: g.mundo.bloqueio(g.mundo.celulaDe(c.pos), 'superficie') }); if (++k % 8 === 0) await new Promise((r) => setTimeout(r, 0)); } }; });
let st = 7; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
for (let k = 0; Date.now() - T0 < 85000; k++) { const x = 20 + R() * 260, y = 140 + R() * 420; if (k % 10 === 0) await j.ev(() => document.getElementById('reporNecessidades').click()); for (let i = 0; i < 2; i++) { await j.toque('touchStart', [[x, y, 1]]); await j.ev(() => roda(50)); await j.toque('touchEnd', [[x, y, 1]]); await j.ev(() => roda(60)); } await j.ev(() => roda(1000)); }
const r = await j.ev(() => B); console.log('semente', sem, 'botes', r.n, 'saltos > 0,4 m num quadro', r.s.length, JSON.stringify(r.s.slice(0, 8))); await j.fechar(); process.exit(0);
