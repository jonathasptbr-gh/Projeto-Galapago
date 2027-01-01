import assert from 'node:assert/strict';
import test from 'node:test';
import { queCabem, tocados } from './pesados.mjs';

const T = 'web/tests/';
const textos = new Map(Object.entries({
  'dados/onca.json': '{ "peso": 90 }',
  'web/src/sim/onca.ts': "import dados from '../../../dados/onca.json';",
  'web/src/sim/mapa.ts': '',
  'web/src/cena.ts': "import { onca } from './sim/onca';\nimport { mapa } from './sim/mapa';",
  [`${T}apoio/mesa.ts`]: "import { mapa } from '../../src/sim/mapa';",
  [`${T}onca.test.ts`]: "import { onca } from '../src/sim/onca';\nimport { mapa } from '../src/sim/mapa';",
  [`${T}onca_leve.test.ts`]: "import { onca } from '../src/sim/onca';",
  [`${T}cena.test.ts`]: "import { cena } from '../src/cena';",
  [`${T}mapa.test.ts`]: "import { mesa } from './apoio/mesa';\nimport { mapa } from '../src/sim/mapa';",
}));
const tempos = { 'onca.test.ts': 50, 'cena.test.ts': 30, 'mapa.test.ts': 20 };

test('o arquivo mudado aponta os pesados que o importam, e conta os que só chegam por outro', () => {
  assert.deepEqual(tocados(['web/src/sim/onca.ts'], textos, tempos), { perto: ['onca.test.ts'], longe: 1 });
  assert.deepEqual(tocados(['docs/x.md'], textos, tempos), { perto: [], longe: 0 });
});

test('o dado leva aos testes de quem o lê; o apoio, aos que o usam; o teste mudado, a ele mesmo', () => {
  assert.deepEqual(tocados(['dados/onca.json'], textos, tempos), { perto: ['onca.test.ts'], longe: 1 });
  assert.deepEqual(tocados([`${T}apoio/mesa.ts`], textos, tempos).perto, ['mapa.test.ts']);
  assert.deepEqual(tocados([`${T}cena.test.ts`, `${T}onca_leve.test.ts`], textos, tempos), { perto: ['cena.test.ts'], longe: 0 });
});

test('o do assunto vem antes do que muitos usam, e no empate o mais curto', () => {
  const ordem = (...m) => tocados(m, textos, tempos).perto;
  assert.deepEqual(ordem('web/src/sim/mapa.ts'), ['mapa.test.ts', 'onca.test.ts']);
  assert.deepEqual(ordem('web/src/sim/mapa.ts', 'web/src/sim/onca.ts'), ['onca.test.ts', 'mapa.test.ts']);
});

test('o comando leva os que cabem, do começo, e nunca sai vazio', () => {
  assert.deepEqual(queCabem(['a', 'b', 'c'], { a: 10, b: 20, c: 5 }, 30), ['a', 'b']);
  assert.deepEqual(queCabem(['a', 'b'], { a: 90, b: 1 }, 30), ['a']);
});
