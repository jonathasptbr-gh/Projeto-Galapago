import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Oficina, arvore, azevinhoEstilo, emCartoes, rochaEstilo } from './geometry.mjs';
import { bounds } from './cli.mjs';
import { empacotarEstilo, PACK_ESTILO } from './cli-estilo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('flora_estilo.json é exatamente a saída da oficina', () => {
  assert.equal(`${JSON.stringify(empacotarEstilo())}\n`, fs.readFileSync(PACK_ESTILO, 'utf8'));
});

test('o modo cartões não muda o sorteio nem vaza para fora de emCartoes', () => {
  const antes = arvore(20261126);
  const cartoes = emCartoes(() => arvore(20261126));
  assert.deepEqual(arvore(20261126), antes);
  assert.equal(antes.folhas.n, undefined);
  assert.deepEqual(cartoes.madeira, antes.madeira);
  assert.equal(cartoes.folhas.tri * 4, antes.folhas.tri);
});

test('samambaias, sub-bosque, rochas e tronco caído no lugar dos históricos, com normais unitárias, poucos triângulos e do mesmo tamanho', () => {
  const estilo = ler('web/public/data/flora_estilo.json').meshes;
  const historicas = ler('web/public/data/flora.json').meshes;
  const nomes = ['Rochas_0', 'Rochas_1', 'Rochas_2', 'Samambaias_0', 'Samambaias_1', 'Samambaias_2', 'Sub_bosque_0', 'Sub_bosque_1', 'Sub_bosque_2', 'Troncos_caidos'];
  assert.deepEqual(Object.keys(estilo).filter(n => !n.startsWith('Folhas_') && !n.startsWith('F2_')).sort(), nomes);
  for (const nome of nomes) {
    const m = estilo[nome], h = historicas[nome];
    assert.equal(m.n.length, m.v.length, nome);
    assert.equal(m.c.length * 3, m.v.length, nome);
    // A rocha ganha o anel do chanfro (56 contra 40), mas é rara no mapa; a folha larga é um arco de três trechos.
    assert.ok(m.tri <= (nome.startsWith('Sub_') ? 210 : Math.max(h.tri, 64)), `${nome}: ${m.tri} de ${h.tri}`);
    for (let i = 0; i < m.n.length; i += 3) {
      const l = Math.hypot(m.n[i], m.n[i + 1], m.n[i + 2]);
      assert.ok(Math.abs(l - 1) < 0.01, `${nome}: normal ${i / 3} com comprimento ${l}`);
    }
    // A escala do plano (sub-bosque em 0,2-1,3) foi medida nas históricas: a caixa fica perto.
    const a = bounds(m), b = bounds(h);
    for (let k = 0; k < 3; k++) {
      const ta = a.max[k] - a.min[k], tb = b.max[k] - b.min[k];
      assert.ok(ta > tb * 0.6 && ta < tb * 1.35, `${nome}: eixo ${k} com ${ta.toFixed(2)} contra ${tb.toFixed(2)}`);
    }
  }
});

test('a normal suave fica do lado de fora da face (a frente do triângulo é a que se vê)', () => {
  const m = rochaEstilo(20261126);
  for (let t = 0; t < m.c.length; t += 3) {
    const p = k => m.v.slice((t + k) * 3, (t + k) * 3 + 3), [a, b, c] = [p(0), p(1), p(2)];
    const ab = b.map((x, i) => x - a[i]), ac = c.map((x, i) => x - a[i]);
    // Convenção da oficina: horário visto de fora, então "fora" é ac × ab.
    const fora = [ac[1] * ab[2] - ac[2] * ab[1], ac[2] * ab[0] - ac[0] * ab[2], ac[0] * ab[1] - ac[1] * ab[0]];
    for (let k = 0; k < 3; k++) {
      const n = m.n.slice((t + k) * 3, (t + k) * 3 + 3);
      assert.ok(n[0] * fora[0] + n[1] * fora[1] + n[2] * fora[2] > 0, `triângulo ${t / 3}`);
    }
  }
});

const pontos = m => Array.from({ length: m.c.length }, (_, i) => m.v.slice(i * 3, i * 3 + 3));
/** Quantas vezes cada aresta aparece, pelo lugar das pontas. */
function arestas(vertices) {
  const usos = new Map(), nome = p => p.map(x => x.toFixed(5)).join();
  for (let t = 0; t < vertices.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const k = [nome(vertices[t + a]), nome(vertices[t + b])].sort().join('|');
    usos.set(k, (usos.get(k) ?? 0) + 1);
  }
  return [...usos.values()];
}

