// O corpo mede a água por célula de 1 u (centro molhado); a lâmina desenha o contorno exato. Travessias retas de rio: nos mesmos pontos, água VISTA x água do CORPO.
import { comecar } from '../cetico_janela/apoio.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await comecar({ semente: sem, pref: {} });
await j.andar(20);
const r = await j.ev(async () => {
  const g = window.__GALAPAGO__, k = window.__k, o = g.origem, a = g.agua, out = [];
  // lâmina desenhada: margemAgua interpolada nos triângulos das lâminas fixas
  const N = 320, M = new Float32Array(N * N).fill(-9), Y = new Float32Array(N * N);
  g.scene.traverse((m) => { if (!m.isMesh || m.material?.name !== 'agua_contorno' || m.name === 'pocas_relevo') return; const geo = m.geometry, p = geo.getAttribute('position'), mg = geo.getAttribute('margemAgua'), pr = geo.getAttribute('profAgua'), ix = geo.index; if (!ix || !mg) return; m.updateWorldMatrix(true, false); const e = m.matrixWorld.elements;
    for (let t = 0; t < ix.count; t += 3) { const v = [0, 1, 2].map((q) => ix.getX(t + q)), X = v.map((q) => (p.getX(q) + e[12] - o.x) * 4 - .5), Z = v.map((q) => (p.getZ(q) + e[14] - o.y) * 4 - .5); const det = (Z[1] - Z[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Z[0] - Z[2]);
      for (let q = Math.max(0, Math.ceil(Math.min(...Z))); q <= Math.min(N - 1, Math.max(...Z)); q++) for (let w = Math.max(0, Math.ceil(Math.min(...X))); w <= Math.min(N - 1, Math.max(...X)); w++) { const u = ((Z[1] - Z[2]) * (w - X[2]) + (X[2] - X[1]) * (q - Z[2])) / det, s = ((Z[2] - Z[0]) * (w - X[2]) + (X[0] - X[2]) * (q - Z[2])) / det, h = 1 - u - s; if (u < -1e-4 || s < -1e-4 || h < -1e-4) continue; M[q * N + w] = u * mg.getX(v[0]) + s * mg.getX(v[1]) + h * mg.getX(v[2]); Y[q * N + w] = u * pr.getX(v[0]) + s * pr.getX(v[1]) + h * pr.getX(v[2]); } } });
  let ag = 0, sec = 0; const col = [];
  const cru = (w, q) => a.agua[(q >> 2) * 80 + (w >> 2)];
  for (let q = 40; q < N - 40; q++) for (let w = 40; w < N - 40; w++) { const i = q * N + w; if (M[i] > .1 && Y[i] > .1) { ag++; if (cru(w, q) <= .01) sec++; } }
  out.push(`água desenhada com >10 cm: ${ag / 16} u²; nela o corpo lê 0: ${sec / 16} u² (${(100 * sec / Math.max(1, ag)).toFixed(0)}%)`);
  // trechos retos de 2 u ou mais dentro da água desenhada em que o corpo lê seco o tempo todo
  for (const eixo of [0, 1]) for (let f = 40; f < N - 40; f++) { let n = 0; for (let s = 40; s <= N - 40; s++) { const w = eixo ? f : s, q = eixo ? s : f, i = q * N + w; if (s < N - 40 && M[i] > .1 && Y[i] > .1 && cru(w, q) <= .01) n++; else { if (n >= 6) col.push({ eixo, f, s0: s - n, n }); n = 0; } } }
  col.sort((x, y) => y.n - x.n); out.push(`trechos retos >=1,5 u molhados na tela e secos para o corpo: ${col.length}`);
  const eps = () => g.rastroAgua().epicentros.length;
  const anda = async (p0, p1) => { k.por(...p0); await k.andar(3, 1); const pts = [0, .25, .5, .75, 1].map((t) => ({ x: (p0[0] + (p1[0] - p0[0]) * t - o.x) * 32, y: (p0[1] + (p1[1] - p0[1]) * t - o.y) * 32 })); await k.andar(140, 0); g.corpo.comandar({ acao: 'mover', alvo: pts[4], pontos: pts }, g.mundo, g.alvos); const e0 = k.eu(); let q = 0, mx = 0, pm = 0; const e00 = g.rastroAgua().epicentros.at(-1)?.t0 ?? -1; const vis = new Set(); while (g.corpo.emRota() && q < 300) { await k.andar(1, 0); q++; const e = k.eu(); pm = Math.max(pm, g.profundidadeAgua(e.x, e.z)); for (const p of g.rastroAgua().epicentros) if (p.t0 > e00) vis.add(p.t0); } const e = k.eu(), d = Math.hypot(e.x - e0.x, e.z - e0.z); return `${d.toFixed(2)} u em ${q} quadros (${(d / q * 60).toFixed(2)} u/s), profundidade lida até ${pm.toFixed(2)}, ondas soltas ${vis.size}`; };
  for (const c of col.filter((c, i) => i < 3)) { const P = (s, df = 0) => { const w = c.eixo ? c.f + df : s, q = c.eixo ? s : c.f + df; return [o.x + (w + .5) / 4, o.y + (q + .5) / 4]; };
    const meio = c.s0 + (c.n >> 1), w = c.eixo ? c.f : meio, q = c.eixo ? meio : c.f; out.push(`trecho ${P(c.s0)} -> ${P(c.s0 + c.n - 1)} vista ${Y[q * N + w].toFixed(2)} u: ${await anda(P(c.s0), P(c.s0 + c.n - 1))}`);
    for (const df of [4, -4, 3, -3]) { let ok = true; for (let s = c.s0; s < c.s0 + c.n; s++) { const w = c.eixo ? c.f + df : s, q = c.eixo ? s : c.f + df; if (cru(w, q) < .1) ok = false; } if (ok) { out.push(`   ao lado (${df / 4} u), corpo na água: ${await anda(P(c.s0, df), P(c.s0 + c.n - 1, df))}`); break; } } }
  return out;
});
r.forEach((l) => console.log(l)); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
