// O registro da divisão do código: as contas, o gancho do commit e a leitura do git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { A_MAO, conferirMensagem, contar, julgar, leitura, mediana, pareceConserto, registro, relatorio, zPostos, zProporcao } from './registro.mjs';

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

test('o gancho recusa só o que falta com certeza e nunca o que não é do jogo', () => {
  const jogo = ['web/src/a.ts'];
  assert.match(conferirMensagem('conserta o rio', jogo).recusa, /falta a linha `Causa:`/);
  assert.match(conferirMensagem('lago novo\n\nCausa: distração', ['docs/a.md']).recusa, /fora da lista/);
  assert.deepEqual(conferirMensagem('conserta o rio\n\nCausa: conta errada', jogo), {});
  assert.deepEqual(conferirMensagem('conserta o rio\n\nCausa: não é defeito', jogo), {});
  assert.deepEqual(conferirMensagem('conserta o guia', ['docs/a.md', 'web/tests/a.test.ts']), {});
  assert.deepEqual(conferirMensagem('Revert "conserta o rio"', jogo), {});
  assert.deepEqual(Object.keys(conferirMensagem('lago novo', jogo)), ['avisa']);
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
  assert.deepEqual(k, { n: 3, arquivos: [2, 1, 1], main: 1, sistemas: 1, resto: 2, semCausa: 1, negados: 1 });
  assert.match(semCausaLista[0], /conserta o mar/);
  assert.deepEqual([p.causas.n, p.causas.donos, p.causas.daDivisao, p.causas.por.outra], [2, 1, 1, 1]);
  assert.deepEqual(p.leitura.maior, [3000, 500, 500, 50, 3001, 3001]);
  assert.deepEqual(p.leitura.soma, [3200, 500, 500, 50, 3096, 3091]);
  assert.deepEqual(p.conteudos, [{ tipo: 'sistema', nome: 'poeira', commits: 2, dado: 1, novo: 1, indice: 1, sistema: 1, main: 9, total: 4 }]);
  assert.deepEqual([p.semLinha, p.novoSemLinha], [2, 1]);
});

test('a estatística: mediana, proporção e postos, com o sinal de menos quando cai', () => {
  assert.deepEqual([mediana([3, 1, 2]), mediana([4, 1, 2, 3]), mediana([])], [2, 2.5, null]);
  assert.ok(Math.abs(zProporcao(50, 100, 30, 100) + 2.887) < 0.001);
  // Conferido à mão: U = 0 em 3 × 3, erro √5,25.
  assert.ok(Math.abs(zPostos([4, 5, 6], [1, 2, 3]) + 4.5 / Math.sqrt(5.25)) < 1e-9);
  assert.equal(zPostos([1, 1], [1, 1]), 0);
  assert.deepEqual([-1.96, -1.95, 1.95, 1.96].map(leitura), ['caiu', 'igual, dentro do acaso', 'igual, dentro do acaso', 'subiu']);
});

/** 100 mudanças, com `k` consertos de `arquivos` arquivos com `linhas` linhas cada. */
const periodo = (k, arquivos, linhas, causa) => contar([
  ...varios(k, i => c(`conserta ${i}${causa ? `\n\nCausa: ${causa(i)}` : ''}`, ...varios(arquivos, j => arq(`web/src/${j}.ts`, linhas)))),
  ...varios(100 - k, () => c('lago', ...varios(arquivos, j => arq(`web/src/${j}.ts`, linhas)))),
]);
const lidas = (a, b) => julgar(a, b).map(m => m.leitura);

test('o julgamento pode sair contra a divisão, a favor ou sem conclusão', () => {
  const antes = periodo(90, 4, 1000);
  const causa = q => i => (i % 2 ? q : 'dois donos');
  // A base à mão (77, 27 e 16) sobre 100 mudanças: 77 a 90 consertos, 27 e 16.
  assert.deepEqual(lidas(antes, periodo(30, 2, 300, i => (i ? 'outra' : 'esquecimento'))), ['caiu', 'caiu', 'caiu', 'caiu', 'caiu', 'caiu']);
  const pior = periodo(99, 9, 2000, causa('pergunta repetida'));
  assert.deepEqual(lidas(antes, pior), ['subiu', 'subiu', 'subiu', 'subiu', 'subiu', 'subiu']);
  assert.match(relatorio(antes, pior, { antes: 'a', agora: 'b' }), /CONCLUSÃO: a favor da divisão 0, contra 6, sem diferença 0, sem casos para dizer 0/);
  // Entre o que se contou à mão e o que o título achava, ninguém sabe.
  assert.equal(lidas(antes, periodo(A_MAO.defeitos, 4, 1000))[0], 'igual, dentro do acaso');
});

test('poucos casos ou pouca `Causa:` não concluem', () => {
  const antes = periodo(90, 4, 1000);
  assert.match(lidas(antes, periodo(30, 2, 300, i => (i < 23 ? 'outra' : 'x')))[1], /^só 77% dos consertos/);
  assert.match(lidas(antes, periodo(30, 2, 300))[1], /^poucos casos: 0 de 20/);
  assert.match(lidas(antes, periodo(19, 2, 300, () => 'outra'))[3], /^poucos casos: 19 de 20 consertos/);
  const vazio = contar([]);
  assert.ok(lidas(antes, vazio).every(l => l.startsWith('poucos casos')));
  assert.match(relatorio(antes, vazio, { antes: 'a', agora: 'b' }), /CONCLUSÃO: ainda não dá para concluir/);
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
  commit('web/src/água.ts', 'a\n', 'rio', '2026-12-10T12:00:00Z');
  commit('web/src/água.ts', 'a\nb\nc\n', 'mar', '2026-12-20T12:00:00Z');
  commit('web/src/água.ts', 'a\nb\n', 'dia da troca', '2026-12-30T12:00:00Z');
  const recusado = commit('web/src/água.ts', 'a\nb\nc\nd\n', 'conserta o rio');
  assert.equal(recusado.status, 1);
  assert.match(recusado.stderr, /falta a linha `Causa:`/);
  assert.equal(git(['commit', '-qm', 'conserta o rio\n\nCausa: dois donos']).status, 0);
  const aviso = commit('web/src/b.ts', 'b\n', 'lago novo');
  assert.equal(aviso.status, 0);
  assert.match(aviso.stderr, /sem `Causa:` nem `Conteúdo:`/);
  const j = medir();
  assert.deepEqual([j.antes.mudancas, j.antes.leitura.maior, j.agora.mudancas, j.agora.leitura.maior], [1, [3], 2, [4]]);
  assert.deepEqual([j.agora.consertos.n, j.agora.causas.donos], [1, 1]);
  assert.equal(medir('--ate', '2027-01-01').agora.mudancas, 0);
  // O merge leva título de conserto sem registro: os commits dele já o trazem.
  git(['checkout', '-qb', 'lado', 'HEAD~1']);
  commit('web/src/c.ts', 'c\n', 'mata nova');
  git(['checkout', '-q', 'main']);
  assert.equal(git(['merge', '--no-ff', '-m', 'conserta tudo', 'lado']).status, 0);
  assert.equal(medir().agora.mudancas, 3);
});
