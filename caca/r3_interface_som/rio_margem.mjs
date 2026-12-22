// Tempo seco: ela acompanha o rio a ~4 m da margem com corrente, 1 m a cada 0,5 s (2 m/s). O som do rio fica firme?
import { abrirComSom } from './apoio.mjs';
const j = await abrirComSom({ semente: Number(process.argv[2] ?? 42) });
await j.ev(() => document.getElementById('climaForcado').click());
const cam = await j.ev(() => {
  const g = window.__GALAPAGO__, o = { x: g.origem.x, y: g.origem.y }, W = g.agua.largura, H = g.agua.altura, rio = [], P = [];
  for (let z = 4; z < H - 4; z += 0.5) for (let x = 4; x < W - 4; x += 0.5) if (g.profundidadeAgua(o.x + x, o.y + z) > 0.02) rio.push([o.x + x, o.y + z, Math.hypot(...g.correnteAgua(o.x + x, o.y + z))]);
  for (let z = 22; z < H - 22; z++) for (let x = 22; x < W - 22; x++) { const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0) continue; let d = 1e9, df = 1e9; for (const r of rio) { const q = Math.hypot(r[0] - X, r[1] - Z); d = Math.min(d, q); if (r[2] > 0.15) df = Math.min(df, q); } if (d > 3.4 && d < 4.6 && df < 6) P.push([X, Z, +d.toFixed(1), +df.toFixed(1)]); }
  let melhor = []; for (let s = 0; s < P.length; s += 3) { const falta = new Set(P); let a = P[s]; const c = [a]; falta.delete(a); for (;;) { let b = null, dm = 2.3; for (const q of falta) { const e = Math.hypot(q[0] - a[0], q[1] - a[1]); if (e < dm) { dm = e; b = q; } } if (!b) break; falta.delete(b); c.push(b); a = b; } if (c.length > melhor.length) melhor = c; }
  return melhor.slice(0, 28);
});
let ant = null, troca = 0, dbs = 0; const L = [];
for (const [x, z, d, df] of cam) {
  await j.ev(([x, z]) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; }, [x, z]);
  await j.passar(540, 90); const c = (await j.camadas()).agua; L.push(`(${x},${z}) margem ${d} m, corrente ${df} m: vol ${c.alvo} corte ${c.corte}`);
  if (ant) { if ((ant.corte > 8000) !== (c.corte > 8000)) troca++; if (Math.abs(20 * Math.log10((c.alvo + 1e-3) / (ant.alvo + 1e-3))) > 3) dbs++; } ant = c;
}
console.log(L.join('\n')); console.log(`${cam.length} passos de 1 m: rio<->lagoa trocou ${troca} vezes; salto de volume > 3 dB ${dbs} vezes. ESPERADO ~0`);
await j.fechar(); process.exit(0);
