// RV-B B26: commit só de asset/ferramenta não conta como meia documentação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classificar, contarCommits, contarRetrabalho, nivelDe } from './reavaliar_contas.mjs';

test('asset regenerado e ferramenta são "outros", fora da parcela de docs (B26)', () => {
  assert.equal(classificar(['web/public/data/flora_t3.bin']), 'outros');
  assert.equal(classificar(['tools/patch.mjs', 'tools/patch.test.mjs']), 'outros');
  assert.equal(classificar(['arte/lobo.blend']), 'outros');
  const c = contarCommits([['web/src/main.ts'], ['web/public/data/flora_t3.bin'], ['tools/x.mjs']]);
  assert.equal(c.outros, 2);
  assert.equal(c.docsShare, 0);
});

test('produto, só-docs e misto continuam como antes', () => {
  assert.equal(classificar(['web/src/a.ts', 'docs/x.md']), 'produto');
  assert.equal(classificar(['docs/x.md']), 'soDocs');
  assert.equal(classificar(['docs/x.md', 'tools/y.mjs']), 'misto');
  const c = contarCommits([['docs/a.md'], ['web/src/b.ts'], ['docs/c.md', 'tools/d.mjs'], ['web/public/e.png']]);
  assert.deepEqual({ ...c, docsShare: Math.round(c.docsShare * 1000) / 1000 },
    { total: 4, produto: 1, misto: 1, soDocs: 1, outros: 1, docsShare: 0.5 });
});

test('retrabalho é a parte dos commits do jogo cujo título diz conserto', () => {
  const c = (assunto, ...files) => ({ assunto, files: files.length ? files : ['web/src/a.ts'] });
  const conta = (...commits) => { const { casos, total } = contarRetrabalho(commits); return [casos, total]; };
  for (const t of ['Conserto da sombra', 'Água: correção da borda', 'correções no lago', 'Corrige o salto', 'refaz a trilha', 'Desfaz o corte', 'Revert "x"', 'Reverte o B', 'bug do lobo', 'B12: a perna estica', 'Lote B107b — margem', 'fix(R49): nenhuma árvore na trilha', 'fix: a janela anda', 'retrabalho da água', 'Água: refaz a borda']) {
    assert.deepEqual(conta(c(t)), [1, 1], t);
  }
  for (const t of ['Lago novo', 'DS32: correções da revisão do espelho', 'Sombra: consertos da revisão da mistura', 'B102, da revisão: as pedras', 'R22 (B88), revisão: o capim', 'B89: achados da revisão do dia', 'Vento: o conserto do pulo (B88, revisão)', 'a sombra parada não se refaz em todo quadro', 'Fixa a câmera próxima', 'revisão do guia', 'debugar o quadro', 'AB12: trilha', 'correnteza do rio', 'corredeira nova', 'Bico do pássaro']) {
    assert.deepEqual(conta(c(t)), [0, 1], t);
  }
  // Fora da conta: o que não toca o jogo, o merge (sem arquivo) e o lote da revisão.
  assert.deepEqual(conta(c('conserta o guia', 'docs/a.md'), c('conserta o teste', 'web/tests/a.test.ts'), { assunto: 'Merge: conserto', files: [] }, c('Lote 4 da revisão: conserto da água')), [0, 0]);
  assert.equal(contarRetrabalho([]).share, 0);
  assert.equal(contarRetrabalho([c('conserto'), c('lago'), c('rio'), c('mar')]).share, 0.25);
});

test('o nível acende no limite, não antes', () => {
  const limites = { amarelo: 0.25, vermelho: 0.33 };
  assert.deepEqual([0.249, 0.25, 0.329, 0.33].map((x) => nivelDe(x, limites)), [null, 'amarelo', 'amarelo', 'vermelho']);
});
