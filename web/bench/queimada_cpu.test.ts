// O que a queimada custa ao processador: a volta a uma grande, já rebrotada em parte, e ela à vista. Rodar: `tools/bench.sh`.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { criarFogoView } from '../src/fogo_view';
import { miudaDePe } from '../src/sim/fogo_janela';
import { Fogo, fichaDaCelula } from '../src/sim/fogo';

const L = 80;
function grande(k: number, x0 = 0): Fogo {
  const f = new Fogo(L, L, [x0, 0], 7, fogoJson);
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    f.definirCelula({ x, y }, fichaDaCelula('campo', null, false, fogoJson));
    f.restaurar(y * L + x, k, k / 2, k / 9);
  }
  return f;
}
const resumo = (nome: string, t: number[]): number => {
  t.sort((a, b) => a - b);
  const meio = t[t.length >> 1];
  console.log(`[bench] ${nome}: mediana ${meio.toFixed(3)} ms, p95 ${t[Math.floor(t.length * 0.95)].toFixed(3)} ms`);
  return meio;
};

it.each([false, true])('a janela inteira queimada, facetada %s', (facetada) => {
  const view = criarFogoView(new THREE.Group()), foco = { x: 40, z: 40 }, volta: number[] = [], quadro: number[] = [];
  view.facetada(facetada);
  const grades = Array.from({ length: 60 }, (_, n) => grande(0.3 + (n % 5) / 10, n * 16));
  const passar = (f: Fogo, para: number[]): void => { const t = performance.now(); view.atualizar(f, 0, 1 / 60, foco, () => 0); para.push(performance.now() - t); };
  for (const f of grades) {
    passar(f, volta);
    for (let k = 0; k < 15; k++) passar(f, quadro);
  }
  expect(resumo(`volta à queimada (${facetada ? 'Artístico' : 'Natural'})`, volta.slice(20))).toBeLessThan(6);
  const media = quadro.reduce((a, b) => a + b, 0) / quadro.length;
  console.log(`[bench] à vista: média ${media.toFixed(4)} ms por quadro`);
  expect(media).toBeLessThan(0.6);
});

it('a conferência das 720 plantas miúdas', () => {
  const f = grande(0.5), t: number[] = [];
  let s = 0;
  for (let n = 0; n < 200; n++) { const a = performance.now(); for (let k = 0; k < 720; k++) s += miudaDePe(f, (k * 7.31) % 80, (k * 3.77) % 80); t.push(performance.now() - a); }
  expect(s).toBeGreaterThan(0);
  expect(resumo('plantas miúdas', t)).toBeLessThan(0.5);
});
