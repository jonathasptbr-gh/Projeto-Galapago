// O que a chama custa ao processador por quadro (VF1d), do foco ao incêndio que toma a tela. Rodar: `tools/bench.sh`.
import { expect, it } from 'vitest';
import type { PlantaChao } from '../src/sim/mapa/mancha_contato';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { floraDaChama, fogoFalso, palcoDaChama } from '../tests/apoio/chama_palco';

/** Uma árvore a cada 3 m e um arbusto a cada 2, e a camada deles acesa: a altura que mais conta. */
const arvores: ArvoreMapa[] = [], plantas: PlantaChao[] = [];
for (let z = 1; z < 80; z += 3) for (let x = 1; x < 80; x += 3) arvores.push({ x: x + 0.5, z: z + 0.5, especie: 'mata', altura: 1.15, raio: 1.2, largura: 1.2, giro: x } as ArvoreMapa);
for (let z = 0; z < 80; z += 2) for (let x = 0; x < 80; x += 2) plantas.push({ x: x + 0.5, z: z + 0.5, raio: 0.6, especie: 'azevinho' } as PlantaChao);

/** Uma mancha redonda de `n` células em volta do meio da janela. */
function mancha(n: number): ReturnType<typeof fogoFalso> {
  const f = fogoFalso(), r = Math.sqrt(n / Math.PI);
  for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) if (Math.hypot(x - 40, z - 40) < r) f.acender(x, z);
  for (const a of arvores) f.carga.arvore[Math.floor(a.z) * 80 + Math.floor(a.x)] = f.resta.arvore[Math.floor(a.z) * 80 + Math.floor(a.x)] = 1;
  const quentes = f.quentes();
  Object.defineProperties(f, { temQuentes: { value: true }, quentes: { value: () => quentes } });
  return f;
}

it.each([[12, 0.5], [120, 0.5], [430, 0.5], [1360, 1.2]])('%i células ardendo: menos de %f ms por quadro', (n, limite) => {
  const p = palcoDaChama(mancha(n), { arvores: arvores as never, plantas: plantas as never }), tempos: number[] = [];
  p.regra.em = () => 1; // Fumaça da regra por toda a volta: a rasteira no máximo.
  p.anda(6);
  for (let i = 0; i < 300; i++) { const t0 = performance.now(); p.anda(0, 1); tempos.push(performance.now() - t0); }
  // A média, e não a mediana: a lista só se refaz num quadro em cada três, e a mediana a esconderia.
  const media = tempos.reduce((a, b) => a + b, 0) / tempos.length;
  tempos.sort((a, b) => a - b);
  const c = p.conta();
  console.log(`[bench] chama ${n} células: média ${media.toFixed(3)} ms, p95 ${tempos[285].toFixed(3)} ms · ${c.caixas} caixas, ${c.nuvensNaTela} nuvens`);
  expect(media).toBeLessThan(limite);
});

it('a árvore que pega entra no mapa aos poucos: nenhum quadro passa de 4 ms', async () => {
  const sete = arvores.filter((a) => Math.hypot(a.x - 40, a.z - 40) < 6), f = mancha(120), p = palcoDaChama(f, { arvores: sete as never, flora: floraDaChama() }), tempos: number[] = [];
  for (const a of sete) f.resta.arvore[Math.floor(a.z) * 80 + Math.floor(a.x)] = 0.7;
  p.anda(0.2);
  await new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 1200; i++) { const t0 = performance.now(); p.anda(0, 1); tempos.push(performance.now() - t0); }
  expect(Math.max(...p.caixas().map((c) => c[4]))).toBeGreaterThan(4);
  // Os primeiros pagam a compilação e a água do mundo, que no jogo já estão feitas.
  const o = tempos.slice(200).sort((a, b) => a - b);
  console.log(`[bench] chama, ${sete.length} árvores entrando: mediana ${o[500].toFixed(3)} ms, p99 ${o[990].toFixed(3)} ms, pior ${o[999].toFixed(3)} ms`);
  expect(o[990]).toBeLessThan(4);
});
