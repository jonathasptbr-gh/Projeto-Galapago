// Testes do patch: recusa segura antes de gravar. Rodar: node --test tools/patch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PATCH = path.resolve(import.meta.dirname, 'patch.mjs');

function cenario(conteudo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patch-'));
  const arq = path.join(dir, 'alvo.md');
  fs.writeFileSync(arq, conteudo);
  return { dir, arq };
}

const rodar = (cwd, args, entrada) => spawnSync('node', [PATCH, ...args], { cwd, encoding: 'utf8', input: entrada });
// O patch resolve caminhos a partir da raiz do repositório (../ do tools/):
// por isso os testes rodam com o arquivo dentro do próprio repo em tmp local.
const raiz = path.resolve(import.meta.dirname, '..');

test('troca única grava e reporta', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'alfa\nbeta\ngama\n');
  try {
    const r = rodar(raiz, [rel, 'beta', 'BETA']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /ok .*\+0 −0/);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'alfa\nBETA\ngama\n');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

test('texto repetido é recusado sem `all`', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'x\ny\nx\n');
  try {
    const r = rodar(raiz, [rel, 'x', 'z']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /aparece 2×/);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'x\ny\nx\n');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

test('texto ausente é recusado', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'só isto\n');
  try {
    const r = rodar(raiz, [rel, 'aquilo', 'novo']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /não encontrado/);
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

test('--check não grava', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'um dois\n');
  try {
    const r = rodar(raiz, ['--check', rel, 'dois', 'três']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /simulado/);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'um dois\n');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

test('lote JSON no stdin aplica várias edições', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'a\nb\nc\n');
  try {
    const r = rodar(raiz, ['-'], JSON.stringify([{ file: rel, old: 'a', new: 'A' }, { file: rel, old: 'c', new: 'C' }]));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /2 edição/);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'A\nb\nC\n');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

// RV-B B4: lote atômico — uma edição que falha não deixa as anteriores gravadas.
test('lote com uma edição falha não grava nenhuma (B4)', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'um dois\n');
  try {
    const lote = JSON.stringify([{ file: rel, old: 'um', new: 'UM' }, { file: rel, old: 'tres', new: '3' }]);
    const r = rodar(raiz, ['-'], lote);
    assert.equal(r.status, 2);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'um dois\n');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

// RV-B B4: o --check encadeia as edições como a execução real.
test('--check encadeia o lote como a execução real (B4)', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'aa\n');
  try {
    const encadeado = JSON.stringify([{ file: rel, old: 'aa', new: 'ab' }, { file: rel, old: 'ab', new: 'X' }]);
    const sim = rodar(raiz, ['--check', '-'], encadeado);
    assert.equal(sim.status, 0, sim.stderr);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'aa\n');
    // o inverso: a segunda edição depende de um texto que a primeira apagou
    const quebrado = JSON.stringify([{ file: rel, old: 'aa', new: 'X' }, { file: rel, old: 'aa', new: 'Y' }]);
    assert.equal(rodar(raiz, ['--check', '-'], quebrado).status, 2);
    const real = rodar(raiz, ['-'], encadeado);
    assert.equal(real.status, 0, real.stderr);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'X\n');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});

// RV-B B22: ocorrências sobrepostas contam como ambíguas.
test('ocorrências sobrepostas são recusadas sem `all` (B22)', () => {
  const rel = `tools/.teste-patch-${process.pid}.md`;
  fs.writeFileSync(path.join(raiz, rel), 'x\n}\n}\n}');
  try {
    const r = rodar(raiz, [rel, '}\n}', 'Z']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /aparece 2×/);
    assert.equal(fs.readFileSync(path.join(raiz, rel), 'utf8'), 'x\n}\n}\n}');
  } finally { fs.rmSync(path.join(raiz, rel), { force: true }); }
});
