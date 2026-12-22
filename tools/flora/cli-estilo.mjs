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
import { atlasPng, copasT3, empacotarT3 } from './t3_pack.mjs';
import { SEMENTE_FRIAS, generateFrias } from './frias.mjs';
import { ATLAS_FRIAS, gerarAtlas, noAtlasFrio } from './t3.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const REGISTRO = path.join(ROOT, 'dados/flora_especies.json');
export const PACK_ESTILO = path.join(ROOT, 'web/public/data/flora_estilo.json');
/** As copas em cartões (E3): a copa da qualidade baixa. */
export const PACK_COPAS_ESTILO = path.join(ROOT, 'web/public/data/flora_estilo_copas.json');
/** T3: a folhagem E (qualidades alta e média) e o atlas dela. */
export const PACK_T3 = path.join(ROOT, 'web/public/data/flora_t3.json');
export const ATLAS_T3 = path.join(ROOT, 'web/public/data/flora_t3_atlas.png');
/**
 * GL3a: as espécies frias. Fica fora de `web/public` (o service worker
 * pré-carrega dali tudo o que não é sob demanda) até o GL3 pôr as espécies no mapa e levar o pacote
 * para `web/public/data`.
 */
export const PACK_FRIAS = path.join(DIR, 'flora_frias.json');
/** GL3a: o atlas das agulhas de abeto e pinheiro (o do jogo não muda). */
export const ATLAS_FRIAS_PNG = path.join(DIR, 'flora_frias_atlas.png');
export function atlasFriasPng(atlas) { return noAtlasFrio(() => atlasPng(atlas)); }

/**
 * GL3a: lenho e copa clássica de abeto e pinheiro (como o `flora_f1.json`), as
 * plantas baixas `Frio_*` (cartões e normais, como as F2) e as rochas com
 * líquen; e as copas em cartões (`estilo`) e em ramos (`t3`, no atlas próprio `flora_frias_atlas.png`).
 */
export function empacotarFrias(registro) {
  const { meshes, ancoras, report } = generateFrias(registro);
  const ordem = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, 'en')));
  const malhas = ordem(meshes);
  const estilo = ordem(Object.fromEntries(Object.entries(emCartoes(() => generateFrias(registro, undefined, { plantas: false }).meshes)).filter(([n]) => n.startsWith('Folhas_'))));
  const t3 = noAtlasFrio(() => copasT3(registro, { frias: true }));
  let triangulos = 0;
  for (const m of Object.values(malhas)) triangulos += m.tri;
  for (const [nome, m] of [...Object.entries(estilo), ...Object.entries(t3)]) {
    const k = nome.replace(/^Folhas_/, '');
    report[k] = { ...report[k], [m.b ? 'copa_t3' : 'copa_estilo']: m.tri };
  }
  return {
    _leia: 'Espécies frias do GL3a geradas por `node tools/flora/cli-estilo.mjs` (tools/flora/frias.mjs): Troncos_/Folhas_ de abeto e pinheiro em meshes (como flora_f1.json), as copas deles em cartões em estilo (E3) e em ramos e billboards em t3 (uv no flora_frias_atlas.png, o atlas das agulhas, mesmo leiaute do flora_t3_atlas.png), plantas baixas Frio_* e rochas com líquen; âncoras (pinhas, amentos) em meta.ancoras. Dados em dados/flora_especies.json (frias). O jogo ainda não carrega este arquivo (GL3). Não editar à mão.',
    meta: { origem: 'oficina GL3a (tools/flora/frias.mjs)', semente: SEMENTE_FRIAS, atlas: { arquivo: 'flora_frias_atlas.png', largura: ATLAS_FRIAS.largura, altura: ATLAS_FRIAS.altura, ganho: ATLAS_FRIAS.ganho }, malhas: Object.keys(malhas).length, triangulos, ancoras, custo: report },
    meshes: malhas,
    estilo,
    t3,
  };
}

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

/** Puro: todas as malhas do estilo — copas em cartões (E3), chão (E4) e F2. */
export function malhasDoEstilo(registro) {
  const todas = emCartoes(() => {
    const meshes = {};
    for (const especie of ARVORES) Object.assign(meshes, generate(especie));
    Object.assign(meshes, generateF1(registro).meshes);
    return meshes;
  });
  const f2 = f2Estilo();
  return Object.fromEntries(Object.entries({ ...todas, ...chaoEstilo(), ...f2.meshes })
    .filter(([nome]) => !nome.startsWith('Troncos_') || nome === 'Troncos_caidos')
    .sort(([a], [b]) => a.localeCompare(b, 'en')));
}

