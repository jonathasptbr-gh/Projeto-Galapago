import { test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { alturaChao } from '../../src/sim/mapa/altura_jogo';
import { Rng } from '../../src/sim/rng';
test('AGD6 travessias retas sorteadas', () => {
  for (const [s, ox, oz] of [[3, 112, 32], [7, 112, 32], [1, 112, 32], [42, 32, -48], [1, -112, 80], [5, 0, 0]]) {
    const mapa = gerarJanela(ox, oz, s), g = campoAguaDaJanela(mapa, aguaJson), N = 320, V = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = ox + (i + .5) / 4, z = oz + (j + .5) / 4, b = aguaComBordaEm(x, z, s); if (b.agua && b.borda > .05) V[j * N + i] = b.agua.nivel - alturaChao(mapa.relevo, x, z, s); }
    const r = new Rng(99); let trav = 0, nunca = 0; const falta: number[] = [], cega: number[] = []; let ex = '';
    for (let k = 0; k < 40000; k++) { const x = r.range(8, 72), z = r.range(8, 72), a = r.range(0, Math.PI * 2), L = 8; let molh = 0, cego = 0, pico = 0, run = 0, mr = 0, tot = 0; const v = (t: number) => { const X = x + Math.cos(a) * t, Z = z + Math.sin(a) * t; return X < 0 || Z < 0 || X >= 80 || Z >= 80 ? [0, 0] : [V[Math.floor(Z * 4) * N + Math.floor(X * 4)], g.agua[Math.floor(Z) * 80 + Math.floor(X)]]; };
      if (v(0)[0] > 0 || v(L)[0] > 0 || v(0)[1] > .01 || v(L)[1] > .01) continue;
      for (let t = 0; t <= L; t += .1) { const [w, c] = v(t); if (w > .1) { molh++; pico = Math.max(pico, w); if (c <= .01) { cego++; run++; mr = Math.max(mr, run); } else run = 0; } else run = 0; tot = Math.max(tot, c); }
      if (molh < 5) continue; trav++; falta.push(cego / molh); cega.push(mr / 10); if (tot <= .01) { nunca++; if (!ex || mr > +ex.split(' ')[0] * 10) ex = `${mr / 10} u, pico ${pico.toFixed(2)}, de ${(ox + x).toFixed(1)},${(oz + z).toFixed(1)} ang ${a.toFixed(2)}`; } }
    falta.sort((a, b) => a - b); cega.sort((a, b) => a - b); const q = (l: number[], p: number) => l[Math.floor(l.length * p)]?.toFixed(2);
    console.log('semente', s, ox, oz, 'travessias', trav, '| corpo NUNCA molha', nunca, `(${(100 * nunca / Math.max(1, trav)).toFixed(1)}%)`, '| trecho cego seguido (u) mediana', q(cega, .5), 'p90', q(cega, .9), 'máx', q(cega, .9999), '| ex', ex);
  } }, 100000);
