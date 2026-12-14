// RV-B B25: a célula sólida (fitas) segue o atlas ativo; `ramos: 1` não vira NaN.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ATLAS, CELULA, ESPECIES_FRIAS_T3, ESPECIES_T3, noAtlasFrio } from './t3.mjs';
import { gerarArvoreFria } from './frias.mjs';

const solidoDe = (ne, a) => ne * (a.variantesRamo + a.variantesTufo);

test('CELULA.solido acompanha o atlas frio e volta ao do jogo (B25)', () => {
  const jogo = solidoDe(ESPECIES_T3.length, ATLAS);
  assert.equal(CELULA.solido, jogo);
  noAtlasFrio(() => {
    assert.equal(CELULA.solido, solidoDe(ESPECIES_FRIAS_T3.length, ATLAS));
    // a célula cabe no atlas frio
    const celulas = (ATLAS.largura / ATLAS.celula) * (ATLAS.altura / ATLAS.celula);
    assert.ok(CELULA.solido < celulas, `célula ${CELULA.solido} fora do atlas (${celulas})`);
  });
  assert.equal(CELULA.solido, jogo);
});

test('árvore fria com ramos < 2 é recusada (B25)', () => {
  const spec = { arquetipo: 'abeto', altura: [11, 12], copa: 1.7, ramos: 1, cor_folha: '#2b5a40' };
  assert.throws(() => gerarArvoreFria(spec, 7), /forma de árvore fria inválida/);
  assert.throws(() => gerarArvoreFria({ ...spec, arquetipo: 'pinheiro' }, 7), /inválida/);
});
