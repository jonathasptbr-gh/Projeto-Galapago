// O que a chama custa ao processador por quadro (VF1d), do foco ao incêndio que toma a tela. Rodar: `tools/bench.sh`.
import { expect, it } from 'vitest';
import type { PlantaChao } from '../src/sim/mapa/mancha_contato';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { fogoFalso, palcoDaChama } from '../tests/apoio/chama_palco';

/** Uma árvore a cada 3 m e um arbusto a cada 2, e a camada deles acesa: a altura que mais conta. */
const arvores: ArvoreMapa[] = [], plantas: PlantaChao[] = [];
for (let z = 1; z < 80; z += 3) for (let x = 1; x < 80; x += 3) arvores.push({ x: x + 0.5, z: z + 0.5, especie: 'mata', altura: 1.15, raio: 1.2, largura: 1.2 } as ArvoreMapa);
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

it.each(['atual', 'antiga', 'volume'].flatMap((m) => [[30, 99, m], [120, 99, m], [430, 99, m]] as const))('%i células, %f, %s', (n, limite, modo) => {
  (globalThis as { __chama?: string }).__chama = modo;
  const p = palcoDaChama(mancha(n), { arvores: arvores as never, plantas: plantas as never }), tempos: number[] = [];
  p.regra.em = () => 1; // Fumaça da regra por toda a volta: a rasteira no máximo.
  p.anda(6);
  for (let i = 0; i < 300; i++) { const t0 = performance.now(); p.anda(0, 1); tempos.push(performance.now() - t0); }
  // A média, e não a mediana: a lista só se refaz num quadro em cada três, e a mediana a esconderia.
  const media = tempos.reduce((a, b) => a + b, 0) / tempos.length;
  tempos.sort((a, b) => a - b);
  const c = p.conta();
  console.log(`[bench] ${modo} ${n} células: média ${media.toFixed(3)} ms, p95 ${tempos[285].toFixed(3)} ms · ${c.instancias} instâncias, nível ${c.nivel}, ${c.grumos} grumos`);
  expect(media).toBeLessThan(limite);
});
