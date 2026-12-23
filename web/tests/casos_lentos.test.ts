import { expect, it } from 'vitest';
import { casosLentos } from './apoio/casos_lentos';

it('avisa o caso que passou de 60% do limite, o mais lento primeiro, e cala os outros', () => {
  const casos = [{ nome: 'bom', ms: 11_999 }, { nome: 'perto', ms: 12_000 }, { nome: 'quase', ms: 19_400 }];
  expect(casosLentos(casos, 20_000)).toEqual(['19.4 s  quase', '12.0 s  perto']);
  expect(casosLentos(casos.slice(0, 1), 20_000)).toEqual([]);
});
