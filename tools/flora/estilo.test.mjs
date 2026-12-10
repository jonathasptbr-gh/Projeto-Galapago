import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arvore, emCartoes } from './geometry.mjs';
import { empacotarEstilo, PACK_ESTILO } from './cli-estilo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ler = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('E3: flora_estilo.json é exatamente a saída da oficina em cartões', () => {
  const feito = empacotarEstilo(ler('dados/flora_especies.json'));
  assert.equal(`${JSON.stringify(feito)}\n`, fs.readFileSync(PACK_ESTILO, 'utf8'));
});

test('E3: uma copa em cartões para cada copa do jogo, com normais unitárias e no máximo 40% dos triângulos', () => {
  const estilo = ler('web/public/data/flora_estilo.json').meshes;
  const antigas = { ...ler('web/public/data/flora.json').meshes, ...ler('web/public/data/flora_f1.json').meshes };
  const copas = Object.keys(antigas).filter(n => n.startsWith('Folhas_')).sort();
  assert.deepEqual(Object.keys(estilo).sort(), copas);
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
