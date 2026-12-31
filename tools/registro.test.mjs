// O registro da divisão do código: as contas, o gancho do commit e a leitura do git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { A_MAO, conferirMensagem, contar, julgar, leitura, mediana, MINIMO, pareceConserto, registro, relatorio, zProporcao } from './registro.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const arq = (f, linhas = 100, estado = 'M', mais = 1) => ({ f, estado, mais, linhas: estado === 'D' ? null : linhas });
let n = 0;
const c = (mensagem, ...arquivos) => ({ sha: `${++n}`.padStart(8, '0'), titulo: mensagem.split('\n')[0], mensagem, arquivos });
const varios = (quantos, fazer) => Array.from({ length: quantos }, (_, i) => fazer(i));

test('as linhas do commit: a palavra da lista, o detalhe depois, e o que está fora dela', () => {
  assert.deepEqual(registro('x\n\nCausa: Dois donos, o fogo e a neve\ncausa: esquecimento, da divisão\nConteúdo: sistema, Poeira do galope\n'),
    { causas: ['dois donos', 'esquecimento'], conteudos: [{ tipo: 'sistema', nome: 'poeira do galope' }], tortas: [], nega: false, daDivisao: true });
  assert.deepEqual(registro('Causa: não é defeito').nega, true);
  assert.deepEqual(registro('Causa: não é defeito\nCausa: outra').nega, false);
  assert.deepEqual(registro('Causa: a mola levava 1 s\nConteúdo: rio\nCausa: outras').tortas, ['Causa: a mola levava 1 s', 'Causa: outras', 'Conteúdo: rio']);
  assert.deepEqual(registro('fala de Causa: outra no meio').causas, []);
  // O acento que vem decomposto é o mesmo.
  assert.equal(registro('Conteúdo: bicho'.normalize('NFD')).conteudos.length, 1);
});

test('conserto também se acha pelo que deixou de acontecer; o da revisão não conta', () => {
  for (const t of ['conserta a sombra', 'B93: a terra da orla', 'A água não some mais depois de um erro']) assert.ok(pareceConserto(t), t);
  for (const t of ['Lago novo', 'mais folhas, não menos', 'Sombra: consertos da revisão da mistura', 'Lote 4 da revisão: conserto da água']) assert.ok(!pareceConserto(t), t);
});

test('o gancho pede a linha em toda mudança do jogo e nunca no resto', () => {
  const jogo = ['docs/a.md', 'web/src/a.ts'];
  for (const t of ['conserta o rio', 'a água volta ao lago']) assert.match(conferirMensagem(t, jogo), /pede uma linha/);
  assert.match(conferirMensagem('lago novo\n\nCausa: distração', jogo), /fora da lista/);
  for (const l of ['Causa: conta errada', 'Causa: não é defeito', 'Conteúdo: planta, junco']) assert.equal(conferirMensagem(`rio\n\n${l}`, jogo), null);
  assert.equal(conferirMensagem('conserta o guia\n\nCausa: a rede caiu', ['docs/a.md', 'web/tests/a.test.ts']), null);
  for (const t of ['Revert "conserta o rio"', 'Reapply "conserta o rio"', 'fixup! conserta', 'squash! conserta']) {
    assert.equal(conferirMensagem(t, jogo), null);
    assert.ok(!pareceConserto(t), t);
  }
});

test('um período: consertos por lugar, causas, leitura do que já existia e conteúdo somado pelo nome', () => {
  const p = contar([
    c('conserta o rio\n\nCausa: esquecimento, da divisão', arq('web/src/main.ts', 3000), arq('web/src/sistemas/chao.ts', 200), arq('docs/a.md')),
    c('conserta o mar', arq('web/src/mar.ts', 500)),
    c('conserta o nome\n\nCausa: não é defeito', arq('web/src/mar.ts', 500)),
    c('A folha cai\n\nCausa: outra', arq('dados/a.json', 50)),
    c('poeira\n\nConteúdo: sistema, poeira', arq('web/src/sistemas/poeira.ts', 80, 'A', 80), arq('web/src/sistemas/lista.ts', 90), arq('web/src/main.ts', 3001, 'M', 7), arq('dados/p.json', 5)),
    c('poeira 2\n\nConteúdo: Sistema: poeira', arq('web/src/sistemas/poeira.ts', 90), arq('web/src/main.ts', 3001, 'M', 2)),
    c('divide', arq('web/src/b.ts', 10, 'A'), arq('web/src/c.ts', 0, 'D')),
    c('guia', arq('docs/a.md')),
  ]);
  assert.equal(p.mudancas, 7);
  const { semCausaLista, ...k } = p.consertos;
  assert.deepEqual(k, { n: 3, arquivos: [2, 1, 1], main: 1, sistemas: 1, resto: 2, semCausa: 1, daRevisao: 0, negados: 1 });
  assert.match(semCausaLista[0], /conserta o mar/);
  assert.deepEqual([p.causas.n, p.causas.donos, p.causas.daDivisao, p.causas.por.outra], [2, 1, 1, 1]);
  assert.deepEqual(p.leitura.maior, [3000, 500, 500, 50, 3001, 3001]);
  assert.deepEqual(p.leitura.soma, [3200, 500, 500, 50, 3096, 3091]);
  assert.deepEqual(p.conteudos, [{ tipo: 'sistema', nome: 'poeira', commits: 2, dado: 1, novo: 1, indice: 1, sistema: 1, main: 9, total: 4 }]);
  assert.deepEqual([p.incertos, p.novoSemLinha], [2, 1]);
});

