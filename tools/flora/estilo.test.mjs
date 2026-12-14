import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arvore, emCartoes, rochaEstilo } from './geometry.mjs';
import { ARVORES, bounds, generate } from './cli.mjs';
import { generateF1 } from './cli-f1.mjs';
import { empacotarCopasEstilo, empacotarEstilo, PACK_COPAS_ESTILO, PACK_ESTILO } from './cli-estilo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('E3: flora_estilo.json e flora_estilo_copas.json são exatamente a saída da oficina em cartões', () => {
  const registro = ler('dados/flora_especies.json');
  assert.equal(`${JSON.stringify(empacotarEstilo(registro))}\n`, fs.readFileSync(PACK_ESTILO, 'utf8'));
  assert.equal(`${JSON.stringify(empacotarCopasEstilo(registro))}\n`, fs.readFileSync(PACK_COPAS_ESTILO, 'utf8'));
});

test('E3: uma copa em cartões para cada copa do jogo, com normais unitárias e no máximo 40% dos triângulos', () => {
  // Fim das copas de reserva: as copas em cartões têm arquivo próprio; a copa
  // clássica, completa, vem da oficina (o asset do jogo leva só o resumo).
  const estilo = ler('web/public/data/flora_estilo_copas.json').meshes;
  const antigas = { ...ler('web/public/data/flora.json').meshes, ...ler('web/public/data/flora_f1.json').meshes };
  for (const especie of ARVORES) Object.assign(antigas, generate(especie));
  Object.assign(antigas, generateF1(ler('dados/flora_especies.json')).meshes);
  const copas = Object.keys(antigas).filter(n => n.startsWith('Folhas_')).sort();
  assert.deepEqual(Object.keys(estilo).filter(n => n.startsWith('Folhas_')).sort(), copas);
  for (const nome of copas) {
    const m = estilo[nome];
    assert.equal(m.n.length, m.v.length, nome);
    assert.ok(m.tri <= antigas[nome].tri * 0.4, // conífera: o abanador vertical fica
       `${nome}: ${m.tri} de ${antigas[nome].tri}`);
    for (let i = 0; i < m.n.length; i += 3) {
      const l = Math.hypot(m.n[i], m.n[i + 1], m.n[i + 2]);
      assert.ok(Math.abs(l - 1) < 0.01, `${nome}: normal ${i / 3} com comprimento ${l}`);
    }
  }
});

test('E3: o modo cartões não muda o sorteio nem vaza para fora de emCartoes', () => {
  const antes = arvore(20261126);
  const cartoes = emCartoes(() => arvore(20261126));
  assert.deepEqual(arvore(20261126), antes);
  assert.equal(antes.folhas.n, undefined);
  assert.deepEqual(cartoes.madeira, antes.madeira);
  assert.equal(cartoes.folhas.tri * 4, antes.folhas.tri);
});

test('E4: samambaias, rochas e tronco caído no lugar dos históricos, com normais unitárias, poucos triângulos e do mesmo tamanho', () => {
  const estilo = ler('web/public/data/flora_estilo.json').meshes;
  const historicas = ler('web/public/data/flora.json').meshes;
  const nomes = ['Rochas_0', 'Rochas_1', 'Rochas_2', 'Samambaias_0', 'Samambaias_1', 'Samambaias_2', 'Troncos_caidos'];
  assert.deepEqual(Object.keys(estilo).filter(n => !n.startsWith('Folhas_') && !n.startsWith('F2_')).sort(), nomes);
  for (const nome of nomes) {
    const m = estilo[nome], h = historicas[nome];
    assert.equal(m.n.length, m.v.length, nome);
    assert.equal(m.c.length * 3, m.v.length, nome);
    // A rocha ganha o anel do chanfro (56 contra 40), mas é rara no mapa.
    assert.ok(m.tri <= Math.max(h.tri, 64), `${nome}: ${m.tri} de ${h.tri}`);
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

test('E4: a normal suave fica do lado de fora da face (a frente do triângulo é a que se vê)', () => {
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
