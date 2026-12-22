// Ela ANDA de verdade (traços de dedo em sequência, projetados do chão) ao longo do rio, clima LIMPO; lê a camada `agua` a cada 0,25 s
// e a distância exata à água e à corrente. Controle: parada 5 s no mesmo lugar -> nada muda.
import { abrirComSom } from '../r3_interface_som/apoio.mjs';
const sem = Number(process.argv[2] ?? 7), chuva = Number(process.argv[3] ?? 0);
const j = await abrirComSom({ semente: sem, largura: 300, altura: 600 });
await j.ev(() => document.getElementById('climaForcado').click()); await j.passar(500, 50);
const cam = await j.ev(() => {
  const g = window.__GALAPAGO__, o = { x: g.origem.x, y: g.origem.y }, W = g.agua.largura, H = g.agua.altura, rio = [], P = [];
  for (let z = 2; z < H - 2; z += 0.5) for (let x = 2; x < W - 2; x += 0.5) if (g.profundidadeAgua(o.x + x, o.y + z) >= 0.02) rio.push([o.x + x, o.y + z, Math.hypot(...g.correnteAgua(o.x + x, o.y + z))]);
  window.RIO = rio;
  for (let z = 24; z < H - 24; z++) for (let x = 24; x < W - 24; x++) { const X = o.x + x, Z = o.y + z; let d = 1e9, df = 1e9; for (const r of rio) { const q = Math.hypot(r[0] - X, r[1] - Z); d = Math.min(d, q); if (r[2] > 0.15) df = Math.min(df, q); } if (d > 2.4 && d < 4.4 && df < 6) P.push([X, Z]); }
  let melhor = []; for (let s = 0; s < P.length; s += 3) { const f = new Set(P); let a = P[s]; const c = [a]; f.delete(a); for (;;) { let b = null, dm = 2.3; for (const q of f) { const e = Math.hypot(q[0] - a[0], q[1] - a[1]); if (e < dm) { dm = e; b = q; } } if (!b) break; f.delete(b); c.push(b); a = b; } if (c.length > melhor.length) melhor = c; }
  return melhor.slice(0, 34);
});
console.log('caminho', cam.length, cam[0], cam.at(-1));
await j.ev(([x, z]) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; }, cam[0]);
await j.passar(1500, 50);
if (chuva) { await j.ev((c) => window.__GALAPAGO__.simularChuva(c, 60), chuva); console.log('choveu', chuva, 'por 60 s'); await j.passar(700, 50); }
const ler = async () => { const c = (await j.camadas()).agua; const p = await j.ev(() => { const g = window.__GALAPAGO__, x = g.origem.x + g.corpo.pos.x / 32, z = g.origem.y + g.corpo.pos.y / 32; let d = 1e9, df = 1e9; for (const r of window.RIO) { const q = Math.hypot(r[0] - x, r[1] - z); d = Math.min(d, q); if (r[2] > .15) df = Math.min(df, q); } return { x: +x.toFixed(1), z: +z.toFixed(1), d: +d.toFixed(1), df: +df.toFixed(1) }; }); return { ...p, vol: c.alvo, corte: c.corte }; };
const conta = (L) => { let t = 0, s = 0, and = 0; L.forEach((c, i) => { if (!i) return; const a = L[i - 1]; and += Math.hypot(c.x - a.x, c.z - a.z); if ((a.corte > 8000) !== (c.corte > 8000)) t++; if (Math.abs(20 * Math.log10((c.vol + 1e-3) / (a.vol + 1e-3))) > 3) s++; }); return `${and.toFixed(1)} m andados: rio<->abafado ${t}x, salto > 3 dB ${s}x`; };
let L = []; for (let k = 0; k < 12; k++) { L.push(await ler()); await j.passar(250, 50); } console.log('CONTROLE parada:', conta(L), JSON.stringify(L.at(-1)));
L = [];
for (let i = 5; i < cam.length; i += 5) {
  const pts = [cam[i - 3], cam[i - 2], cam[i - 1], cam[i]].filter(Boolean);
  const tela = await j.ev((pts) => { const g = window.__GALAPAGO__, w = g.world.wolf.root.position; const pr = (dx, dz) => { const v = w.clone(); v.x += dx; v.z += dz; v.project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }; const x = g.origem.x + g.corpo.pos.x / 32, z = g.origem.y + g.corpo.pos.y / 32; return [pr(0, 0), ...pts.map(([a, b]) => pr(a - x, b - z))]; }, pts);
  await j.toque('touchStart', [[...tela[0], 1]]); await j.passar(33, 33);
  for (let k = 1; k < tela.length; k++) for (let q = 1; q <= 3; q++) { const a = tela[k - 1], b = tela[k]; await j.toque('touchMove', [[a[0] + (b[0] - a[0]) * q / 3, a[1] + (b[1] - a[1]) * q / 3, 1]]); await j.passar(33, 33); }
  await j.toque('touchEnd', []);
  for (let k = 0; k < 14; k++) { L.push(await ler()); await j.passar(250, 50); }
}
let u = ''; for (const c of L) { const s = `${c.vol}/${c.corte}`; if (s !== u) console.log(`(${c.x},${c.z}) água a ${c.d} m, corrente a ${c.df} m: vol ${c.vol} corte ${c.corte}`); u = s; }
console.log('ANDANDO:', conta(L), '| ESPERADO ~0', j.erros.length);
await j.fechar(); process.exit(0);