/**
 * Fim das copas de reserva (2026-12-14): as copas em cartões vão num arquivo
 * à parte (`flora_estilo_copas.json`), que só a qualidade baixa baixa; a alta
 * e a média usam a copa T3. Aqui fica o resto do estilo (chão E4 e F2).
 */
export function empacotarEstilo(registro, todas = malhasDoEstilo(registro)) {
  const f2 = f2Estilo();
  const malhas = Object.fromEntries(Object.entries(todas).filter(([nome]) => !nome.startsWith('Folhas_')));
  let triangulos = 0;
  for (const m of Object.values(malhas)) triangulos += m.tri;
  return {
    _leia: 'Malhas do estilo novo geradas por `node tools/flora/cli-estilo.mjs`: samambaias, rochas e tronco caído com cor e normal por vértice (E4); arbustos e plantas de chão F2_* (item 3), com as âncoras de fruto em meta.ancoras. Substituem as malhas de mesmo nome só no estilo novo. Não editar à mão.',
    meta: { origem: 'oficina: samambaia, rocha e tronco caído (E4); arbustos e chão F2 (item 3); as copas em cartões estão em flora_estilo_copas.json', malhas: Object.keys(malhas).length, triangulos, ancoras: f2.ancoras },
    meshes: malhas,
  };
}

/** As copas em cartões (E3) das árvores F0 e F1: só a qualidade baixa as usa. */
export function empacotarCopasEstilo(registro, todas = malhasDoEstilo(registro)) {
  const malhas = Object.fromEntries(Object.entries(todas).filter(([nome]) => nome.startsWith('Folhas_')));
  let triangulos = 0;
  for (const m of Object.values(malhas)) triangulos += m.tri;
  return {
    _leia: 'Copas em cartões de folha com normais esféricas (E3) das árvores F0 e F1, geradas por `node tools/flora/cli-estilo.mjs`: a copa da qualidade baixa (a alta e a média usam flora_t3.json). Não editar à mão.',
    meta: { origem: 'oficina F0 + F1 em cartões', cartao: CARTAO, suave: SUAVE, malhas: Object.keys(malhas).length, triangulos },
    meshes: malhas,
  };
}

export function main() {
  const registro = JSON.parse(fs.readFileSync(REGISTRO, 'utf8'));
  const todas = malhasDoEstilo(registro);
  const asset = empacotarEstilo(registro, todas);
  const texto = `${JSON.stringify(asset)}\n`;
  fs.writeFileSync(PACK_ESTILO, texto);
  const copas = empacotarCopasEstilo(registro, todas);
  const textoCopas = `${JSON.stringify(copas)}\n`;
  fs.writeFileSync(PACK_COPAS_ESTILO, textoCopas);
  console.log(`flora_estilo_copas.json: ${copas.meta.malhas} copas, ${copas.meta.triangulos} triângulos, ${(textoCopas.length / 1e6).toFixed(2)} MB`);
  console.log(`flora_estilo.json: ${asset.meta.malhas} malhas, ${asset.meta.triangulos} triângulos, ${(texto.length / 1e6).toFixed(2)} MB`);
  const atlasT3 = gerarAtlas();
  const t3 = empacotarT3(registro, atlasT3);
  const textoT3 = `${JSON.stringify(t3)}\n`;
  fs.writeFileSync(PACK_T3, textoT3);
  const atlas = atlasPng(atlasT3);
  fs.writeFileSync(ATLAS_T3, atlas);
  const frias = empacotarFrias(registro);
  const textoFrias = `${JSON.stringify(frias)}\n`;
  fs.writeFileSync(PACK_FRIAS, textoFrias);
  fs.writeFileSync(ATLAS_FRIAS_PNG, atlasFriasPng());
  console.log(`flora_frias.json: ${frias.meta.malhas} malhas, ${frias.meta.triangulos} triângulos, ${(textoFrias.length / 1e6).toFixed(2)} MB`);
  console.log(`flora_t3.json: ${t3.meta.malhas} copas, ${t3.meta.triangulos} triângulos, ${(textoT3.length / 1e6).toFixed(2)} MB; atlas ${(atlas.length / 1e3).toFixed(0)} KB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Sem opções: qualquer argumento é engano, e o comando regrava seis arquivos versionados.
  if (process.argv.length > 2) {
    console.error(`cli-estilo: argumento desconhecido: ${process.argv.slice(2).join(' ')} (não tem opções: regrava os pacotes do estilo, da T3 e das frias)`);
    process.exit(2);
  }
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
