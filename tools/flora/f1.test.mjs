import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { generateF1 } from './cli-f1.mjs';
import { preview } from './cli.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const registro = JSON.parse(fs.readFileSync(path.resolve(dir, '../../dados/flora_especies.json'), 'utf8'));
const frozen = JSON.parse(fs.readFileSync(path.resolve(dir, '../../web/public/data/flora.json'), 'utf8'));
const nomes = Object.keys(registro.especies);
const generated = generateF1(registro);
const unificar = (a, b) => ({ v: [...a.v, ...b.v], c: [...a.c, ...b.c] });

test('F1: seis espécies, duas variantes pareadas, sementes repetíveis e sob o orçamento', () => {
  assert.equal(nomes.length, 6);
  assert.deepEqual(Object.keys(generated.anchors).length, 12);
  assert.deepEqual(generateF1(registro), generated);
  assert.notDeepEqual(generateF1(registro, 20261127), generated);
  for (const [chave, spec] of Object.entries(registro.especies)) {
    for (let i = 0; i < spec.forma.variantes; i++) {
      const prefix = `${chave[0].toUpperCase()}${chave.slice(1)}_${i}`;
      const madeira = generated.meshes[`Troncos_${prefix}`];
      const folhas = generated.meshes[`Folhas_${prefix}`];
      assert.ok(madeira && folhas, prefix);
      assert.equal(madeira.v.length, madeira.c.length * 3);
      assert.equal(folhas.v.length, folhas.c.length * 3);
      assert.ok(madeira.tri > 0 && folhas.tri > 0);
      assert.ok(generated.report[prefix].triangulos <= spec.forma.limite_triangulos);
      assert.ok(generated.anchors[prefix].length > 0);
      assert.notDeepEqual(generated.anchors[`${prefix.slice(0, -1)}0`], generated.anchors[`${prefix.slice(0, -1)}1`]);
    }
  }
});

test('F1: silhuetas e nichos não são cópias da flora anterior', () => {
  const carvalho = generated.meshes.Troncos_Carvalho_0;
  const pereira = generated.meshes.Folhas_Pereira_0;
  const conifera = generated.meshes.Folhas_Conifera_0;
  assert.notDeepEqual(carvalho.v, frozen.meshes.Troncos_Mata_0.v);
  assert.notDeepEqual(pereira.v, generated.meshes.Folhas_Macieira_0.v);
  assert.notDeepEqual(conifera.v, frozen.meshes.Folhas_Betula_0.v);
  assert.ok(registro.especies.carvalho.nicho.floresta > registro.especies.castanheiro.nicho.floresta);
  assert.equal(registro.especies.conifera.nicho.montanha, 1);
  // T2: a pereira herda o papel do butiá (margem e campo), mas é caduca.
  assert.ok(registro.especies.pereira.nicho.margem > 0);
  assert.equal(registro.especies.pereira.estacoes.folha, 'caduca');
  assert.equal(registro.especies.conifera.estacoes.folha, 'perene');
});

test('F1: pranchas trazem âncora F0 rotulada como referência, não como substituição', () => {
  const tree = unificar(generated.meshes.Troncos_Carvalho_0, generated.meshes.Folhas_Carvalho_0);
  const old = unificar(frozen.meshes.Troncos_Mata_0, frozen.meshes.Folhas_Mata_0);
  const svg = preview('Carvalho', tree, old, 'Referência Mata F0');
  assert.match(svg, /Candidata · lateral/);
  assert.match(svg, /Referência Mata F0 · topo/);
  assert.doesNotMatch(svg, /Congelada/);
  assert.equal(svg, preview('Carvalho', tree, old, 'Referência Mata F0'));
});

test('F1: valida entradas para não criar malhas invisíveis/fora do teto', () => {
  assert.throws(() => generateF1(registro, 1, 'inexistente'), /inválida/);
  const alterado = structuredClone(registro);
  alterado.especies.carvalho.forma.limite_triangulos = 1;
  assert.throws(() => generateF1(alterado, 1, 'carvalho'), /excede/);
  alterado.especies.carvalho.forma.altura = [-1, 0];
  assert.throws(() => generateF1(alterado, 1, 'carvalho'), /inválida/);
});

test('flora_f1.json é exatamente a saída do --pack (copa clássica como resumo, âncoras na casca)', async () => {
  const { empacotarF1, generateF1 } = await import('./cli-f1.mjs');
  const pack = JSON.parse(fs.readFileSync(path.resolve(dir, '../../web/public/data/flora_f1.json'), 'utf8'));
  assert.deepEqual(pack, JSON.parse(JSON.stringify(empacotarF1(generateF1(registro)))));
});