test('dois trechos seguidos do ramo dividem o anel, sem tampa no meio nem torção', () => {
  const lados = 6, a = [0, 0, 0], b = [0.1, 1, 0], c = [0.5, 1.8, 0.3], cor = [0.4, 0.3, 0.2];
  const o = new Oficina();
  o.ramo(a, b, 0.2, 0.15, cor, lados);
  o.ramo(b, c, 0.15, 0.05, cor, lados);
  // Dois tubos e uma tampa só, a da ponta; aberto, só o pé.
  assert.equal(o.vertices.length / 3, 2 * 2 * lados + lados);
  const usos = arestas(o.vertices);
  assert.equal(usos.filter(n => n === 1).length, lados);
  assert.ok(usos.every(n => n <= 2));
  assert.equal(o.vertices.length, o.cores.length);
  assert.equal(o.vertices.length, o.pend.length);
  // Cada canto do anel do alto fica do lado do canto de baixo: o trecho não gira sobre si.
  const eixo = o.fimDoRamo.raios.map((r, i) => r.reduce((s, x, k) => s + x * o.fimDoRamo.raios[(i + 1) % lados][k], 0));
  for (const x of eixo) assert.ok(Math.abs(x - Math.cos(2 * Math.PI / lados)) < 1e-6);
  for (let t = 2 * lados * 3; t < 4 * lados * 3; t += 3) {
    const alto = o.vertices.slice(t, t + 3).filter(p => p[1] > 1.5), baixo = o.vertices.slice(t, t + 3).filter(p => p[1] <= 1.5);
    for (const p of alto) for (const q of baixo) {
      const u = p.map((x, k) => (x - c[k]) / 0.05), v = q.map((x, k) => (x - b[k]) / 0.15);
      assert.ok(u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 0.3, 'canto torcido');
    }
  }
  // O que não continua o anterior (outra grossura ou outro lugar) fecha a ponta dele.
  for (const [de, r] of [[b, 0.1], [[0.3, 1, 0], 0.15]]) {
    const q = new Oficina();
    q.ramo(a, b, 0.2, 0.15, cor, lados);
    q.ramo(de, c, r, 0.05, cor, lados);
    assert.equal(q.vertices.length / 3, 2 * 3 * lados);
  }
});

test('o azevinho tem madeira do chão até perto do alto, e os frutos ficam na casca', () => {
  for (const semente of [1, 7, 42, 20261126, 99]) {
    const m = azevinhoEstilo(semente), p = pontos(m), alto = Math.max(...p.map(q => q[1]));
    // O tronco: triângulos sem folha, rente ao eixo.
    const trechos = [];
    for (let t = 0; t < p.length; t += 3) {
      const q = p.slice(t, t + 3);
      if (!m.fo[t] && q.every(([x, , z]) => Math.hypot(x, z) < 0.07)) trechos.push([Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[1]))]);
    }
    let chega = 0;
    for (const [de, ate] of trechos.sort((x, y) => x[0] - y[0])) if (de <= chega + 1e-6) chega = Math.max(chega, ate);
    assert.ok(chega > 0.8 * alto, `semente ${semente}: madeira até ${chega.toFixed(2)} de ${alto.toFixed(2)}`);
    assert.ok(m.ancoras.length >= 8);
    const folhas = p.filter((_, i) => m.fo[i]);
    for (const a of m.ancoras) {
      const az = Math.atan2(a[2], a[0]), r = Math.hypot(a[0], a[2]);
      const perto = Math.min(...folhas.map(q => Math.hypot(...q.map((x, k) => x - a[k]))));
      const casca = Math.max(...folhas.filter(q => Math.abs(q[1] - a[1]) < 0.2 && Math.cos(Math.atan2(q[2], q[0]) - az) > 0.94).map(q => Math.hypot(q[0], q[2])));
      assert.ok(perto < 0.2, `semente ${semente}: fruto a ${perto.toFixed(2)} da folha`);
      assert.ok(Math.abs(r - casca) < 0.2, `semente ${semente}: fruto a ${r.toFixed(2)} do eixo, casca a ${casca.toFixed(2)}`);
    }
  }
});
