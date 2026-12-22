import { expect, it } from 'vitest';
import { BAIXADA, descreverBacia, esquecerBacias } from '../../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../../src/sim/mapa/relevo';
/** Ligada × desligada, em volta das baixadas: o que a opção PIORA (degrau de chão novo, água no ar nova, rio que some). */
it('LAGOA SEM ÁGUA NO AR ligada não cria parede nem água no ar nem seca o rio onde não havia', () => {
  const P = 0.5, linhas: string[] = []; let ruins = 0;
  const ini = performance.now();
  for (const s of [42, 7, 12, 2, 9, 14, 6, 200, 204, 1234, 5, 77]) {
    if (performance.now() - ini > 90_000) break;
    BAIXADA.encaixada = false; esquecerBacias();
    const caixas = ([[0, 0], [0, 1], [1, 1]] as const).flatMap(([a, b]) => descreverBacia(a, b, s, baseJogo).rios.flatMap((r) => r.passagens.map((p) => p.caixa.map(Math.round) as number[])));
    const varrer = () => caixas.map(([x0, z0, x1, z1]) => { const W = Math.floor((x1 - x0) / P) + 1, H = Math.floor((z1 - z0) / P) + 1; const h = new Float32Array(W * H), n = new Float32Array(W * H).fill(NaN), rio = new Uint8Array(W * H); for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) { const x = x0 + i * P, z = z0 + k * P, q = k * W + i; h[q] = alturaProcedural(x, z, s); const a = aguaComBordaEm(x, z, s).agua; if (a) { n[q] = a.nivel; rio[q] = a.tipo === 'rio' && !((a.poca ?? 0) > 0.5) ? 2 : 1; } } return { W, H, h, n, rio, x0, z0 }; });
    const off = varrer(); BAIXADA.encaixada = true; esquecerBacias(); const on = varrer();
    const r = { paredes: 0, piorParede: 0, onde: '', ar: 0, piorAr: 0, ondeAr: '', seco: 0, rioOff: 0, enterrada: 0, piorEnt: 0, ondeEnt: '' };
    on.forEach((B, c) => { const A = off[c]; for (let k = 0; k < B.H; k++) for (let i = 0; i < B.W; i++) { const q = k * B.W + i; const em = `${B.x0 + i * P},${B.z0 + k * P}`;
      if (A.rio[q] === 2) { r.rioOff++; if (!B.rio[q]) r.seco++; }
      if (B.rio[q] && !A.rio[q] === false && B.h[q] - B.n[q] > 0.05 && !(A.h[q] - A.n[q] > 0.05)) { r.enterrada++; if (B.h[q] - B.n[q] > r.piorEnt) { r.piorEnt = B.h[q] - B.n[q]; r.ondeEnt = em; } }
      for (const v of [i + 1 < B.W ? q + 1 : -1, k + 1 < B.H ? q + B.W : -1]) { if (v < 0) continue;
        const db = Math.abs(B.h[q] - B.h[v]), da = Math.abs(A.h[q] - A.h[v]);
        if (db > 0.6 && db - da > 0.3) { r.paredes++; if (db - da > r.piorParede) { r.piorParede = db - da; r.onde = `${em} ${da.toFixed(2)}->${db.toFixed(2)}`; } }
        const ar = (M: typeof A) => { const nq = M.n[q], nv = M.n[v]; if (nq !== nq && nv !== nv) return 0; return nq !== nq ? nv - M.h[q] : nv !== nv ? nq - M.h[v] : Math.abs(nq - nv); };
        const ab = ar(B), aa = ar(A); if (ab > 0.35 && ab - aa > 0.2) { r.ar++; if (ab > r.piorAr) { r.piorAr = ab; r.ondeAr = `${em} ${aa.toFixed(2)}->${ab.toFixed(2)}`; } } } } });
    linhas.push(`semente ${s} (${caixas.length} baixadas): ${JSON.stringify(r)}`); ruins += r.ar + r.paredes;
  }
  BAIXADA.encaixada = false; console.log(linhas.join('\n')); expect(ruins).toBe(0);
}, 160_000);
