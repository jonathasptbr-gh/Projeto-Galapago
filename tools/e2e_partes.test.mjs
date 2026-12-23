import assert from 'node:assert/strict';
import test from 'node:test';
import { TEMPO_NOVO, lerLista, lerTempos, repartir } from './e2e_partes.mjs';

const T = (nome) => `[chromium] › ${nome}`;

test('cada teste cai em uma parte só, e nenhum fica de fora', () => {
  const testes = Array.from({ length: 31 }, (_, i) => T(`a.spec.mjs › caso ${i}`));
  const tempos = Object.fromEntries(testes.slice(5).map((t, i) => [t, (i * 37) % 200]));
  for (const n of [1, 2, 7, 31]) {
    const partes = repartir(testes, tempos, n);
    assert.equal(partes.length, n);
    assert.deepEqual(partes.flatMap((p) => p.testes).sort(), [...testes].sort());
  }
});

test('a repartição é a mesma em todo job, venha a lista em que ordem vier', () => {
  const testes = ['x', 'y', 'z', 'w', 'v'].map(T);
  const tempos = { [T('x')]: 10, [T('y')]: 10 };
  assert.deepEqual(repartir(testes, tempos, 3), repartir([...testes].reverse(), tempos, 3));
});

test('os demorados se separam, e o teste novo vai para a parte mais leve', () => {
  const tempos = { [T('a')]: 300, [T('b')]: 280, [T('c')]: 100, [T('d')]: 60 };
  const partes = repartir([...Object.keys(tempos), T('novo')], tempos, 3);
  const de = (t) => partes.find((p) => p.testes.includes(t));
  assert.notEqual(de(T('a')), de(T('b')));
  assert.ok(!de(T('novo')).testes.includes(T('a')));
  assert.ok(Math.max(...partes.map((p) => p.s)) <= 300);
  assert.equal(repartir([T('novo')], {}, 1)[0].s, TEMPO_NOVO);
});

test('a lista e o log do Playwright dão o mesmo nome, sem a linha do arquivo', () => {
  const nome = T('x.spec.mjs › a mata › flora.json não baixou: avisa (de novo)');
  assert.deepEqual(lerLista(`Listing tests:\n  [chromium] › x.spec.mjs:152:93 › a mata › flora.json não baixou: avisa (de novo)\nTotal: 1 test in 1 file\n`), [nome]);
  const log = [
    '2026-12-22T22:12:19.84Z   ✓   1 [chromium] › e2e/x.spec.mjs:152:93 › a mata › flora.json não baixou: avisa (de novo) (15.5s)',
    '2026-12-22T22:12:19.84Z   ✓   2 [chromium] › e2e/y.spec.mjs:9:1 › longo (6.7m)',
    '2026-12-22T22:12:19.84Z   ✘   3 [chromium] › e2e/z.spec.mjs:9:1 › caiu (6.7m)',
  ].join('\n');
  assert.deepEqual(lerTempos(log), [[nome, 15.5], [T('y.spec.mjs › longo'), 402]]);
});
