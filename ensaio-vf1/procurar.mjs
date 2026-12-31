// Procura beiras de riacho com capim, árvore, terra e pedra na mesma vista, em Node (sem navegador).
// Uso: cd web && node ../ensaio-vf1/procurar.mjs [raio em janelas] [semente]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const WEB = process.cwd(), req = createRequire(`${WEB}/package.json`);
const { createServer } = await import(pathToFileURL(req.resolve('vite')).href);
const R = Number(process.argv[2] ?? 4), semente = Number(process.argv[3] ?? 20261130);
const s = await createServer({ root: WEB, configFile: false, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null, fs: { strict: false } } });
const c = await s.ssrLoadModule('/bench/custo_do_lugar.ts'), J = await s.ssrLoadModule('/src/sim/mapa/janela.ts');
const achados = [], t0 = Date.now();
for (let jz = -R; jz < R; jz++) for (let jx = -R; jx < R; jx++) {
  const ox = jx * 80, oz = jz * 80;
  const mapa = J.gerarJanela(ox, oz, semente);
  let agua = 0; for (let i = 3; i < 80; i += 6) for (let k = 3; k < 80; k += 6) if (mapa.pesos[J.indicePesoJanela(i, k, 0)] > 0.4) agua++;
  if (!agua) continue;
  const g = c.gradeDaJanela(ox, oz, semente), N = c.MEDIDAS.length, I = Object.fromEntries(c.MEDIDAS.map((m, i) => [m, i]));
  for (const yaw of [0, Math.PI / 2]) for (let z = 14; z < 66; z += 2) for (let x = 14; x < 66; x += 2) {
    const kk = Math.floor(z / 2) * 40 + Math.floor(x / 2);
    if (!g.livre[kk] || g.v[kk * N + I.agua]) continue;
    const [mx, mz] = yaw ? [9, 4] : [4, 9];
    let n = 0, a = 0, te = 0, ro = 0, ca = 0, ar = 0, rt = 0, q = 0, perto = 99;
    for (let dz = -mz; dz <= mz; dz += 1) for (let dx = -mx; dx <= mx; dx += 1) {
      const px = x + dx, pz = z + dz, k = (Math.floor(pz / 2) * 40 + Math.floor(px / 2)) * N, w = (p) => mapa.pesos[J.indicePesoJanela(Math.floor(px), Math.floor(pz), p)];
      n++;
      ar += g.v[k + I.arvores] / 4; rt += g.v[k + I.rocha_tri] / 4; q = Math.max(q, g.v[k + I.queda]);
      if (g.v[k + I.agua]) { a++; perto = Math.min(perto, Math.hypot(dx, dz)); continue; }
      if (w(0) > 0.5) te++; if (w(1) > 0.4) ro++; if (w(3) > 0.5) ca++;
    }
    const f = { agua: a / n, terra: te / n, rocha: ro / n, campo: ca / n, arvores: Math.round(ar), pedraTri: Math.round(rt), queda: +q.toFixed(2), perto: +perto.toFixed(1) };
    if (f.agua < 0.1 || f.agua > 0.35 || perto > 4 || f.arvores < 2 || f.campo < 0.2) continue;
    const nota = Math.min(f.terra, 0.12) / 0.12 + Math.min(f.rocha, 0.08) / 0.08 + Math.min(f.pedraTri, 2500) / 2500 + Math.min(f.campo, 0.45) / 0.45 - Math.max(0, f.arvores - 6) * 0.15;
    achados.push({ nota: +nota.toFixed(2), x: ox + x, z: oz + z, yaw: +yaw.toFixed(2), bioma: mapa.biomas[z][x], ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, +v.toFixed(2)])) });
  }
}
achados.sort((a, b) => b.nota - a.nota);
const fica = [];
for (const a of achados) if (!fica.some((b) => Math.hypot(a.x - b.x, a.z - b.z) < 20) && fica.push(a) > 24) break;
for (const a of fica) console.log(JSON.stringify(a));
console.error(((Date.now() - t0) / 1000).toFixed(0), 's', achados.length);
await s.close(); process.exit(0);
