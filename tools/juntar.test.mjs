// A junção dos lotes, num repositório de mentira.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { primeiroQueFalha } from './juntar.mjs';

const FERRAMENTA = fileURLToPath(new URL('juntar.mjs', import.meta.url));
const ID = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@exemplo.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@exemplo.invalid' };

/** `lotes`: ramo → { arquivo: texto }, cada um saindo do main. */
function comRepo(lotes, f, api = 'http://127.0.0.1:9') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'juntar-teste-'));
  const env = { ...process.env, ...ID, JUNTAR_RAIZ: dir, ESTADO_API: api, HTTPS_PROXY: '', https_proxy: '' };
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const commit = (arquivos, m) => { for (const [n, t] of Object.entries(arquivos)) fs.writeFileSync(path.join(dir, n), t); git('add', '.'); git('commit', '-qm', m); };
  try {
    git('init', '-q', '-b', 'main');
    commit({ 'a.txt': '1\n2\n3\n', 'b.txt': 'b\n' }, 'base');
    for (const [ramo, arquivos] of Object.entries(lotes)) { git('checkout', '-qb', ramo, 'main'); commit(arquivos, `trabalho ${ramo}`); }
    git('checkout', '-q', 'main');
    f({ dir, git, roda: (...a) => spawnSync(process.execPath, [FERRAMENTA, '--base', 'main', ...a], { encoding: 'utf8', env }) });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('junta com um merge por lote, sem mexer na árvore, e um lote se reverte sem os outros', () => {
  comRepo({ x: { 'x.txt': 'x' }, y: { 'y.txt': 'y' } }, ({ dir, git, roda }) => {
    const r = roda('juntar', 'conjunto', 'x', 'y');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(git('log', '--first-parent', '--format=%s', 'conjunto').split('\n'), ['Lote y', 'Lote x', 'base']);
    assert.match(git('log', '--format=%s', 'conjunto'), /trabalho x/);
    assert.equal(git('status', '--porcelain'), '');
    assert.ok(!fs.existsSync(path.join(dir, 'x.txt')));
    git('checkout', '-q', 'conjunto');
    git('revert', '--no-edit', '-m', '1', 'conjunto~1');
    assert.ok(!fs.existsSync(path.join(dir, 'x.txt')) && fs.existsSync(path.join(dir, 'y.txt')));
    // Publicado e revertido: juntar de novo o mesmo ramo traria só o conserto, sem o que o lote tinha.
    const main = git('rev-parse', 'main');
    git('update-ref', 'refs/heads/main', 'conjunto');
    assert.match(roda('conferir', 'x').stderr, /x: já entrou e foi revertido/);
    assert.equal(roda('conferir', 'y').status, 0);
    git('update-ref', 'refs/heads/main', main);
    const ponta = git('rev-parse', 'conjunto');
    assert.notEqual(roda('juntar', 'conjunto', 'x').status, 0, 'não passa por cima de um ramo que existe');
    assert.equal(git('rev-parse', 'conjunto'), ponta);
  });
});

test('o conjunto fica pronto, e a saída diz o que a trava diz: fila parada, ou desconhecido', async () => {
  const dizer = (api) => { let r; comRepo({ x: { 'x.txt': 'x' } }, ({ roda }) => { r = roda('juntar', 'conjunto', 'x'); }, api); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  assert.match(dizer(), /desconhecido, não passa por livre/);
  // Noutro processo: o `spawnSync` do comRepo prende este.
  const api = spawn(process.execPath, ['-e', `
    const content = Buffer.from('## Agora\\n\\n- **Fila parada:** o jogo não abre\\n').toString('base64');
    const s = require('http').createServer((q, r) => r.end(JSON.stringify(q.url.includes('ROADMAP') ? { encoding: 'base64', content } : { workflow_runs: [] })));
    s.listen(0, '127.0.0.1', () => console.log(s.address().port));`], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const porta = await new Promise((ok) => api.stdout.once('data', (d) => ok(String(d).trim())));
    const saida = dizer(`http://127.0.0.1:${porta}`);
    assert.match(saida, /trava: FILA PARADA — o jogo não abre/);
    assert.doesNotMatch(saida, /livre/);
  } finally { api.kill(); }
});

test('acusa todos os conflitos, com o arquivo e os dois lotes, e não cria o ramo', () => {
  comRepo({ x: { 'a.txt': 'x\n2\n3\n' }, y: { 'a.txt': 'y\n2\n3\n' }, z: { 'b.txt': 'z\n' }, w: { 'b.txt': 'w\n' } }, ({ git, roda }) => {
    for (const modo of [['conferir'], ['juntar', 'conjunto']]) {
      const r = roda(...modo, 'x', 'y', 'z', 'w');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /x × y: a\.txt/);
      assert.match(r.stderr, /z × w: b\.txt/);
      assert.doesNotMatch(r.stderr, /x × z/);
    }
    assert.equal(git('branch', '--list', 'conjunto'), '');
    assert.equal(roda('conferir', 'x', 'z').status, 0);
    assert.match(roda('conferir', 'nada').stderr, /não existe: nada/);
    git('update-ref', 'refs/remotes/origin/x', 'main');
    assert.match(roda('conferir', 'x').stderr, /x: o ramo local .* difere do origin/);
    assert.equal(roda('conferir', 'origin/x').status, 0);
  });
});

test('acha o lote culpado, e diz quando ele só falha junto com outro', () => {
  const lotes = { p: { 'p.txt': '' }, q: { 'q.txt': '' }, r: { 'r.txt': '' }, s: { 's.txt': '' } };
  comRepo(lotes, ({ git, roda }) => {
    const acha = (condicao) => roda('culpado', 'p', 'q', 'r', 's', '--', 'bash', '-c', condicao).stdout.trim().split('\n').at(-1);
    assert.equal(acha('! test -e r.txt'), 'culpado: r');
    assert.equal(acha('! test -e p.txt'), 'culpado: p');
    assert.equal(acha('! test -e s.txt || ! test -e q.txt'), 's falha só junto com os que vieram antes dele (p, q, r)');
    assert.equal(acha('false'), 'o main sozinho já falha');
    assert.equal(acha('true'), 'o conjunto passa: a falha não se repetiu');
    assert.equal(acha('echo sobra > sobra.txt; ! test -e r.txt'), 'culpado: r');
    assert.match(roda('culpado', 'p', '--', 'comando-que-nao-existe').stderr, /o comando não rodou/);
    assert.equal(git('worktree', 'list').split('\n').length, 1, 'não deixa clone para trás');
  });
});

test('a bisseção acha o primeiro que falha com poucas rodadas', () => {
  for (let alvo = 0; alvo < 8; alvo++) {
    let n = 0;
    assert.equal(primeiroQueFalha(8, (k) => { n++; return k <= alvo; }), alvo);
    assert.ok(n <= 5, `${n} rodadas`);
  }
});
