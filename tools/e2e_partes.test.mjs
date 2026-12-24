import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { TEMPO_NOVO, conferirTotal, escolher, lerLista, lerTempos, lerTemposSuite, medias, repartir, separar } from './e2e_partes.mjs';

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

test('os rápidos e os lentos se completam, e o rápido que mudou de nome reprova', () => {
  const testes = ['a.spec.mjs › um', 'a.spec.mjs › um e meio', 'b.spec.mjs › dois', 'b.spec.mjs › três', 'ab.spec.mjs › um'].map(T);
  const { rapidos, lentos } = separar(testes, ['a.spec.mjs › um', 'b.spec.mjs']);
  assert.deepEqual(rapidos, [testes[0], testes[2], testes[3]]);
  assert.deepEqual(lentos, [testes[1], testes[4]]);
  assert.throws(() => separar(testes, ['a.spec.mjs › um', 'c.spec.mjs']), /não existe: c\.spec\.mjs/);
});

test('os rápidos e as partes dos lentos somam todos os testes, uma vez cada', () => {
  const testes = Array.from({ length: 9 }, (_, i) => T(`${i < 2 ? 'r' : 'a'}.spec.mjs › caso ${i}`));
  const roda = (pedido) => escolher(pedido, testes, {}, ['r.spec.mjs']).minha.testes;
  assert.deepEqual(roda('rapidos').sort(), testes.slice(0, 2));
  assert.deepEqual(['rapidos', '1/3', '2/3', '3/3'].flatMap(roda).sort(), [...testes].sort());
  assert.throws(() => roda('8/8'), /8\/8: ficou sem teste/);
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

test('o log da suíte dá o tempo por arquivo, e a média guarda só os pesados', () => {
  const log = '2026-12-23T00:19:26Z  \x1b[32m✓\x1b[39m tests/a.test.ts \x1b[2m(\x1b[22m3 tests\x1b[2m)\x1b[22m\x1b[33m 80176\x1b[2mms\x1b[22m\x1b[39m\n2026-12-23T00:19:27Z  ✓ tests/b.test.ts (1 test) 900ms\n';
  assert.deepEqual(lerTemposSuite(log), [['a.test.ts', 80.176], ['b.test.ts', 0.9]]);
  assert.deepEqual(medias([...lerTemposSuite(log), ['a.test.ts', 60]], 10), { 'a.test.ts': 70 });
});

test('a ferramenta recusa parte que não existe ', () => {
  const roda = (arg) => spawnSync(process.execPath, [fileURLToPath(new URL('e2e_partes.mjs', import.meta.url)), arg], { encoding: 'utf8' });
  for (const arg of ['0/7', '8/7', 'x']) {
    const r = roda(arg);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /uso:/);
  }
});

test('o teste que o Playwright não acha na lista reprova, em vez de sumir', () => {
  conferirTotal('Listing tests:\nTotal: 1 test in 1 file\n', 1, 'a parte');
  assert.throws(() => conferirTotal('Total: 6 tests in 2 files\n', 7, 'a parte 2/7'), /a parte 2\/7: o Playwright acha 6 testes, e a lista tem 7/);
  assert.throws(() => conferirTotal('', 7, 'a parte'));
});
