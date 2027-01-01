import { expect, it } from 'vitest';
import { arquivosPesados, casosLentos } from './apoio/casos_lentos';

it('avisa o caso que passou de 60% do próprio limite, o mais perto primeiro, e cala os outros', () => {
  const caso = (nome: string, ms: number, limiteMs = 20_000) => ({ nome, ms, limiteMs });
  expect(casosLentos([caso('bom', 11_999), caso('perto', 12_000), caso('quase', 19_400), caso('com limite maior', 31_000, 60_000)]))
    .toEqual(['19.4 s de 20 s  quase', '12.0 s de 20 s  perto']);
  expect(casosLentos([caso('bom', 11_999)])).toEqual([]);
});

it('aponta o arquivo do grupo rápido que chega a 10 s, o mais longo primeiro, e cala os outros', () => {
  expect(arquivosPesados([{ nome: 'leve', ms: 9_999 }, { nome: 'no teto', ms: 10_000 }, { nome: 'longo', ms: 62_340 }]))
    .toEqual(['62.3 s  longo', '10.0 s  no teto']);
  expect(arquivosPesados([{ nome: 'leve', ms: 9_999 }])).toEqual([]);
});
