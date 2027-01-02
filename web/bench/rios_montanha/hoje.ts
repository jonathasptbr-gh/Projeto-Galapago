/** O mundo de hoje medido num quadrado de LADO u em volta da origem: nascentes, comprimentos e aonde se chega subindo. */
import { baciaEm, PASSO_BACIA } from '../../src/sim/mapa/bacia';
import { descreverBacia } from '../../src/sim/mapa/hidrografia';
import { RAIO_MACICO, primeiraMontanha, somaDaMontanha } from '../../src/sim/mapa/montanha';
import { baseJogo } from '../../src/sim/mapa/relevo';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';

const LADO = 4000;
for (const a of process.argv.slice(2)) {
  const semente = Number(a), m = primeiraMontanha(semente), g = Math.ceil(LADO / 2 / PASSO_BACIA);
  let n = 0, nucleo = 0, saia = 0, nM = 0, comp = 0, compNucleo = 0, compSaia = 0, lagos = 0, pantanos = 0;
  const cs: number[] = [], t0 = performance.now();
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const b = descreverBacia(gx, gz, semente, baseJogo);
    if (b.pantano) pantanos++; else lagos++;
    for (const r of b.rios) {
      const x = r.pontos[0], z = r.pontos[1], s = somaDaMontanha(x, z, semente), d = Math.hypot(x - m.x, z - m.z);
      n++; comp += r.comprimento; cs.push(r.comprimento);
      if (d < RAIO_MACICO) { saia++; compSaia += r.comprimento; }
      if (s >= 9) { nucleo++; compNucleo += r.comprimento; }
      if (b.rios.length > 1) nM++;
    }
  }
  const pts: number[] = [], ate: number[] = [];
  for (let gz = -g - 1; gz <= g; gz++) for (let gx = -g - 1; gx <= g; gx++) for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) for (let k = 0; k < r.pontos.length; k += 6) pts.push(r.pontos[k], r.pontos[k + 1]);
  for (let z = -LADO / 2 + 50; z < LADO / 2; z += 100) for (let x = -LADO / 2 + 50; x < LADO / 2; x += 100) { let d = Infinity; for (let k = 0; k < pts.length; k += 2) d = Math.min(d, (pts[k] - x) ** 2 + (pts[k + 1] - z) ** 2); ate.push(Math.sqrt(d)); }
  ate.sort((p, q) => p - q);
  cs.sort((p, q) => p - q);
  const [ix, iz] = inicioDoMundo(semente);
  console.log(JSON.stringify({ semente, n, nucleo, saia, pctNucleo: +(100 * nucleo / n).toFixed(1), pctSaia: +(100 * saia / n).toFixed(1),
    ateAgua: [0.5, 0.9, 0.9999].map((p) => Math.round(ate[Math.floor(p * ate.length)])), mediana: Math.round(cs[n >> 1]), max: Math.round(cs[n - 1]), compKm: +(comp / 1000).toFixed(1),
    sobePctNucleo: +(100 * compNucleo / comp).toFixed(1), sobePctSaia: +(100 * compSaia / comp).toFixed(1), lagos, pantanos,
    m: [Math.round(m.x), Math.round(m.z)], dM: Math.round(Math.hypot(m.x, m.z)), inicio: [ix, iz], baciaIni: [baciaEm(0, 0, semente).gx, baciaEm(0, 0, semente).gz], ms: Math.round(performance.now() - t0) }));
}
