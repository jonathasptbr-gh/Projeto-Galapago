// O som do rio depois da chuva: a camada `agua` (volume e corte) em pontos secos a 2-9 m de um rio com corrente,
// antes e depois de 60 s de chuva. ESPERADO: o rio soa igual (ou mais alto) com o chão molhado.
import { abrirComSom } from './apoio.mjs';
const j = await abrirComSom({ semente: Number(process.argv[2] ?? 42) });
const pts = await j.ev(() => {
  const g = window.__GALAPAGO__, o = g.origem, out = [], N = 64;
  const W = g.agua.largura, H = g.agua.altura, rio = [];
  for (let z = 4; z < H - 4; z++) for (let x = 4; x < W - 4; x++) { const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0.05) rio.push([X, Z, Math.hypot(...g.correnteAgua(X, Z))]); }
  const forte = rio.filter((r) => r[2] > 0.15);
  for (let z = 30; z < H - 30; z += 2) for (let x = 30; x < W - 30; x += 2) {
    const X = o.x + x, Z = o.y + z; if (g.profundidadeAgua(X, Z) > 0) continue;
    let d = 1e9, v = 0; for (const r of rio) { const q = Math.hypot(r[0] - X, r[1] - Z); if (q < d) { d = q; v = r[2]; } }
    let df = 1e9; for (const r of forte) df = Math.min(df, Math.hypot(r[0] - X, r[1] - Z));
    if (df > 2 && df < 9 && d > df - 1.5) out.push([X, Z, +d.toFixed(1), +df.toFixed(1)]);
  }
  window.INFO = { W, H, rio: rio.length, forte: forte.length, pontos: out.length };
  const n = 10; return out.filter((_, i) => i % Math.max(1, Math.ceil(out.length / n)) === 0);
});
console.log(await j.ev(() => window.INFO));
const medir = async () => { const r = []; for (const [x, z, d, df] of pts) {
  await j.ev(([x, z]) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; }, [x, z]);
  await j.passar(700, 90); const c = (await j.camadas()).agua; const p = await j.ev(([x, z]) => window.__GALAPAGO__.profundidadeAgua(x, z), [x, z]); r.push({ x, z, d, df, vol: c.alvo, corte: c.corte, prof: +p.toFixed(3) }); } return r; };
const a = await medir();
await j.ev(() => window.__GALAPAGO__.simularChuva(0.95, 60));
const b = await medir();
a.forEach((p, i) => console.log(`(${p.x},${p.z}) rio a ${p.df} m | seco: vol ${p.vol} corte ${p.corte} Hz | depois da chuva: vol ${b[i].vol} corte ${b[i].corte} Hz, água no pé ${b[i].prof}`));
await j.fechar(); process.exit(0);