test('a estatística: mediana e proporção, com o sinal de menos quando cai', () => {
  assert.deepEqual([mediana([3, 1, 2]), mediana([4, 1, 2, 3]), mediana([])], [2, 2.5, null]);
  assert.ok(Math.abs(zProporcao(50, 100, 30, 100) + 2.887) < 0.001);
  assert.deepEqual([-1.96, -1.95, 1.95, 1.96].map(leitura), ['caiu', 'igual, dentro do acaso', 'igual, dentro do acaso', 'subiu']);
});

/** `total` mudanças: as causas dadas, uma por conserto, `mudas` sem linha nenhuma e o resto declarado como não defeito. */
const periodo = (total, causas, mudas = 0) => contar([
  ...causas.map(q => c(`a água volta\n\nCausa: ${q}`, arq('web/src/a.ts'))),
  ...varios(mudas, () => c('a água volta', arq('web/src/a.ts'))),
  ...varios(total - causas.length - mudas, () => c('lago\n\nCausa: não é defeito', arq('web/src/a.ts'))),
]);
/** Antes: 1.000 mudanças e 140 consertos pelo título; à mão, 77, 27 e 16. */
const ANTES = contar([...varios(140, () => c('conserta', arq('web/src/a.ts'))), ...varios(860, () => c('lago', arq('web/src/a.ts')))]);
const lidas = (agora, semanas = [ANTES, ANTES]) => julgar(ANTES, agora, semanas).map(m => m.leitura);
const N = { antes: 'a', agora: 'b' }, IGUAL = 'igual, dentro do acaso';

test('o placar pode sair a favor da divisão, contra ela ou sem diferença', () => {
  assert.deepEqual(lidas(periodo(1000, varios(20, () => 'outra'))), ['caiu', 'caiu', 'caiu']);
  const pior = periodo(1000, varios(200, i => (i % 2 ? 'esquecimento' : 'pergunta repetida')));
  assert.deepEqual(lidas(pior), ['subiu', 'subiu', 'subiu']);
  assert.match(relatorio(ANTES, pior, [ANTES, ANTES], N), /CONCLUSÃO: a favor da divisão 0, contra 3, sem diferença 0, sem resposta 0/);
  // Entre o que se contou à mão e o que o título achava, ninguém sabe: 120 é mais que 77 e não é mais que 140.
  assert.equal(lidas(periodo(1000, varios(120, () => 'outra')))[0], IGUAL);
  assert.deepEqual(lidas(periodo(1000, [...varios(27, () => 'dois donos'), ...varios(16, () => 'pergunta repetida'), ...varios(A_MAO.defeitos - 43, () => 'outra')])), [IGUAL, IGUAL, IGUAL]);
});

test('a semana ruim de antes não acusa a divisão, e o achado da revisão conta igual nos dois lados', () => {
  const t = (n, k, titulo = 'conserta') => contar([...varios(k, () => c(titulo + '\n\nCausa: outra', arq('web/src/a.ts'))), ...varios(n - k, () => c('x\n\nCausa: não é defeito', arq('web/src/a.ts')))]);
  const semanas = [t(400, 80), t(600, 60)];
  assert.equal(lidas(t(400, 80))[0], 'subiu');
  assert.equal(lidas(t(400, 80), semanas)[0], IGUAL);
  assert.equal(lidas(t(400, 120), semanas)[0], 'subiu');
  const revisao = t(1000, 200, 'Consertos da revisão do rio');
  assert.deepEqual([revisao.consertos.n, revisao.causas.n], [0, 200]);
  assert.match(lidas(revisao)[0], /^parece ter caído, mas 200/);
});

test('mudança que não diz o que é impede o "caiu", e poucas mudanças impedem tudo', () => {
  const causas = varios(20, () => 'outra');
  for (const l of lidas(periodo(1000, causas, 100))) assert.match(l, /^parece ter caído, mas 100 mudança/);
  assert.deepEqual(lidas(periodo(1000, causas, 1)), ['caiu', 'caiu', 'caiu']);
  // O conserto que o título entrega e que não diz a causa conta em cada causa, e uma vez só no total.
  const semCausa = contar([...varios(30, () => c('conserta', arq('web/src/a.ts'))), ...varios(970, () => c('x\n\nCausa: não é defeito', arq('web/src/a.ts')))]);
  assert.deepEqual(lidas(semCausa).map(l => l.slice(0, 6)), ['caiu', 'parece', 'parece']);
  // Com 100 mudanças, nem zero casos provaria a queda das causas: falta amostra, não é empate.
  assert.deepEqual(lidas(periodo(100, [])).map(l => l.slice(0, 6)), ['caiu', 'poucos', 'poucos']);
  const ruim = n => periodo(n, varios(n, () => 'esquecimento'));
  assert.equal(lidas(ruim(MINIMO))[0], 'subiu');
  assert.ok(lidas(ruim(MINIMO - 1)).every(l => l.startsWith('poucos casos')));
  assert.ok(MINIMO >= 100);
  assert.match(relatorio(ANTES, contar([]), [ANTES, ANTES], N), /CONCLUSÃO: ainda não dá para concluir/);
});

