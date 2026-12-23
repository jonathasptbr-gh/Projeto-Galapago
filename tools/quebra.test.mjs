import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { alcance, ehCodigo, escolher, linhasDoDiff, quebras } from './quebra.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
/** O texto depois de cada quebra possível. */
const viram = (texto, arquivo = 'web/src/a.ts', ligada = () => true) => quebras(arquivo, texto, ligada).map(q => texto.slice(0, q.ini) + q.novo + texto.slice(q.fim));

test('quebra o sinal, a fronteira, o número, o sim/não, a condição e a chamada', () => {
  assert.deepEqual(viram('const a = b < 2;').sort(), ['const a = b < 3;', 'const a = b <= 2;', 'const a = b >= 2;']);
  assert.deepEqual(viram('const a = !b && true;').sort(), ['const a = !!(b) && true;', 'const a = !b && false;', 'const a = !b || true;']);
  assert.deepEqual(viram('if (a) f();'), ['if (true) f();', 'if (false) f();', 'if (a) ;']);
  assert.deepEqual(viram('a += 0.5;').sort(), [';', 'a += 0.75;', 'a -= 0.5;']);
});
test('não quebra tipo, importação, junção de texto nem nome', () => {
  assert.deepEqual(viram("import { a } from './a';\ntype T = 1 | 2;\ninterface I { a: 3 }\nconst s = 'a' + b;\nconst o: 4 = { 5: b };"), []);
});
test('no GLSL quebra o sinal e o número, fora de comentário', () => {
  assert.deepEqual(viram('const g = `float f(vec2 p) { return p.x * 0.5; } // 2.5\n`;').sort(), [
    'const g = `float f(vec2 p) { return p.x * 0.7500; } // 2.5\n`;', 'const g = `float f(vec2 p) { return p.x / 0.5; } // 2.5\n`;']);
  assert.deepEqual(viram('const g = `total 0.5 * 2`;'), []);
});
test('no JSON quebra número e sim/não', () => {
  const j = (a, b, c) => `{ "a": ${a}, "b": [${b}, ${c}], "_leia": "usa: 5, 7" }`;
  assert.deepEqual(viram(j(1.5, 2, true), 'dados/a.json'), [j(2.25, 2, true), j(1.5, 3, true), j(1.5, 2, false)]);
});
test('só as linhas pedidas', () => {
  assert.deepEqual(viram('a = 5;\nb = 6;\nc = 7;', 'web/src/a.ts', l => l === 2), ['a = 5;\n;\nc = 7;', 'a = 5;\nb = 7;\nc = 7;']);
});
test('a escolha cobre cada linha antes de repetir, e é sempre a mesma', () => {
  const todas = [1, 1, 1, 1, 2, 3].map((linha, i) => ({ arquivo: 'a', linha, i }));
  assert.deepEqual(escolher(todas, 3).map(q => q.linha).sort(), [1, 2, 3]);
  assert.deepEqual(escolher(todas, 4), escolher(todas, 4));
  assert.equal(escolher(todas, 99).length, 6);
});
test('linhas novas do diff; a apagada não conta', () => {
  const d = linhasDoDiff('--- a/x.ts\n+++ b/x.ts\n@@ -3 +3,2 @@ f\n-a\n+b\n+c\n@@ -9,2 +11,0 @@\n-d\n--- a/y.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-a\n');
  assert.deepEqual([...d].map(([f, s]) => [f, [...s]]), [['x.ts', [3, 4]]]);
});
test('testes do mais perto ao mais longe; tipo importado não liga, e ler como texto é perto', () => {
  const de = alcance(new Map(Object.entries({
    'web/src/a.ts': 'export const a = 1;', 'web/src/b.ts': "import { a } from './a';", 'web/src/c.ts': "export * from './b';",
    'dados/d.json': '{}',
    'web/tests/perto.test.ts': "import { a } from '../src/a';", 'web/tests/dois.test.ts': "import '../src/b';\nimport d from '../../dados/d.json';",
    'web/tests/longe.test.ts': "import '../src/c';", 'web/tests/tipo.test.ts': "import type { A } from '../src/a';",
    'web/tests/texto.test.ts': "readFileSync(new URL('../src/a.ts', import.meta.url))",
  })));
  assert.deepEqual(de('web/src/a.ts'), [['web/tests/perto.test.ts', 'web/tests/texto.test.ts'], ['web/tests/dois.test.ts'], ['web/tests/longe.test.ts']]);
  assert.deepEqual(de('dados/d.json')[0], ['web/tests/dois.test.ts']);
});
test('código é o jogo, os dados e as ferramentas; teste e tipo não', () => {
  assert.deepEqual(['web/src/a.ts', 'dados/a.json', 'tools/a.mjs', 'web/src/a.d.ts', 'web/tests/a.test.ts', 'tools/a.test.mjs', 'docs/a.md'].map(ehCodigo), [true, true, true, false, false, false, false]);
});

