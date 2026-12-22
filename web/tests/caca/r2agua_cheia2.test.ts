import { test } from 'vitest';
import * as THREE from 'three';
import aguaJson from '../../../dados/agua.json';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { criarPocas } from '../../src/agua_relevo_view';
import { pesoCheia } from '../../src/sim/chuva_agua';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { chuva } from '../apoio/agua';
import { raster } from './r2agua_raster';
test('curso da cheia', () => {
  for (const [s, ox, oz] of [[42, 32, -48]]) {
    const mapa = gerarJanela(ox, oz, s);
    const g = campoAguaDaJanela(mapa, aguaJson);
    const passo = { n: 0 };
    const n = 160;
    const fixa = new Uint8Array(n * n);
    for (let j = 2; j < 158; j++) for (let i = 2; i < 158; i++) { const b = aguaComBordaEm(ox + (i + .5) * .5, oz + (j + .5) * .5, s); if (b.agua && b.borda > 0.12) fixa[j * n + i] = 1; }
    const grupo = new THREE.Group(); const p = criarPocas(grupo, { orcamentoMs: 1e9 });
    let ant: Uint8Array | null = null; const fases: [string, number, number][] = [['chuva', .95, 150], ['seco', 0, 260]];
    let t = 0;
    for (const [nome, int, dur] of fases) for (let k = 0; k < dur; k += 1) {
      let maior = 0, qdo = '';
      for (let q = 0; q < 5; q++) {
        chuva(g, int, 0.2, passo); t += .2; p.atualizar(g, mapa, .2);
        if (t < 75 && nome === 'chuva') continue;
        const w = pesoCheia(g.sobeCheia);
        const { m } = raster((grupo.children[0] as THREE.Mesh).geometry, ox, oz, n, .5);
        const v = new Uint8Array(n * n); let falta = 0, dif = 0;
        for (let i = 0; i < n * n; i++) { v[i] = m[i] > 0.02 || (w < .999 && fixa[i]) ? 1 : 0; if (fixa[i] && !v[i]) falta++; if (ant && ant[i] !== v[i]) dif++; }
        ant = v; if (dif > maior) { maior = dif; qdo = `falta ${falta / 4}`; }
        if (falta > 8) qdo += ' FALTA' + falta / 4;
      }
      if (maior > 20 || k % 40 === 0) console.log(s, nome, t.toFixed(1), 'sobe', g.sobeCheia.toFixed(3), 'peso', pesoCheia(g.sobeCheia).toFixed(2), 'área que mudou em 0,2 s', maior / 4, qdo);
    }
  }
}, 170000);
