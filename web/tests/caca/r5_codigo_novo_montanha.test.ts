// MONTANHA: bolsões de onde não se sai andando, degraus e água no ar, em várias sementes (raio 200 u em volta do cume).
import { expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural } from '../../src/sim/mapa/relevo';
import { REGRA_RELEVO } from '../../src/sim/mundo';
const SEM = (process.env.SEM ?? '42,5,6,8').split(',').map(Number), R = Number(process.env.R ?? 200);
it.each(SEM)('semente %i', (s) => {
  MONTANHA.ligada = true; const t0 = Date.now(), c = primeiraMontanha(s), n = 2 * R + 1; const h = new Float64Array(n * n), a = new Float32Array(n * n).fill(NaN);
  const X = Math.round(c.x) - R, Z = Math.round(c.z) - R;
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { h[k * n + i] = alturaProcedural(X + i, Z + k, s); const w = aguaComBordaEm(X + i, Z + k, s).agua; if (w) a[k * n + i] = w.nivel; }
  const lim = Math.tan(REGRA_RELEVO.andarMaxGraus * Math.PI / 180); const comp = new Int32Array(n * n).fill(-1), tam: number[] = []; let maxD = 0, md = '';
  let ar = 0, arN = 0, arOnde = '';
  for (let q = 0; q < n * n; q++) for (const v of [q % n < n - 1 ? q + 1 : -1, q + n < n * n ? q + n : -1]) if (v >= 0) { const d = Math.abs(h[q] - h[v]); if (d > maxD) { maxD = d; md = `${X + q % n},${Z + Math.floor(q / n)}`; }
    const wa = a[q], wb = a[v]; let g = 0; if (!Number.isNaN(wa) && Number.isNaN(wb)) g = wa - h[v]; else if (Number.isNaN(wa) && !Number.isNaN(wb)) g = wb - h[q]; if (g > .3) { arN++; if (g > ar) { ar = g; arOnde = `${X + q % n},${Z + Math.floor(q / n)}`; } } }
  for (let q0 = 0; q0 < n * n; q0++) if (comp[q0] < 0) { const id = tam.length, f = [q0]; comp[q0] = id; let t = 0; while (f.length) { const q = f.pop()!; t++; const x = q % n; for (const v of [x > 0 ? q - 1 : -1, x < n - 1 ? q + 1 : -1, q - n, q + n < n * n ? q + n : -1]) if (v >= 0 && comp[v] < 0 && Math.abs(h[q] - h[v]) <= lim) { comp[v] = id; f.push(v); } } tam.push(t); }
  const ord = tam.map((t, i) => [t, i]).sort((p, q) => q[0] - p[0]);
  const bolsoes = ord.slice(1).filter(([t]) => t >= 6).slice(0, 8).map(([t, i]) => { const q = comp.indexOf(i); return `${t} u² em ${X + q % n},${Z + Math.floor(q / n)}`; });
  console.log(`semente ${s} cume ${c.x.toFixed(0)},${c.z.toFixed(0)}: maior parte andável ${(100 * ord[0][0] / n / n).toFixed(1)} %; bolsões ${bolsoes.join('; ') || 'nenhum'}; maior degrau ${maxD.toFixed(2)} u em ${md}; água no ar >0,3 u: ${arN} (pior ${ar.toFixed(2)} em ${arOnde}); ${Date.now() - t0} ms`);
  // fino: do ponto pior, a 0,1 u, a água na beira contra o seco vizinho
  { const [ax, az] = arOnde.split(',').map(Number); let p = 0, onde = '', maisD = 0; for (let z = az - 3; z < az + 3; z += .1) for (let x = ax - 3; x < ax + 3; x += .1) { const w = aguaComBordaEm(x, z, s).agua; if (!w) continue; for (const [dx, dz] of [[.1, 0], [-.1, 0], [0, .1], [0, -.1]]) if (!aguaComBordaEm(x + dx, z + dz, s).agua) { const g = w.nivel - alturaProcedural(x + dx, z + dz, s); if (g > p) { p = g; onde = `${x.toFixed(1)},${z.toFixed(1)}`; } } else { const w2 = aguaComBordaEm(x + dx, z + dz, s).agua!; maisD = Math.max(maisD, Math.abs(w2.nivel - w.nivel)); } } console.log(`   fino: água na beira acima do seco a 0,1 u: ${p.toFixed(2)} em ${onde}; maior degrau da própria água em 0,1 u: ${maisD.toFixed(2)}`); }
  expect(h.length).toBeGreaterThan(0);
}, 100_000);
