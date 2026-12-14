// RV-B B26: commit só de asset/ferramenta não conta como meia documentação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classificar, contarCommits } from './reavaliar_contas.mjs';

test('asset regenerado e ferramenta são "outros", fora da parcela de docs (B26)', () => {
  assert.equal(classificar(['web/public/data/flora_t3.json']), 'outros');
  assert.equal(classificar(['tools/patch.mjs', 'tools/patch.test.mjs']), 'outros');
  assert.equal(classificar(['arte/lobo.blend']), 'outros');
  const c = contarCommits([['web/src/main.ts'], ['web/public/data/flora_t3.json'], ['tools/x.mjs']]);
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
