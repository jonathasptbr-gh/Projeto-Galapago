import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate, empacotar, serializar, ARVORES } from './cli.mjs';
import { arvore, emCartoes, figueira, Oficina, RNG, salgueiro } from './geometry.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const frozenPath = path.resolve(dir, '../../web/public/data/flora.json');
const frozenBytes = fs.readFileSync(frozenPath);
const frozen = JSON.parse(frozenBytes);
const sha = b => createHash('sha256').update(b).digest('hex');

// The fixture is read only. Scratch files live under tools/flora/ and are
// removed only after checking their fully resolved parent path.
test('24 meshes: the five trees in the asset are exactly the workshop output (--pack)', () => {
  const species = ['mata', 'figueira', 'emergente', 'arvoreta', 'salgueiro', 'samambaia', 'sub_bosque', 'rocha', 'tronco'];
  const candidate = Object.fromEntries(species.flatMap(s => Object.entries(generate(s))));
  assert.equal(Object.keys(candidate).length, 24);
  assert.deepEqual(Object.keys(candidate).sort(), Object.keys(frozen.meshes).sort());
  assert.equal(sha(JSON.stringify(candidate)), sha(JSON.stringify(Object.fromEntries(species.flatMap(s => Object.entries(generate(s)))))));
  for (const [name, mesh] of Object.entries(candidate)) {
    assert.equal(mesh.v.length, mesh.c.length * 3, name);
    assert.equal(mesh.tri, mesh.c.length / 3, name);
    assert.ok(mesh.v.every(Number.isFinite), name);
    assert.ok(mesh.c.every(c => /^#[0-9a-f]{6}$/.test(c)), name);
    assert.ok(mesh.tri > 0, name);
  }
  const trees = Object.fromEntries(ARVORES.flatMap(s => Object.entries(generate(s))));
  for (const [name, mesh] of Object.entries(trees)) assert.deepEqual(frozen.meshes[name], mesh, `${name} = oficina`);
  // Empacotar de novo não muda um byte.
  assert.equal(sha(serializar(empacotar(frozen))), sha(frozenBytes));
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
    // Desde o --pack de 2026-12-04 o asset do jogo também não tem a cintura.
    assert.equal(cintura(frozen.meshes[name]), false, `${name} no asset`);
  }
  for (const [name, mesh] of Object.entries(generate('figueira'))) {
    if (name.startsWith('Folhas_')) assert.equal(cintura(mesh), false, name);
  }
});

test('CLI creates deterministic SVG/JSON candidate and report; rejects the asset as --out', () => {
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

// T2b: o salgueiro cheio com as folhas presas no galho. Cada raminho da
// cortina nasce NO arco (antes na corda entre dois pontos dele, solto) e
// cada folha toca um galho ou um raminho.
test('T2b: salgueiro — cortinas nascem no galho e nenhuma folha fica solta', () => {
  const distSeg = (p, [a, b]) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = Math.max(0, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
    return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
  };
  for (const seed of [20261126, 20261227, 7, 1234]) {
    {
      // O jogo desenha a copa em cartões (uma folha = um triângulo com a base no galho).
      const s = emCartoes(() => salgueiro(seed));
      const { lenho, raminhos } = s.esqueleto;
      assert.ok(raminhos.length >= 45, `${seed}: ${raminhos.length} cortinas`);
      for (const r of raminhos) assert.ok(Math.min(...lenho.map(g => distSeg(r[0], g))) < 0.01, `${seed}: raminho fora do galho`);
      const esqueleto = [...lenho, ...raminhos], v = s.folhas.v;
      for (let t = 0; t < v.length; t += 9) {
        let perto = Infinity;
        for (let k = 0; k < 3; k++) {
          const p = [v[t + k * 3], v[t + k * 3 + 1], v[t + k * 3 + 2]];
          for (const g of esqueleto) perto = Math.min(perto, distSeg(p, g));
        }
        assert.ok(perto < 0.12, `${seed}: triângulo ${t / 9} a ${perto.toFixed(2)} do galho`);
      }
    }
  }
});
