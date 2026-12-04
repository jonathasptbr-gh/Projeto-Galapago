import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate, compare } from './cli.mjs';
import { arvore, figueira, Oficina, RNG } from './geometry.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const frozenPath = path.resolve(dir, '../../web/public/data/flora.json');
const frozenBytes = fs.readFileSync(frozenPath);
const frozen = JSON.parse(frozenBytes);
const sha = b => createHash('sha256').update(b).digest('hex');

// The fixture is read only. Scratch files live under tools/flora/ and are
// removed only after checking their fully resolved parent path.
test('24 meshes: complete variants, matched structure and reference budgets', () => {
  const species = ['mata', 'figueira', 'emergente', 'arvoreta', 'palmeira', 'samambaia', 'sub_bosque', 'rocha', 'tronco'];
  const candidate = Object.fromEntries(species.flatMap(s => Object.entries(generate(s))));
  assert.equal(Object.keys(candidate).length, 24);
  assert.deepEqual(Object.keys(candidate).sort(), Object.keys(frozen.meshes).sort());
  assert.equal(sha(JSON.stringify(candidate)), sha(JSON.stringify(Object.fromEntries(species.flatMap(s => Object.entries(generate(s)))))));
  const report = compare(candidate, frozen);
  const countsDiffer = [];
  for (const [name, mesh] of Object.entries(candidate)) {
    assert.equal(mesh.v.length, mesh.c.length * 3, name);
    assert.equal(mesh.tri, mesh.c.length / 3, name);
    assert.ok(mesh.v.every(Number.isFinite), name);
    assert.ok(mesh.c.every(c => /^#[0-9a-f]{6}$/.test(c)), name);
    assert.ok(mesh.tri > 0, name);
    // Schematic budget stays within the original's per-mesh triangle count
    // plus at most one stochastic branch or palm frond when PRNG differs.
    assert.ok(mesh.tri <= frozen.meshes[name].tri + (name.startsWith('Folhas_Figueira') ? 736 : name.startsWith('Folhas_Palmeira') ? 140 : name.startsWith('Troncos_Figueira') ? 99 : 0), name);
    assert.ok(report[name].bbox.frozen);
    assert.equal(report[name].vertexSha256.candidate.length, 64);
    if (mesh.tri !== frozen.meshes[name].tri) countsDiffer.push(name);
  }
  assert.deepEqual(countsDiffer.sort(), ['Folhas_Figueira_1', 'Folhas_Palmeira_0', 'Troncos_Figueira_1']);
  assert.equal(sha(fs.readFileSync(frozenPath)), sha(frozenBytes));
});

test('local RNG and geometry deterministic; crown proxy is exactly 8 triangles per foliar mass', () => {
  const rngA = new RNG(17), rngB = new RNG(17), rngC = new RNG(18);
  const values = Array.from({ length: 8 }, () => rngA.next());
  assert.deepEqual(Array.from({ length: 8 }, () => rngB.next()), values);
  assert.notDeepEqual(Array.from({ length: 8 }, () => rngC.next()), values);
  const a = arvore(20261126), b = arvore(20261126), c = arvore(20261127);
  assert.equal(sha(JSON.stringify(a)), sha(JSON.stringify(b)));
  assert.notEqual(sha(JSON.stringify(a)), sha(JSON.stringify(c)));
  assert.equal(a.sombra.tri, (13 * 5 + 3) * 8);
  assert.equal(figueira(20261126).sombra.tri, (4 * (7 + 3) + 3 * 2 + 3 + 7) * 8);
  const o = new Oficina();
  o.folha([0, 0, 0], [1, 1, 0], 0.2, [0.4, 0.6, 0.3]);
  assert.equal(o.mesh().tri, 4);
});

// Copa da figueira numa cúpula só: em faixas de 0,75 m, nenhuma faixa entre a
// base e o topo da copa pode ficar quase vazia ou estreita (a "cintura" que
// separava o anel das pernadas da copa alta no asset histórico).
function perfilCopa(m, passo = 0.75) {
  const faixas = new Map();
  for (let k = 0; k < m.v.length / 9; k++) {
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < 3; j++) { x += m.v[k * 9 + j * 3]; y += m.v[k * 9 + j * 3 + 1]; z += m.v[k * 9 + j * 3 + 2]; }
    const i = Math.floor(y / 3 / passo);
    if (!faixas.has(i)) faixas.set(i, []);
    faixas.get(i).push(Math.hypot(x / 3, z / 3));
  }
  const total = m.v.length / 9;
  const chaves = [...faixas.keys()].sort((a, b) => a - b).filter(i => faixas.get(i).length >= total * 0.02);
  const lista = [];
  for (let i = chaves[0]; i <= chaves.at(-1); i++) {
    const r = (faixas.get(i) ?? []).sort((a, b) => a - b);
    lista.push({ n: r.length / total, r90: r.length ? r[Math.floor(r.length * 0.9)] : 0 });
  }
  return lista;
}

test('figueira: copa contínua, sem cintura entre pernadas e topo', () => {
  const cintura = mesh => {
    const p = perfilCopa(mesh), largura = Math.max(...p.map(f => f.r90));
    // Só faixas internas: base e topo da cúpula podem afinar.
    return p.slice(1, -1).some(f => f.n < 0.03 || f.r90 < largura * 0.5);
  };
  for (const name of ['Folhas_Figueira_0', 'Folhas_Figueira_1']) {
    // O asset congelado tem a cintura (por isso a correção) e a candidata não.
    assert.equal(cintura(frozen.meshes[name]), true, `${name} congelada`);
  }
  for (const [name, mesh] of Object.entries(generate('figueira'))) {
    if (name.startsWith('Folhas_')) assert.equal(cintura(mesh), false, name);
  }
});

test('CLI creates deterministic SVG/JSON candidate and report; rejects frozen destination', () => {
  const scratch = fs.mkdtempSync(path.join(dir, '.test-'));
  assert.equal(path.dirname(fs.realpathSync(scratch)), fs.realpathSync(dir));
  try {
    const args = ['--species', 'rocha', '--variant', '0', '--out', scratch];
    execFileSync(process.execPath, [path.join(dir, 'cli.mjs'), ...args]);
    const files = ['Rochas_0.json', 'Rochas_0.svg', 'comparacao.json'];
    const first = files.map(name => fs.readFileSync(path.join(scratch, name)));
    execFileSync(process.execPath, [path.join(dir, 'cli.mjs'), ...args]);
    assert.deepEqual(files.map(name => fs.readFileSync(path.join(scratch, name))), first);
    const svg = first[1].toString();
    assert.equal((svg.match(/<polygon /g) ?? []).length, 160);
    assert.ok(svg.includes('Candidata · topo') && svg.includes('Congelada · lateral'));
    execFileSync(process.execPath, [path.join(dir, 'cli.mjs'), '--species', 'mata', '--variant', '0', '--out', scratch]);
    const polygons = name => (fs.readFileSync(path.join(scratch, name), 'utf8').match(/<polygon /g) ?? []).length;
    assert.equal(polygons('Arvore_Mata_0.svg'), polygons('Troncos_Mata_0.svg') + polygons('Folhas_Mata_0.svg'));
    assert.throws(() => execFileSync(process.execPath, [path.join(dir, 'cli.mjs'), '--species', 'rocha', '--out', frozenPath], { stdio: 'pipe' }));
    assert.equal(sha(fs.readFileSync(frozenPath)), sha(frozenBytes));
  } finally {
    assert.equal(path.dirname(fs.realpathSync(scratch)), fs.realpathSync(dir));
    fs.rmSync(scratch, { recursive: true });
  }
});
