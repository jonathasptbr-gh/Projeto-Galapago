// Testes do estado.sh (RV-B B24), offline: a API e o site apontam para uma
// porta fechada, e a falha tem que aparecer no --resumo e no código de saída;
// ou para um servidor local de mentira, e a resposta boa aparece no --resumo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ESTADO = path.resolve(import.meta.dirname, 'estado.sh');
const FECHADO = 'http://127.0.0.1:9';

function ambiente(api) {
  const env = { ...process.env, ESTADO_API: api, ESTADO_SITE: api + '/', HOME: '/nonexistent' };
  for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NODE_USE_ENV_PROXY', 'GITHUB_TOKEN', 'GH_TOKEN']) delete env[k];
  return env;
}
function rodar(...args) {
  return spawnSync('bash', [ESTADO, ...args], { encoding: 'utf8', env: ambiente(FECHADO), timeout: 30_000 });
}
/** O estado.sh contra um servidor local que responde `rotas` (caminho sem a query → JSON). */
async function rodarCom(rotas, ...args) { return rodarScriptCom(ESTADO, rotas, ...args); }
async function rodarScriptCom(script, rotas, ...args) {
  const servidor = http.createServer((req, res) => {
    const corpo = rotas[req.url.split('?')[0].replace('/repos/jonathasptbr-gh/Projeto-Galapago', '')];
    res.writeHead(corpo === undefined ? 404 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(corpo ?? { message: 'Not Found' }));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  try {
    // `spawn` (não `spawnSync`): o servidor é deste mesmo processo.
    const filho = spawn('bash', [script, ...args], { env: ambiente(`http://127.0.0.1:${servidor.address().port}`), timeout: 30_000 });
    let stdout = '';
    filho.stdout.on('data', (d) => { stdout += d; });
    filho.stderr.resume();
    const status = await new Promise((ok) => filho.on('close', ok));
    return { stdout, status };
  } finally { servidor.close(); }
}

const job = (name, conclusion) => ({ name, conclusion, status: conclusion ? 'completed' : 'in_progress' });

test('--ci --resumo mostra o site desconhecido e sai com erro', () => {
  const r = rodar('--ci', '--resumo');
  assert.match(r.stdout, /site serve: desconhecido/);
  assert.match(r.stdout, /CI do HEAD: desconhecido/);
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('--ci --resumo mostra o CI, o deploy do Pages e o site quando tudo responde', async () => {
  const sha = 'a'.repeat(40);
  const run = { id: 70, head_sha: sha, name: 'web', run_number: 7, status: 'completed', conclusion: 'success', event: 'push', html_url: 'https://exemplo.invalid/7' };
  const rotas = {
    '/actions/runs': { workflow_runs: [run] },
    '/actions/workflows/web.yml/runs': { workflow_runs: [{ ...run, id: 72, head_sha: 'c'.repeat(40) }, { ...run, id: 71, head_sha: 'b'.repeat(40) }, run] },
    '/actions/runs/70/jobs': { jobs: [job('gate', 'success'), job('publicar', 'success'), job('lentos / e2e (1)', 'failure'), job('lentos / e2e (2)', null)] },
    '/actions/runs/71/jobs': { jobs: [job('gate', 'success'), job('lentos', 'cancelled')] },
    '/actions/runs/72/jobs': { jobs: [job('gate', 'success'), job('lentos', 'skipped')] },
    '/deployments': [{ id: 5, sha, created_at: '2026-01-02T03:04:05Z' }],
    '/deployments/5/statuses': [{ state: 'success' }],
    '/version.json': { versao: '0.1.9', sha, run: 7 },
  };
  const r = await rodarCom(rotas, '--ci', '--resumo');
  assert.match(r.stdout, /CI do HEAD \w+: web #7 completed\/success/);
  assert.match(r.stdout, /segura o site: verde/, 'o vermelho dos lentos não mancha o que publica');
  assert.match(r.stdout, /CI do HEAD, e2e lentos: VERMELHO \(lentos \/ e2e \(1\)\) · faltam 1 de 2/);
  assert.match(r.stdout, /e2e lentos no main, a última rodada: aaaaaaa — VERMELHO/, 'pula a que cedeu a vez e a só de docs');
  assert.match(r.stdout, /deploy do Pages: aaaaaaa em 2026-01-02T03:04:05Z — success/);
  assert.match(r.stdout, /site serve: versão 0\.1\.9 · aaaaaaa/);
  assert.equal(r.status, 0, r.stdout);
  const vazio = await rodarCom({ ...rotas, '/deployments': [] }, '--ci', '--resumo');
  assert.match(vazio.stdout, /deploy do Pages: nenhum registrado/);
});

test('--ci: o site no último commit de código serve o jogo do HEAD que só mudou documentação', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estado-'));
  try {
    const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@exemplo.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const commit = (nome) => { fs.writeFileSync(path.join(dir, nome), nome); git('add', '.'); git('commit', '-qm', nome); return git('rev-parse', 'HEAD'); };
    git('init', '-q');
    fs.mkdirSync(path.join(dir, 'tools'));
    for (const f of ['estado.sh', 'so_docs.sh']) fs.copyFileSync(path.join(import.meta.dirname, f), path.join(dir, 'tools', f));
    const anterior = commit('a.ts');
    const codigo = commit('b.ts');
    commit('leia.md');
    const site = async (sha) => (await rodarScriptCom(path.join(dir, 'tools/estado.sh'), { '/version.json': { versao: '0.1.9', sha, run: 7 } }, '--ci')).stdout;
    assert.match(await site(codigo), /site serve: .* É o jogo do HEAD local/);
    assert.match(await site(anterior), /site serve: .* NÃO é o HEAD local/);
    assert.match(await site('f'.repeat(40)), /site serve: .* NÃO é o HEAD local/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('--metricas --resumo não some calado', () => {
  const r = rodar('--metricas', '--resumo');
  assert.match(r.stdout, /métricas: desconhecido/);
  assert.equal(r.status, 1);
});

test('sem consulta à rede, sai com 0', () => {
  const r = rodar('--resumo');
  assert.equal(r.status, 0, r.stderr);
});
