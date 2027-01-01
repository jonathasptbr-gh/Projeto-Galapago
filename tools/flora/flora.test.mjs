import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate, empacotar, serializar, ARVORES } from './cli.mjs';
import { generateF1 } from './cli-f1.mjs';
import { ancorasNaCasca, resumoDaCopa } from './copa_resumo.mjs';
import { arvore, betula, emCartoes, Oficina, RNG, salgueiro, tilia } from './geometry.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const registroF1 = JSON.parse(fs.readFileSync(path.resolve(dir, '../../dados/flora_especies.json'), 'utf8'));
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

/** As arestas que não aparecem uma vez em cada sentido, fora as que estão na altura `boca`: buraco, dobra ou face virada. */
function arestasTortas(v, boca) {
  const P = Array.from({ length: v.length / 3 }, (_, i) => v.slice(i * 3, i * 3 + 3)), arestas = new Set(), tortas = [];
  for (let t = 0; t < P.length; t += 3) for (let k = 0; k < 3; k++) {
    const e = `${P[t + k]}|${P[t + (k + 1) % 3]}`;
    if (arestas.has(e)) tortas.push(e);
    arestas.add(e);
  }
  for (const e of arestas) { const [a, b] = e.split('|'); if (!arestas.has(`${b}|${a}`) && ![a, b].every(p => Number(p.split(',')[1]) === boca)) tortas.push(e); }
  return tortas;
}

test('o pé das árvores de verdade fecha sem dobra, e a boca fica por dentro da face plana do fuste', () => {
  const pe = Oficina.prototype.pe, feitos = [];
  Oficina.prototype.pe = function (...a) { const i0 = this.vertices.length; pe.apply(this, a); feitos.push([this.vertices.slice(i0).flat(), a[2]]); };
  try {
    for (const seed of [20261126, 20261227, 7, 1234]) {
      for (const faz of [arvore, tilia, betula, salgueiro]) faz(seed);
      generateF1(registroF1, seed);
    }
  } finally { Oficina.prototype.pe = pe; }
  assert.ok(feitos.length >= 4 * (4 + 10), `${feitos.length} pés`);
  for (const [i, [v, { eixo, raio, perde }]] of feitos.entries()) {
    const alto = Math.max(...v.filter((_, k) => k % 3 === 1)), f = alto / eixo[1][1], n = Math.min(eixo.length - 2, Math.floor(f)), c = [0, 2].map(q => eixo[n][q] + (eixo[n + 1][q] - eixo[n][q]) * (f - n));
    assert.deepEqual(arestasTortas(v, alto), [], `pé ${i}`);
    for (let k = 0; k < v.length; k += 3) if (v[k + 1] === alto) assert.ok(Math.hypot(v[k] - c[0], v[k + 2] - c[1]) < raio * (1 - perde * f) * Math.cos(Math.PI / 6), `boca do pé ${i}`);
  }
});

test('o pé é uma pele só: nasce por dentro da casca, abre em uma crista por raiz até a ponta dela e não tem aresta solta', () => {
  const o = new Oficina(), cor = [0.4, 0.3, 0.2], R = 0.24, longes = [0.7, 0.55, 0.9, 0.6];
  const raizes = longes.map((l, i) => [[0, 0.7, 0], [Math.cos(i * 1.57) * l, -0.1, Math.sin(i * 1.57) * l]]), eixo = [[0, 0, 0], [0.2, 1, 0], [0, 2, 0]];
  o.pe(raizes, 0.1, { eixo, raio: R, perde: 0.1 }, cor, [0.2, 0.15, 0.1]);
  const { v, c } = o.mesh(), P = Array.from({ length: v.length / 3 }, (_, i) => v.slice(i * 3, i * 3 + 3)), alto = Math.max(...P.map(p => p[1]));
  // Cada aresta é de dois triângulos, uma vez em cada sentido, menos as da boca de cima, que fica dentro do fuste.
  assert.deepEqual(arestasTortas(v, alto), []);
  const doFuste = p => Math.hypot(p[0] - 0.2 * Math.max(0, p[1]), p[2]);
  for (const p of P.filter(p => p[1] === alto)) assert.ok(doFuste(p) < R * (1 - 0.1 * alto), 'a boca fura a casca');
  for (const [, b] of raizes) assert.ok(P.some(p => Math.hypot(p[0] - b[0], p[2] - b[2]) < 0.1 && Math.abs(p[1] - b[1]) < 1e-3), 'a raiz chega à ponta');
  // A um palmo do chão (o que o capim deixa ver) a crista já abriu; no alto, ainda rente à casca.
  const abre = y => Math.max(...P.filter(p => Math.abs(p[1] - y) < 0.12).map(doFuste));
  assert.ok(abre(0.3) > 1.6 * R && abre(0.65) < 1.5 * R, `${abre(0.3)} ${abre(0.65)}`);
  assert.equal(o.segmentos.length, raizes.length);
  assert.ok(new Set(c).size > 12, 'a cor passa da do fuste à da ponta');
  // Na junta a pele nasce mais escura: inclinada, ela recebe mais céu que o fuste, e da mesma cor clarearia de repente.
  const igual = new Oficina(); igual.pe(raizes, 0.1, { eixo, raio: R, perde: 0.1 }, cor);
  const m = igual.mesh(), tom = (de, ate) => Math.max(...m.c.filter((_, i) => m.v[i * 3 + 1] >= de && m.v[i * 3 + 1] <= ate).map(h => parseInt(h.slice(1, 3), 16)));
  assert.ok(tom(alto, alto) < 0.85 * tom(-1, 0.2), `${tom(alto, alto)} ${tom(-1, 0.2)}`);
});

// T2b: a tília floresce nas pontas de galho (âncoras na casca do domo, no
// meta do asset) e a bétula não; o tronco da bétula é branco e fino.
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
