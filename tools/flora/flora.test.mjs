import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate, empacotar, serializar, ARVORES } from './cli.mjs';
import { ancorasNaCasca, resumoDaCopa } from './copa_resumo.mjs';
import { arvore, betula, emCartoes, Oficina, RNG, salgueiro, tilia } from './geometry.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const frozenPath = path.resolve(dir, '../../web/public/data/flora.json');
const frozenBytes = fs.readFileSync(frozenPath);
const frozen = JSON.parse(frozenBytes);
const sha = b => createHash('sha256').update(b).digest('hex');

// The fixture is read only. Scratch files live under tools/flora/ and are
// removed only after checking their fully resolved parent path.
test('24 meshes: the five trees in the asset are exactly the workshop output (--pack)', () => {
  const species = ['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro', 'samambaia', 'sub_bosque', 'rocha', 'tronco'];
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
  // Fim das copas de reserva: a copa clássica vai como resumo (tri, y0, y1).
  for (const [name, mesh] of Object.entries(trees)) {
    assert.deepEqual(frozen.meshes[name], name.startsWith('Folhas_') ? resumoDaCopa(mesh) : mesh, `${name} = oficina`);
  }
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
  // Tília: por pernada 1 tufo de miolo + 4 galhos × 2; topo 5 + 1; miolo do domo 3.
  const t = tilia(20261126), nP = (t.ancoras.length - 3) / 2;
  assert.equal(t.sombra.tri, (nP * 9 + 5 + 1 + 3) * 8);
  const o = new Oficina();
  o.folha([0, 0, 0], [1, 1, 0], 0.2, [0.4, 0.6, 0.3]);
  assert.equal(o.mesh().tri, 4);
});

// Copa da tília numa cúpula só (como a da figueira que ela substitui): em
// faixas de 0,75 m, nenhuma faixa entre a base e o topo da copa pode ficar
// quase vazia ou estreita (uma "cintura" entre pernadas e topo).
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

test('tília — copa contínua em domo, sem cintura entre pernadas e topo', () => {
  const cintura = mesh => {
    const p = perfilCopa(mesh), largura = Math.max(...p.map(f => f.r90));
    // Só faixas internas: base e topo da cúpula podem afinar.
    return p.slice(1, -1).some(f => f.n < 0.03 || f.r90 < largura * 0.5);
  };
  for (const name of ['Folhas_Tilia_0', 'Folhas_Tilia_1']) {
    assert.equal(cintura(frozen.meshes[name]), false, `${name} no asset`);
  }
  for (const seed of [20261126, 20261227, 7, 1234]) assert.equal(cintura(tilia(seed).folhas), false, `semente ${seed}`);
});

// T2b: a tília floresce nas pontas de galho (âncoras na casca do domo, no
// meta do asset) e a bétula não; o tronco da bétula é branco e fino.
test('a raiz do pé brota fina e a prumo dentro do fuste, corre rente ao chão e é um tubo só, sem emenda', () => {
  const o = new Oficina(), a = [0.05, 0.8, 0], b = [1.2, -0.1, 0.3], cor = [0.4, 0.3, 0.2], fim = [0.2, 0.15, 0.1];
  o.raizDoPe(a, b, 0.2, 0.03, cor, fim);
  const { v, c } = o.mesh(), lados = 5, trechos = (v.length / 9 - lados) / (2 * lados);
  assert.ok(Number.isInteger(trechos) && trechos >= 4, `${trechos} trechos`);
  // O anel do começo de cada trecho: os cantos 'pe' dos triângulos dele; o de um é o do fim do anterior.
  const aneis = Array.from({ length: trechos }, (_, t) => new Set(Array.from({ length: 2 * lados * 3 }, (_, k) => v.slice((t * 2 * lados * 3 + k) * 3, (t * 2 * lados * 3 + k) * 3 + 3).join())));
  for (let t = 1; t < trechos; t++) assert.equal([...aneis[t]].filter(p => aneis[t - 1].has(p)).length, lados, `emenda ${t}`);
  const meio = ps => ps.reduce((s, p) => s.map((x, i) => x + p[i] / ps.length), [0, 0, 0]), pontos = s => [...s].map(p => p.split(',').map(Number));
  const juntas = aneis.slice(1).map((s, t) => pontos(s).filter(p => aneis[t].has(p.join()))), centros = [a, ...juntas.map(meio), b];
  const queda = (p, q) => (p[1] - q[1]) / Math.hypot(q[0] - p[0], q[2] - p[2]);
  assert.ok(queda(centros[0], centros[1]) > 1.3, 'sai a prumo');
  for (const [i, q] of centros.slice(3).entries()) assert.ok(queda(centros[i + 2], q) < 0.8 * queda(a, b), 'na metade de fora corre mais deitada que a reta');
  // Mais grossa na 1ª junta que no começo, e fina na ponta.
  const raio = (ps, q) => Math.max(...ps.map(p => Math.hypot(...p.map((x, i) => x - q[i]))));
  const comeco = pontos(aneis[0]).filter(p => !aneis[1].has(p.join()));
  assert.ok(raio(comeco, a) < raio(juntas[0], centros[1]));
  assert.equal(o.segmentos.length, 1);
  assert.ok(new Set(c).size > lados * 3, 'a cor passa da do fuste à da ponta');
});

test('âncoras de flor da tília no asset; bétula de casca branca, sem âncora', () => {
  for (const seed of [20261126, 20261227, 7, 1234]) {
    const t = tilia(seed), b = betula(seed);
    assert.ok(t.ancoras.length >= 11, `${seed}: ${t.ancoras.length} âncoras`);
    for (const a of t.ancoras) assert.ok(Math.hypot(a[0], a[2]) > 1.5 || a[1] > 8, `${seed}: âncora no miolo`);
    assert.equal(b.ancoras, undefined);
    const lum = h => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
    // O fuste (perto do eixo, de 1,5 a 6 m): a maior parte clara.
    const v = b.madeira.v, fuste = b.madeira.c.filter((_, i) => v[i * 3 + 1] > 1.5 && v[i * 3 + 1] < 6 && Math.hypot(v[i * 3], v[i * 3 + 2]) < 0.4);
    const claros = fuste.filter(c => lum(c) > 0.7).length / fuste.length;
    assert.ok(claros > 0.55, `${seed}: casca clara ${claros.toFixed(2)}`);
  }
  assert.deepEqual(Object.keys(frozen.meta.ancoras).sort(), ['Tilia_0', 'Tilia_1']);
  // As flores já vão na casca da copa clássica (que o asset leva só como resumo).
  assert.deepEqual(frozen.meta.ancoras.Tilia_0, ancorasNaCasca({ Tilia_0: tilia(20261126).ancoras }, generate('tilia')).Tilia_0);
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
test('salgueiro — cortinas nascem no galho e nenhuma folha fica solta', () => {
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
