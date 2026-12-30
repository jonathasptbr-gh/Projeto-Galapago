// Fumaça do reavaliar: roda de verdade no repositório e exige veredito; e, num
// repositório sintético, a última entrega fora da janela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RAIZ = path.resolve(import.meta.dirname, '..');

// O patch.test roda em paralelo e cria `tools/.teste-patch-<pid>.md` por um
// instante: esse arquivo não é do reavaliar e fica fora da comparação.
const arvore = () =>
  execFileSync('git', ['-c', 'safe.directory=*', 'status', '--porcelain'], { cwd: RAIZ, encoding: 'utf8' })
    .split('\n')
    .filter((l) => !l.includes('.teste-patch-'))
    .join('\n');

test('reavaliar imprime veredito e não escreve nada', () => {
  const antes = arvore();
  const saida = execFileSync('node', ['tools/reavaliar.mjs', '--dias', '7'], { cwd: RAIZ, encoding: 'utf8' });
  const depois = arvore();
  assert.match(saida, /VEREDITO: (VERDE|AMARELO|VERMELHO)/);
  assert.match(saida, /commits: \d+/);
  assert.equal(antes, depois, 'reavaliar não pode alterar a árvore');
});

test('reavaliar --json entrega os campos', () => {
  const saida = execFileSync('node', ['tools/reavaliar.mjs', '--dias', '7', '--json'], { cwd: RAIZ, encoding: 'utf8' });
  const j = JSON.parse(saida);
  assert.equal(typeof j.commits.total, 'number');
  assert.ok(['VERDE', 'AMARELO', 'VERMELHO'].includes(j.nivel));
  assert.ok(Array.isArray(j.sinais));
});

test('sem entrega na janela, acha a última no histórico pelos arquivos do commit', (t) => {
  const pai = path.join(os.homedir(), 'tmp');
  fs.mkdirSync(pai, { recursive: true });
  const raiz = fs.mkdtempSync(path.join(pai, 'galapago-reavaliar-test-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  for (const nome of ['reavaliar.mjs', 'reavaliar_contas.mjs']) {
    fs.mkdirSync(path.join(raiz, 'tools'), { recursive: true });
    fs.copyFileSync(path.join(RAIZ, 'tools', nome), path.join(raiz, 'tools', nome));
  }
  const git = (args, data) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
    cwd: raiz, stdio: 'ignore', env: { ...process.env, ...(data ? { GIT_AUTHOR_DATE: data, GIT_COMMITTER_DATE: data } : {}) },
  });
  const commit = (arquivo, assunto, data) => {
    fs.mkdirSync(path.dirname(path.join(raiz, arquivo)), { recursive: true });
    fs.writeFileSync(path.join(raiz, arquivo), assunto);
    git(['add', arquivo]);
    git(['commit', '-qm', assunto], data);
  };
  const medir = () => JSON.parse(execFileSync('node', ['tools/reavaliar.mjs', '--json'], { cwd: raiz, encoding: 'utf8' }));
  git(['init', '-q']);
  commit('docs/a.md', 'web: só o texto do guia', '2020-01-01T12:00:00Z');
  assert.equal(medir().ultimaEntrega, null);
  commit('web/src/a.ts', 'Lote 1 da revisão: primeira entrega', '2020-01-02T12:00:00Z');
  commit('dados/a.json', 'Lote 2 da revisão: a última entrega', '2020-01-03T12:00:00Z');
  commit('docs/b.md', 'web: outro texto do guia', '2020-01-04T12:00:00Z');
  const e = medir().ultimaEntrega;
  assert.equal(e.assunto, 'Lote 2 da revisão: a última entrega');
  assert.equal(e.data, '2020-01-03');
  assert.equal(e.foraDaJanela, true);
});

test('retrabalho por proporção: julga a partir de 10 commits do jogo, amarelo em 25% e vermelho em 33%', (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'galapago-retrabalho-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  fs.mkdirSync(path.join(raiz, 'tools'));
  for (const nome of ['reavaliar.mjs', 'reavaliar_contas.mjs']) fs.copyFileSync(path.join(RAIZ, 'tools', nome), path.join(raiz, 'tools', nome));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: raiz, stdio: 'ignore' });
  let n = 0;
  const commits = (quantos, assunto) => {
    for (let i = 0; i < quantos; i++) {
      // Um arquivo por commit: o sinal do arquivo quente não entra na conta.
      fs.mkdirSync(path.join(raiz, 'web/src'), { recursive: true });
      fs.writeFileSync(path.join(raiz, `web/src/a${++n}.ts`), '');
      git('add', 'web'); git('commit', '-qm', assunto);
    }
  };
  const medir = () => {
    const j = JSON.parse(execFileSync('node', ['tools/reavaliar.mjs', '--json'], { cwd: raiz, encoding: 'utf8' }));
    return [j.retrabalho.casos, j.retrabalho.total, j.nivel, j.sinais.map((s) => s.texto).join()];
  };
  git('init', '-q');
  commits(4, 'conserta a sombra'); commits(5, 'lago novo');
  assert.deepEqual(medir(), [4, 9, 'VERDE', '']);
  commits(1, 'rio novo');
  assert.deepEqual(medir().slice(0, 3), [4, 10, 'VERMELHO']);
  commits(6, 'mata nova');
  assert.deepEqual(medir(), [4, 16, 'AMARELO', '4 de 16 commits do jogo consertam ou refazem (25%; amarelo a partir de 25%)']);
  commits(1, 'flor nova');
  assert.deepEqual(medir().slice(0, 3), [4, 17, 'VERDE']);
});
