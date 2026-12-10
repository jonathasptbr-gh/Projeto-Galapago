// Fumaça do reavaliar: roda de verdade no repositório e exige veredito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