test('no git: a base e o agora pelas datas, as linhas do arquivo no commit, e o gancho no commit de verdade', t => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'galapago-registro-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  for (const f of ['reavaliar.mjs', 'reavaliar_contas.mjs', 'registro.mjs', 'ganchos/commit-msg']) {
    fs.mkdirSync(path.dirname(path.join(raiz, 'tools', f)), { recursive: true });
    fs.copyFileSync(path.join(RAIZ, 'tools', f), path.join(raiz, 'tools', f));
  }
  const git = (args, data = '2027-01-05T12:00:00Z') => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=tools/ganchos', ...args], {
    cwd: raiz, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: data, GIT_COMMITTER_DATE: data },
  });
  const commit = (f, texto, mensagem, data) => {
    fs.mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true });
    fs.writeFileSync(path.join(raiz, f), texto);
    git(['add', f]);
    return git(['commit', '-qm', mensagem], data);
  };
  const medir = (...a) => JSON.parse(execFileSync('node', ['tools/reavaliar.mjs', '--registro', '--json', ...a], { cwd: raiz, encoding: 'utf8' }));
  git(['init', '-q', '-b', 'main']);
  assert.equal((git(['add', 'tools']), git(['commit', '-qm', 'ferramentas'], '2026-12-01T12:00:00Z')).status, 0);
  commit('web/src/água.ts', 'a\n', 'rio\n\nCausa: não é defeito', '2026-12-10T12:00:00Z');
  commit('web/src/água.ts', 'a\nb\nc\n', 'mar\n\nCausa: não é defeito', '2026-12-20T12:00:00Z');
  commit('web/src/água.ts', 'a\nb\n', 'dia da troca\n\nCausa: não é defeito', '2026-12-30T12:00:00Z');
  const recusado = commit('web/src/água.ts', 'a\nb\nc\nd\n', 'conserta o rio');
  assert.equal(recusado.status, 1);
  assert.match(recusado.stderr, /pede uma linha/);
  assert.equal(git(['commit', '-qm', 'conserta o rio\n\nCausa: dois donos']).status, 0);
  assert.equal(git(['commit', '--amend', '-qm', 'conserta o rio']).status, 1, 'o amend só da mensagem não apaga a causa');
  // Do mais velho ao mais novo: o arquivo que nasce num conteúdo segue novo no commit seguinte dele.
  for (const texto of ['b\n', 'b\nb\n']) assert.equal(commit('web/src/b.ts', texto, 'lago\n\nConteúdo: sistema, lago').status, 0);
  const j = medir();
  assert.deepEqual([j.antes.mudancas, j.antes.leitura.maior, j.agora.mudancas, j.agora.leitura.maior], [1, [3], 3, [4, 2]]);
  assert.deepEqual([j.agora.consertos.n, j.agora.causas.donos], [1, 1]);
  assert.deepEqual(j.agora.conteudos.map(g => [g.novo, g.sistema]), [[1, 0]]);
  assert.equal(medir('--ate', '2027-01-01').agora.mudancas, 0);
  const erro = (...a) => spawnSync('node', ['tools/reavaliar.mjs', ...a], { cwd: raiz, encoding: 'utf8' });
  assert.match(erro('--registro', '--dias', '3').stderr, /não --dias/);
  assert.match(erro('--registro', '--ate', '2026-12-01').stderr, /antes de --desde/);
  assert.match(erro('--desde', '2026-12-01').stderr, /são do --registro/);
  // O merge leva título de conserto sem registro: os commits dele já o trazem.
  git(['checkout', '-qb', 'lado', 'HEAD~1']);
  commit('web/src/c.ts', 'c\n', 'mata\n\nCausa: não é defeito');
  // Mudar de nome é sair de um lugar e nascer noutro.
  git(['mv', 'web/src/c.ts', 'web/src/d.ts']);
  assert.equal(git(['commit', '-qm', 'muda\n\nConteúdo: corpo, d']).status, 0);
  git(['checkout', '-q', 'main']);
  assert.equal(git(['merge', '--no-ff', '-m', 'conserta tudo', 'lado']).status, 0);
  assert.equal(git(['commit', '--amend', '-qm', 'conserta tudo mesmo']).status, 0);
  assert.equal(medir().agora.mudancas, 5);
  assert.equal(medir().agora.conteudos.find(g => g.nome === 'd').novo, 1);
  const raso = path.join(raiz, 'raso');
  git(['clone', '-q', '--depth', '1', `file://${raiz}`, raso]);
  const r = spawnSync('node', [path.join(raiz, 'raso/tools/reavaliar.mjs'), '--registro'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unshallow/);
});
