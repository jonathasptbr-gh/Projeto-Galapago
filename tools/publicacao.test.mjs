// A regra "só documentação" (so_docs.sh), num repositório de mentira, e a
// ordem de publicação (ordem_publicacao.mjs), contra uma API de mentira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const AQUI = import.meta.dirname;

test('so_docs: o que é e o que não é push só de documentação', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'so-docs-'));
  try {
    const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@exemplo.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const gravar = (nome, texto) => { const f = path.join(dir, nome); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto); };
    const commit = () => { git('add', '.'); git('commit', '-qm', 'x'); return git('rev-parse', 'HEAD'); };
    git('init', '-q');
    fs.mkdirSync(path.join(dir, 'tools'));
    fs.copyFileSync(path.join(AQUI, 'so_docs.sh'), path.join(dir, 'tools/so_docs.sh'));
    fs.copyFileSync(path.join(AQUI, 'vez_lentos.sh'), path.join(dir, 'tools/vez_lentos.sh'));
    const vez = (...a) => execFileSync('bash', [path.join(dir, 'tools/vez_lentos.sh'), ...a], { encoding: 'utf8' }).trim();
    const ver = (a, b) => execFileSync('bash', [path.join(dir, 'tools/so_docs.sh'), a, b], { encoding: 'utf8' }).trim();

    const longo = Array.from({ length: 30 }, (_, i) => `linha ${i}`).join('\n');
    gravar('web/a.ts', longo);
    const base = commit();
    gravar('docs/água.md', 'x'); gravar('README.md', 'x'); gravar('docs/figura.svg', 'x');
    const docs = commit();
    assert.equal(ver(base, docs), 'true');
    gravar('web/a.ts', longo + '\nfim');
    const codigo = commit();
    assert.equal(ver(docs, codigo), 'false');
    gravar('docs/b.md', 'y');
    const depois = commit();
    assert.equal(ver(codigo, depois), 'true');
    assert.equal(ver(docs, depois), 'false', 'código no meio do push');
    // A rodada lenta: o código da ponta, e o que só tem documentação depois dele, corre; o que tem código mais novo cede.
    assert.equal(vez(docs, codigo, codigo), 'roda');
    assert.equal(vez(docs, codigo, depois), 'roda');
    assert.equal(vez(codigo, depois, depois), 'docs');
    assert.equal(vez('', base, codigo), 'cede');
    assert.equal(vez('', codigo, base), 'roda', 'run repetido depois de a ponta recuar');
    assert.equal(vez('', codigo, 'nada'), 'roda');
    gravar('docs/b.md', 'z'); commit();
    gravar('docs/b.md', 'y');
    const voltou = commit();
    assert.equal(vez(codigo, depois, voltou), 'docs');
    assert.equal(vez(docs, codigo, voltou), 'roda');
    fs.rmSync(path.join(dir, 'docs/b.md'));
    const igual = commit();
    assert.equal(vez(docs, codigo, igual), 'roda', 'docs que voltaram atrás: a ponta é igual ao código, e ninguém mais o roda');
    gravar('docs/b.md', 'y'); commit();
    gravar('web/public/audio/CREDITOS.md', 'x');
    const publico = commit();
    assert.equal(ver(depois, publico), 'false', 'o .md de web/public vai ao ar');
    git('mv', 'web/a.ts', 'docs/a.md');
    const movido = commit();
    assert.equal(ver(publico, movido), 'false', 'código que virou documento');
    assert.equal(ver(movido, movido), 'false');
    assert.equal(ver('0'.repeat(40), movido), 'false');
    assert.equal(ver('', movido), 'false');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const EU = 'e'.repeat(40), NOVO = 'b'.repeat(40), VELHO = 'a'.repeat(40);

/** Roda o script contra `rotas` (caminho sem query → JSON); devolve a saída escrita e o código. */
async function ordem(rotas) {
  const servidor = http.createServer((req, res) => {
    let corpo = rotas[req.url.split('?')[0].replace('/repos/dono/jogo/', '')];
    if (typeof corpo === 'function') corpo = corpo();
    res.writeHead(corpo === 500 ? 500 : corpo === undefined ? 404 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(corpo ?? {}));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const saida = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ordem-')), 'saida');
  try {
    const env = { PATH: process.env.PATH, GITHUB_API_URL: `http://127.0.0.1:${servidor.address().port}`, GITHUB_REPOSITORY: 'dono/jogo', GITHUB_SHA: EU, GITHUB_OUTPUT: saida, ORDEM_ESPERA_MS: '1' };
    const filho = spawn(process.execPath, [path.join(AQUI, 'ordem_publicacao.mjs')], { env, timeout: 30_000 });
    filho.stdout.resume(); filho.stderr.resume();
    const status = await new Promise((ok) => filho.on('close', ok));
    return { status, saida: fs.existsSync(saida) ? fs.readFileSync(saida, 'utf8').trim() : '' };
  } finally { servidor.close(); fs.rmSync(path.dirname(saida), { recursive: true, force: true }); }
}

test('ordem: publica quando o que foi ao ar é mais velho', async () => {
  const r = await ordem({
    deployments: [{ id: 2, sha: EU }, { id: 1, sha: VELHO }],
    [`compare/${EU}...${VELHO}`]: { status: 'behind' },
    'deployments/1/statuses': [{ state: 'success' }],
  });
  assert.deepEqual(r, { status: 0, saida: 'publicar=sim' });
});

test('ordem: não publica por cima de um descendente, mesmo com outro deploy depois dele', async () => {
  const r = await ordem({
    deployments: [{ id: 3, sha: EU }, { id: 2, sha: VELHO }, { id: 1, sha: NOVO }],
    [`compare/${EU}...${VELHO}`]: { status: 'behind' },
    [`compare/${EU}...${NOVO}`]: { status: 'ahead' },
    'deployments/2/statuses': [{ state: 'success' }],
    'deployments/1/statuses': [{ state: 'inactive' }, { state: 'success' }],
  });
  assert.deepEqual(r, { status: 0, saida: 'publicar=nao' });
});

test('ordem: descendente que falhou ou ainda espera não segura a publicação', async () => {
  const r = await ordem({
    deployments: [{ id: 2, sha: NOVO }, { id: 1, sha: VELHO }],
    [`compare/${EU}...${NOVO}`]: { status: 'ahead' },
    'deployments/2/statuses': [{ state: 'failure' }, { state: 'in_progress' }],
  });
  assert.deepEqual(r, { status: 0, saida: 'publicar=sim' });
});

test('ordem: uma falha passageira da API não derruba o job', async () => {
  let n = 0;
  const r = await ordem({ deployments: () => (++n < 3 ? 500 : []) });
  assert.deepEqual(r, { status: 0, saida: 'publicar=sim' });
});

test('ordem: sem resposta da API não publica', async () => {
  for (const rotas of [{ deployments: 500 }, {}, { deployments: [{ id: 1, sha: NOVO }], [`compare/${EU}...${NOVO}`]: 500 }]) {
    const r = await ordem(rotas);
    assert.equal(r.saida, '');
    assert.notEqual(r.status, 0);
  }
});
