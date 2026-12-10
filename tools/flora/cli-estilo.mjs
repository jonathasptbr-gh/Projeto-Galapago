#!/usr/bin/env node
// Estilo novo (E3): as copas de todas as árvores (F0 e F1) em cartões de folha
// com normais esféricas, gravadas em web/public/data/flora_estilo.json. Só as
// malhas `Folhas_*`: troncos e o resto da flora continuam os de flora.json e
// flora_f1.json, que este comando não toca (o estilo antigo fica idêntico).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARTAO, emCartoes } from './geometry.mjs';
import { ARVORES, generate } from './cli.mjs';
import { generateF1 } from './cli-f1.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const REGISTRO = path.join(ROOT, 'dados/flora_especies.json');
export const PACK_ESTILO = path.join(ROOT, 'web/public/data/flora_estilo.json');

/** Puro: as copas em cartões, mesmas sementes e nomes dos assets do jogo. */
export function empacotarEstilo(registro) {
  const todas = emCartoes(() => {
    const meshes = {};
    for (const especie of ARVORES) Object.assign(meshes, generate(especie));
    Object.assign(meshes, generateF1(registro).meshes);
    return meshes;
  });
  const folhas = Object.fromEntries(Object.entries(todas)
    .filter(([nome]) => nome.startsWith('Folhas_'))
    .sort(([a], [b]) => a.localeCompare(b, 'en')));
  let triangulos = 0;
  for (const m of Object.values(folhas)) triangulos += m.tri;
  return {
    _leia: 'Copas do estilo novo (E3) geradas por `node tools/flora/cli-estilo.mjs`: cartões de folha com normais esféricas (`n`). Substituem as malhas de mesmo nome só no estilo novo. Não editar à mão.',
    meta: { origem: 'oficina F0 + F1 em cartões', cartao: CARTAO, malhas: Object.keys(folhas).length, triangulos },
    meshes: folhas,
  };
}

export function main() {
  const asset = empacotarEstilo(JSON.parse(fs.readFileSync(REGISTRO, 'utf8')));
  const texto = `${JSON.stringify(asset)}\n`;
  fs.writeFileSync(PACK_ESTILO, texto);
  console.log(`flora_estilo.json: ${asset.meta.malhas} copas, ${asset.meta.triangulos} triângulos, ${(texto.length / 1e6).toFixed(2)} MB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
