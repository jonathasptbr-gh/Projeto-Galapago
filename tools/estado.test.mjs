// Testes do estado.sh (RV-B B24), offline: a API e o site apontam para uma
// porta fechada, e a falha tem que aparecer no --resumo e no código de saída.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ESTADO = path.resolve(import.meta.dirname, 'estado.sh');
const FECHADO = 'http://127.0.0.1:9';

function rodar(...args) {
  const env = { ...process.env, ESTADO_API: FECHADO, ESTADO_SITE: FECHADO + '/', HOME: '/nonexistent' };
  for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NODE_USE_ENV_PROXY', 'GITHUB_TOKEN', 'GH_TOKEN']) delete env[k];
  return spawnSync('bash', [ESTADO, ...args], { encoding: 'utf8', env, timeout: 30_000 });
}

test('--ci --resumo mostra o site desconhecido e sai com erro', () => {
  const r = rodar('--ci', '--resumo');
  assert.match(r.stdout, /site serve: desconhecido/);
  assert.match(r.stdout, /CI do HEAD: desconhecido/);
  assert.equal(r.status, 1, r.stdout + r.stderr);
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
