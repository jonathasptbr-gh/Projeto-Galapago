// Testes do estado.sh (RV-B B24), offline: a API e o site apontam para uma
// porta fechada, e a falha tem que aparecer no --resumo e no código de saída;
// ou para um servidor local de mentira, e a resposta boa aparece no --resumo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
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
async function rodarCom(rotas, ...args) {
  const servidor = http.createServer((req, res) => {
    const corpo = rotas[req.url.split('?')[0].replace('/repos/jonathasptbr-gh/Projeto-Galapago', '')];
    res.writeHead(corpo === undefined ? 404 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(corpo ?? { message: 'Not Found' }));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  try {
    // `spawn` (não `spawnSync`): o servidor é deste mesmo processo.
    const filho = spawn('bash', [ESTADO, ...args], { env: ambiente(`http://127.0.0.1:${servidor.address().port}`), timeout: 30_000 });
    let stdout = '';
    filho.stdout.on('data', (d) => { stdout += d; });
    filho.stderr.resume();
    const status = await new Promise((ok) => filho.on('close', ok));
    return { stdout, status };
  } finally { servidor.close(); }
}

test('--ci --resumo mostra o site desconhecido e sai com erro', () => {
  const r = rodar('--ci', '--resumo');
  assert.match(r.stdout, /site serve: desconhecido/);
  assert.match(r.stdout, /CI do HEAD: desconhecido/);
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('--ci --resumo mostra o CI, o deploy do Pages e o site quando tudo responde', async () => {
  const sha = 'a'.repeat(40);
  const run = { name: 'web', run_number: 7, status: 'completed', conclusion: 'success', event: 'push', html_url: 'https://exemplo.invalid/7' };
  const rotas = {
    '/actions/runs': { workflow_runs: [run] },
    '/deployments': [{ id: 5, sha, created_at: '2026-01-02T03:04:05Z' }],
    '/deployments/5/statuses': [{ state: 'success' }],
    '/version.json': { versao: '0.1.9', sha, run: 7 },
  };
  const r = await rodarCom(rotas, '--ci', '--resumo');
  assert.match(r.stdout, /CI do HEAD \w+: web #7 completed\/success/);
  assert.match(r.stdout, /deploy do Pages: aaaaaaa em 2026-01-02T03:04:05Z — success/);
  assert.match(r.stdout, /site serve: versão 0\.1\.9 · aaaaaaa/);
  assert.equal(r.status, 0, r.stdout);
  const vazio = await rodarCom({ ...rotas, '/deployments': [] }, '--ci', '--resumo');
  assert.match(vazio.stdout, /deploy do Pages: nenhum registrado/);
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
