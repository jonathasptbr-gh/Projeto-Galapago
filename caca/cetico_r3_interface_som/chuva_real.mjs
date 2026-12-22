// Chuva pelo CLIMA do jogo (não simularChuva), ela PARADA a ~3-4 m do rio; lê a camada `agua`/`chuva` a cada 10 s, depois LIMPO.
// Controle: o mesmo tempo antes, com LIMPO. Também diz a profundidade da água escolhida pela busca.
import { abrirComSom } from '../r3_interface_som/apoio.mjs';
const sem = Number(process.argv[2] ?? 7), alvo = process.argv[3] ?? 'CHUVA', seg = Number(process.argv[4] ?? 60), idx = Number(process.argv[5] ?? 0);
const j = await abrirComSom({ semente: sem });
const clima = async (r) => { for (let k = 0; k < 12; k++) { const t = await j.ev(() => document.getElementById('climaForcado').textContent); if (t.includes(r)) return t; await j.ev(() => document.getElementById('climaForcado').click()); await j.passar(60, 50); } return 'nao achei'; };
console.log(await clima('LIMPO')); await j.passar(500, 50);
const p = await j.ev((idx) => { const g = window.__GALAPAGO__, o = g.origem, W = g.agua.largura, H = g.agua.altura, rio = [], P = [];
  for (let z = 2; z < H - 2; z++) for (let x = 2; x < W - 2; x++) if (g.profundidadeAgua(o.x + x, o.y + z) > 0.02) rio.push([o.x + x, o.y + z, Math.hypot(...g.correnteAgua(o.x + x, o.y + z))]);
  for (let z = 26; z < H - 26; z++) for (let x = 26; x < W - 26; x++) { const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0) continue; let d = 1e9, v = 0; for (const r of rio) { const q = Math.hypot(r[0] - X, r[1] - Z); if (q < d) { d = q; v = r[2]; } } if (d > 2.6 && d < 3.6 && v > .15) P.push([X, Z, +d.toFixed(1)]); }
  const q = P[Math.floor(P.length * (0.15 + 0.35 * idx))]; g.corpo.cancelarRota(); g.corpo.pos = { x: (q[0] - o.x) * 32, y: (q[1] - o.y) * 32 }; return q; }, idx);
console.log('ponto', p);
const ler = async (r) => { await j.ev((q) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (q[0] - g.origem.x) * 32, y: (q[1] - g.origem.y) * 32 }; }, p); await j.passar(650, 50); const c = await j.camadas(); console.log(r, `rio vol ${c.agua.alvo} corte ${c.agua.corte} | chuva vol ${c.chuva.alvo}`, await j.ev(() => { const g = window.__GALAPAGO__, x = g.origem.x + g.corpo.pos.x / 32, z = g.origem.y + g.corpo.pos.y / 32; for (const r of [0, 1.5, 3, 5, 8]) { const n = r ? Math.max(8, Math.round(r * 1.6)) : 1; for (let k = 0; k < n; k++) { const a = k / n * 6.283185, d = g.profundidadeAgua(x + Math.cos(a) * r, z + Math.sin(a) * r); if (d >= 0.02) return `| água achada a ${r} m com ${(d * 100).toFixed(1)} cm`; } } return ''; })); };
for (let t = 0; t <= 10; t += 5) { await j.passar(5000, 66); await ler(`limpo ${t + 5} s`); }
console.log(await clima(alvo)); for (let t = 10; t <= seg; t += 10) { await j.passar(10000, 66); await ler(`${alvo} ${t} s`); }
console.log(await clima('LIMPO')); for (let t = 15; t <= 90; t += 15) { await j.passar(15000, 66); await ler(`parou há ${t} s`); }
console.log(j.erros.length); await j.fechar(); process.exit(0);