/** Um repositório pequeno com a ferramenta dentro: a mudança ainda sem commit sobre a base `main`. */
function comRepo(antes, depois, faz) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'quebra-teste-'));
  try {
    const grava = arquivos => { for (const [f, t] of Object.entries(arquivos)) { fs.mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true }); fs.writeFileSync(path.join(raiz, f), t); } };
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: raiz, encoding: 'utf8' });
    grava({ 'web/package.json': '{"type":"module"}', '.gitignore': 'node_modules\n', 'tools/quebra.mjs': fs.readFileSync(path.join(RAIZ, 'tools/quebra.mjs')), ...antes });
    fs.symlinkSync(path.join(RAIZ, 'web/node_modules'), path.join(raiz, 'web/node_modules'));
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    grava(depois);
    const estado = () => git('status', '--porcelain') + fs.readFileSync(path.join(raiz, 'tools/conta.mjs'), 'utf8');
    const era = estado();
    // Dentro do `node --test` a variável faria o teste de dentro falar com o de fora.
    faz((...a) => { const r = spawnSync(process.execPath, ['tools/quebra.mjs', '--base', 'main', '--vagas', '2', ...a], { cwd: raiz, encoding: 'utf8' }); return { codigo: r.status, saida: r.stdout + r.stderr }; });
    assert.equal(estado(), era, 'o clone mudou');
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
}
const conta = corpo => `export function dobro(x) {\n  ${corpo}\n}\nexport const solto = 7;\n`;
const prova = extra => `import assert from 'node:assert';\nimport { test } from 'node:test';\nimport { dobro } from './conta.mjs';\ntest('t', () => { assert.equal(dobro(3), 6); ${extra} });\n`;

