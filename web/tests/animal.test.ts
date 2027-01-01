import { expect, it } from 'vitest';
import { ANIMAIS, medidasDe } from '../src/sim/animal';
import { FAZER } from '../src/sim/interagir';

it.each(ANIMAIS)('%s: as medidas estão inteiras, e ele tem o que fazer ao segurar', (animal) => {
  const m = medidasDe(animal);
  for (const k of ['porte', 'alto_m', 'meio_m', 'toque_m'] as const) expect(m[k], k).toBeGreaterThan(0);
  expect(m.meio_m).toBeLessThan(m.alto_m);
  expect(m.toque_m).toBeLessThan(m.alto_m);
  expect(FAZER[animal].comer.alcance_m).toBeGreaterThan(0);
});
