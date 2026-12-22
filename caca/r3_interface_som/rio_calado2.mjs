// Chuva comum (0,55) e o depois: (a) fração do chão seco a 2-9 m do rio em que a água "mais perto" vira poça/filme;
// (b) quanto dura; (c) quantas vezes o som troca de rio (16000 Hz) para lagoa (600 Hz) num passeio de 20 s ao longo do rio.
import { abrirComSom } from './apoio.mjs';
const j = await abrirComSom({ semente: Number(process.argv[2] ?? 42) });
await j.ev(() => { document.getElementById('climaForcado').click(); }); // CLIMA: LIMPO (só o simularChuva molha)
await j.passar(300, 90);
await j.ev(() => {
  const g = window.__GALAPAGO__, o = { x: g.origem.x, y: g.origem.y }, W = g.agua.largura, H = g.agua.altura, P = [];
  const rio = []; for (let z = 4; z < H - 4; z++) for (let x = 4; x < W - 4; x++) if (g.profundidadeAgua(o.x + x, o.y + z) > 0.05 && Math.hypot(...g.correnteAgua(o.x + x, o.y + z)) > 0.15) rio.push([o.x + x, o.y + z]);
  const aneis = [1.5, 3, 5, 8, 12, 17, 24], busca = (X, Z) => { if (g.profundidadeAgua(X, Z) >= 0.02) return [X, Z, 0]; for (const r of aneis) { const n = Math.max(8, Math.round(r * 1.6)); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, x = X + Math.cos(a) * r, z = Z + Math.sin(a) * r; if (g.profundidadeAgua(x, z) >= 0.02) return [x, z, r]; } } return null; };
  for (let z = 26; z < H - 26; z++) for (let x = 26; x < W - 26; x++) { const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0) continue; let d = 1e9; for (const r of rio) d = Math.min(d, Math.hypot(r[0] - X, r[1] - Z)); if (d > 2 && d < 9) P.push([X, Z]); }
  window.CONTA = () => { let corre = 0; for (const [X, Z] of P) { const w = busca(X, Z); if (w && Math.hypot(...g.correnteAgua(w[0], w[1])) >= 0.15) corre++; } return `${P.length} pontos a 2-9 m do rio: ${(100 * corre / P.length).toFixed(0)} % ouvem o rio`; };
});
const c = () => j.ev(() => window.CONTA());
console.log('seco      ', await c());
await j.ev(() => window.__GALAPAGO__.simularChuva(0.55, 60)); console.log('chuva 60 s', await c());
let t = 0; for (const s of [30, 60, 90, 120]) { await j.ev((s) => window.__GALAPAGO__.simularChuva(0, s), s); t += s; console.log(`parou há ${t} s`, await c()); }
await j.fechar(); process.exit(0);