test('mostra o que nenhum teste percebeu, só nas linhas do diff, sem tocar o clone', () => {
  comRepo({ 'tools/conta.mjs': conta('return x * 3;'), 'tools/conta.test.mjs': prova('') },
    { 'tools/conta.mjs': conta('if (x > 90) return 5;\n  return x * 2;') }, roda => {
      const { codigo, saida } = roda();
      assert.equal(codigo, 0, saida);
      assert.match(saida, /tools\/conta\.mjs:2: "5" virou "6": nenhum teste percebeu/);
      assert.doesNotMatch(saida, /conta\.mjs:[35]:/);
      assert.match(saida, /percebidas 4, não percebidas 4, sem resposta 0/);
      // Um trecho escolhido no lugar do diff, e só parte das quebras dele.
      assert.match(roda('--em', 'tools/conta.mjs:5-5').saida, /conta\.mjs:5: "7" virou "8"[^]*quebra: 1 quebras de 1 /);
      assert.match(roda('--max', '2').saida, /quebra: 2 quebras de 8 /);
    });
});
test('opção errada para antes de copiar', () => {
  for (const a of [['--em', 'a.ts'], ['--max', 'x'], ['--nada']]) {
    const r = spawnSync(process.execPath, [path.join(RAIZ, 'tools/quebra.mjs'), ...a], { encoding: 'utf8' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
  }
});
test('teste que já falha sem quebra é erro, não prova', () => {
  comRepo({ 'tools/conta.mjs': conta('return x;'), 'tools/conta.test.mjs': prova('') }, { 'tools/conta.mjs': conta('return x * 4;') }, roda => {
    const { codigo, saida } = roda();
    assert.equal(codigo, 2);
    assert.match(saida, /já falham sem quebra/);
  });
  // O mesmo no teste que só chega ao código a dois passos, e que o direto deixou passar.
  comRepo({ 'tools/conta.mjs': conta('return x * 3;'), 'tools/conta.test.mjs': "import './conta.mjs';\n", 'tools/meio.mjs': "export * from './conta.mjs';\n", 'tools/longe.test.mjs': prova('').replace('./conta', './meio').replace('6', '7') },
    { 'tools/conta.mjs': conta('return x * 2;') }, roda => {
      const { codigo, saida } = roda('--max', '1');
      assert.equal(codigo, 0, saida);
      assert.match(saida, /só acusou um teste que já falha sem quebra[^]*percebidas 0, não percebidas 0, sem resposta 1/);
    });
});
test('laço sem fim no teste direto não vira "os de perto não perceberam"', () => {
  comRepo({ 'tools/conta.mjs': conta('return x + x;'), 'tools/conta.test.mjs': prova('') }, { 'tools/conta.mjs': conta('let s = 0; for (let i = 0; i !== 2; i += 1) s += x; return s;') }, roda => {
    const { saida } = roda('--tempo', '1', '--em', 'tools/conta.mjs:2-2');
    assert.match(saida, /"\+=" virou "-=": os testes mais próximos não acabaram em 1 s/);
    assert.doesNotMatch(saida, /os testes de perto não perceberam/);
  });
});
test('o Vitest de dentro não grava no `node_modules` do clone, e o vermelho dele diz o arquivo', () => {
  const cache = () => { const d = path.join(RAIZ, 'web/node_modules/.vitest-cache'); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(x => x.isFile()).map(x => path.join(x.parentPath, x.name)) : []; };
  const teste = "import { expect, it } from 'vitest';\nimport { dobro } from '../src/conta';\nit('t', () => { expect(dobro(3)).toBe(6); });\n";
  const era = new Set(cache());
  comRepo({ 'tools/conta.mjs': '', 'web/src/conta.ts': conta('return x * 3;'), 'web/tests/conta.test.ts': teste }, { 'web/src/conta.ts': conta('return x * 2;') }, roda => {
    assert.match(roda().saida, /percebidas 2, não percebidas 0, sem resposta 0/);
    assert.equal(roda('--desfaz').codigo, 2);
  });
  // Outro Vitest pode estar rodando no clone: só conta o que veio das cópias.
  assert.deepEqual(cache().filter(f => !era.has(f) && fs.readFileSync(f, 'utf8').includes('/quebra-')), []);
});
test('--desfaz: o teste que fica vermelho sem a correção prova; o que passa com e sem, não', () => {
  const antes = { 'tools/conta.mjs': conta('return x * 3;'), 'tools/conta.test.mjs': "import './conta.mjs';\n" };
  // A correção também mora num arquivo novo: sem ela, ele some.
  comRepo(antes, { 'tools/conta.mjs': "import { fator } from './fator.mjs';\n" + conta('return x * fator;'), 'tools/fator.mjs': 'export const fator = 2;\n', 'tools/conta.test.mjs': prova(''), 'tools/fator.test.mjs': "import './fator.mjs';\n" }, roda => {
    const { codigo, saida } = roda('--desfaz');
    assert.equal(codigo, 0, saida);
    // O teste que só não acha o arquivo não conferiu nada.
    assert.match(saida, /^NÃO prova tools\/fator\.test\.mjs: .*só por nome que a base não tem: .*Cannot find module/m);
    assert.match(saida, /desfaz: 1 de 2 testes/);
    assert.match(saida, /^prova +tools\/conta\.test\.mjs: com a mudança verde, sem ela vermelho \(AssertionError/m);
  });
  comRepo(antes, { 'tools/conta.mjs': conta('return x * 2;'), 'tools/conta.test.mjs': prova('').replace('dobro(3), 6', '1, 1') }, roda => {
    const { codigo, saida } = roda('--desfaz');
    assert.equal(codigo, 1);
    assert.match(saida, /NÃO prova tools\/conta\.test\.mjs: com a mudança verde, sem ela verde/);
  });
});

test('a configuração do Vitest reprova teste que não confere nada', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vazio-'));
  const raiz = path.join(base, 'web');
  try {
    fs.mkdirSync(path.join(raiz, 'tests/apoio'), { recursive: true });
    fs.symlinkSync(path.join(RAIZ, 'tools'), path.join(base, 'tools'));
    for (const f of ['vitest.config.ts', 'tests/ceder_laco.ts', 'tests/apoio/casos_lentos.ts', 'tests/apoio/partes.ts', 'tests/tempos.json', 'package.json']) fs.copyFileSync(path.join(RAIZ, 'web', f), path.join(raiz, f));
    fs.symlinkSync(path.join(RAIZ, 'web/node_modules'), path.join(raiz, 'node_modules'));
    fs.writeFileSync(path.join(raiz, 'tests/a.test.ts'), "import { expect, it } from 'vitest';\nit('confere', () => { expect(1).toBe(1); });\nit('vazio', () => { for (const x of [] as number[]) expect(x).toBe(1); });\n");
    spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--no-cache', '--reporter', 'json', '--outputFile', 'saida.json'], { cwd: raiz });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(raiz, 'saida.json'), 'utf8')).testResults[0].assertionResults.map(a => [a.title, a.status]), [['confere', 'passed'], ['vazio', 'failed']]);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
