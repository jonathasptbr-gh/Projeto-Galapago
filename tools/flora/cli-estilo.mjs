#!/usr/bin/env node
// Estilo novo, gravado em web/public/data/flora_estilo.json: as copas de todas
// as árvores (F0 e F1) em cartões de folha com normais esféricas (E3) e as
// samambaias, rochas e o tronco caído refeitos com cor e normal por vértice
// (E4). Troncos de árvore e sub-bosque continuam os de flora.json e
// flora_f1.json, que este comando não toca (o estilo antigo fica idêntico).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARTAO, GERADORES_F2, SUAVE, emCartoes, rochaEstilo, samambaiaEstilo, troncoCaidoEstilo } from './geometry.mjs';
import { ARVORES, DEFAULT_SEED, generate } from './cli.mjs';
import { generateF1 } from './cli-f1.mjs';
import { atlasPng, empacotarT3 } from './t3_pack.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const REGISTRO = path.join(ROOT, 'dados/flora_especies.json');
export const PACK_ESTILO = path.join(ROOT, 'web/public/data/flora_estilo.json');
/** T3: a folhagem E (qualidades alta e média) e o atlas dela. */
export const PACK_T3 = path.join(ROOT, 'web/public/data/flora_t3.json');
export const ATLAS_T3 = path.join(ROOT, 'web/public/data/flora_t3_atlas.png');

/** E4: as malhas históricas sem gerador, nomes e sementes da oficina (`cli.mjs`). */
export function chaoEstilo(seed = DEFAULT_SEED) {
  const meshes = { Troncos_caidos: troncoCaidoEstilo(seed) };
  for (let i = 0; i < 3; i++) {
    meshes[`Samambaias_${i}`] = samambaiaEstilo(seed + i);
    meshes[`Rochas_${i}`] = rochaEstilo(seed + i);
  }
  return meshes;
}

/**
 * F2 (item 3): os arbustos e plantas de chão, `F2_<Especie>_0`, com as
 * âncoras de fruto à parte (vão em `meta.ancoras`, como as da F1).
 */
export function f2Estilo(seed = DEFAULT_SEED) {
  const meshes = {}, ancoras = {};
  for (const [nome, gerar] of Object.entries(GERADORES_F2)) {
    const { ancoras: pontos, ...malha } = gerar(seed);
    meshes[`F2_${nome}_0`] = malha;
    ancoras[`F2_${nome}_0`] = pontos;
  }
  return { meshes, ancoras };
}

/** Puro: copas em cartões (E3) e chão (E4), mesmas sementes e nomes dos assets do jogo. */
export function empacotarEstilo(registro) {
  const todas = emCartoes(() => {
    const meshes = {};
    for (const especie of ARVORES) Object.assign(meshes, generate(especie));
    Object.assign(meshes, generateF1(registro).meshes);
    return meshes;
  });
  const f2 = f2Estilo();
  const malhas = Object.fromEntries(Object.entries({ ...todas, ...chaoEstilo(), ...f2.meshes })
    .filter(([nome]) => !nome.startsWith('Troncos_') || nome === 'Troncos_caidos')
    .sort(([a], [b]) => a.localeCompare(b, 'en')));
  let triangulos = 0;
  for (const m of Object.values(malhas)) triangulos += m.tri;
  return {
    _leia: 'Malhas do estilo novo geradas por `node tools/flora/cli-estilo.mjs`: copas em cartões de folha com normais esféricas (E3); samambaias, rochas e tronco caído com cor e normal por vértice (E4); arbustos e plantas de chão F2_* (item 3), com as âncoras de fruto em meta.ancoras. Substituem as malhas de mesmo nome só no estilo novo. Não editar à mão.',
    meta: { origem: 'oficina F0 + F1 em cartões; samambaia, rocha e tronco caído (E4); arbustos e chão F2 (item 3)', cartao: CARTAO, suave: SUAVE, malhas: Object.keys(malhas).length, triangulos, ancoras: f2.ancoras },
    meshes: malhas,
  };
}

export function main() {
  const registro = JSON.parse(fs.readFileSync(REGISTRO, 'utf8'));
  const asset = empacotarEstilo(registro);
  const texto = `${JSON.stringify(asset)}\n`;
  fs.writeFileSync(PACK_ESTILO, texto);
  console.log(`flora_estilo.json: ${asset.meta.malhas} malhas, ${asset.meta.triangulos} triângulos, ${(texto.length / 1e6).toFixed(2)} MB`);
  const t3 = empacotarT3(registro);
  const textoT3 = `${JSON.stringify(t3)}\n`;
  fs.writeFileSync(PACK_T3, textoT3);
  const atlas = atlasPng();
  fs.writeFileSync(ATLAS_T3, atlas);
  console.log(`flora_t3.json: ${t3.meta.malhas} copas, ${t3.meta.triangulos} triângulos, ${(textoT3.length / 1e6).toFixed(2)} MB; atlas ${(atlas.length / 1e3).toFixed(0)} KB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
