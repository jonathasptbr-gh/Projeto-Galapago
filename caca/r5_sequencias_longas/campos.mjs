import { abrir } from './base.mjs';
const T0 = Date.now();
for (const sem of process.argv.slice(2).map(Number)) { if (Date.now() - T0 > 90000) break; const j = await abrir({ semente: sem }); await j.passar(100);
 console.log(sem, await j.ev(() => { const g = __GALAPAGO__, c = g.corpo; const arv = c._religado.col.lista().filter((k) => k.tipo === 'arvore'); let b = 0, m = 0, t = 0; for (let x = 8; x < g.mundo.largura - 8; x += 1) for (let y = 8; y < g.mundo.alturaGrade - 8; y += 1) { if (g.mundo.bloqueio({ x, y }, 'superficie')) continue; let d = 1e9; for (const k of arv) d = Math.min(d, Math.hypot(k.a.x / 32 - x, k.a.y / 32 - y)); t++; if (d > 15) m++; b = Math.max(b, d); } return { nArv: arv.length, maxD: +b.toFixed(1), fracLonge15: +(m / t).toFixed(3) }; })); await j.fechar(); }
process.exit(0);
