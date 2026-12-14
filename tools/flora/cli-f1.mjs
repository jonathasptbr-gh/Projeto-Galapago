#!/usr/bin/env node
// Árvores F1: pranchas em candidates/f1 e, com --pack, o asset do jogo.
// Nunca altera a flora congelada (flora.json).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bounds, generate, preview } from './cli.mjs';
import { ancorasNaCasca, comCopasResumidas } from './copa_resumo.mjs';
import { gerarArvoreF1 } from './f1.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const REGISTRO = path.join(ROOT, 'dados/flora_especies.json');
const SAIDA = path.join(DIR, 'candidates/f1');
const PACK = path.join(ROOT, 'web/public/data/flora_f1.json');
const SEED = 20261126;
const ANCORAS = { latifolia: 'Mata', conifera: 'Betula' };
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const titulo = nome => nome[0].toUpperCase() + nome.slice(1);
const total = (a, b) => ({ v: [...a.v, ...b.v], c: [...a.c, ...b.c] });

export function generateF1(registro, seed = SEED, only = null) {
  if (!Number.isSafeInteger(seed)) throw new Error('semente inválida');
  const especies = registro?.especies;
  if (!especies || typeof especies !== 'object') throw new Error('registro F1 sem espécies');
  if (only && !Object.hasOwn(especies, only)) throw new Error(`espécie F1 inválida: ${only}`);
  const meshes = {}, anchors = {}, report = {};
  for (const [key, especie] of Object.entries(especies).filter(([key]) => !only || key === only)) {
    const { forma } = especie;
    if (!Number.isInteger(forma?.variantes) || forma.variantes < 2 || forma.variantes > 3 ||
        !Number.isInteger(forma.limite_triangulos) || forma.limite_triangulos <= 0) {
      throw new Error(`forma inválida em ${key}`);
    }
    for (let i = 0; i < forma.variantes; i++) {
      const prefix = `${titulo(key)}_${i}`;
      const feita = gerarArvoreF1(forma, seed + i * 101 + Object.keys(especies).indexOf(key) * 7919);
      const tri = feita.madeira.tri + feita.folhas.tri;
      if (tri > forma.limite_triangulos) throw new Error(`${prefix}: ${tri} tri excede ${forma.limite_triangulos}`);
      meshes[`Troncos_${prefix}`] = feita.madeira;
      meshes[`Folhas_${prefix}`] = feita.folhas;
      anchors[prefix] = feita.ancoras;
      report[prefix] = { triangulos: tri, teto: forma.limite_triangulos,
        caixa: bounds(total(feita.madeira, feita.folhas)), sha256: hash([feita.madeira, feita.folhas, feita.ancoras]) };
    }
  }
  return { meshes, anchors, report };
}

/**
 * O asset do jogo: lenho completo, copa clássica só como resumo e âncoras de
 * fruto já na casca dela (fim das copas de reserva, `copa_resumo.mjs`).
 */
export function empacotarF1(generated, seed = SEED) {
  return { meta: { origem: 'oficina F1', seed, ancoras: ancorasNaCasca(generated.anchors, generated.meshes) }, meshes: comCopasResumidas(generated.meshes) };
}

export function main(argv) {
  if (argv.includes('--help')) {
    console.log('uso: node tools/flora/cli-f1.mjs [--species nome] [--seed inteiro] [--pack] (saída somente em tools/flora/candidates/f1; --pack grava o asset do jogo web/public/data/flora_f1.json)');
    return;
  }
  const opts = {};
  const pack = argv.includes('--pack');
  const args = argv.filter(arg => arg !== '--pack');
  if (pack && argv.includes('--species')) throw new Error('--pack requer todas as espécies F1');
  for (let i = 0; i < args.length; i += 2) {
    if (!['--species', '--seed'].includes(args[i]) || !args[i + 1]) throw new Error(`opção inválida: ${args[i]}`);
    opts[args[i].slice(2)] = args[i + 1];
  }
  const registro = JSON.parse(fs.readFileSync(REGISTRO, 'utf8'));
  // A referência F0 sai da oficina (o asset leva só o resumo da copa).
  const reference = { meshes: { ...generate('mata', SEED, 0), ...generate('betula', SEED, 0) } };
  const seed = opts.seed === undefined ? SEED : Number(opts.seed);
  const generated = generateF1(registro, seed, opts.species ?? null);
  fs.mkdirSync(SAIDA, { recursive: true });
  for (const [prefix, points] of Object.entries(generated.anchors)) {
    const name = prefix.slice(0, prefix.lastIndexOf('_'));
    const kind = registro.especies[name.toLowerCase()].forma.arquetipo;
    const refer = ANCORAS[kind];
    const candidate = total(generated.meshes[`Troncos_${prefix}`], generated.meshes[`Folhas_${prefix}`]);
    const original = total(reference.meshes[`Troncos_${refer}_0`], reference.meshes[`Folhas_${refer}_0`]);
    fs.writeFileSync(path.join(SAIDA, `Arvore_${prefix}.svg`), preview(`Arvore_${prefix}`, candidate, original, `Referência ${refer} F0`));
    fs.writeFileSync(path.join(SAIDA, `Ancoras_${prefix}.json`), `${JSON.stringify(points)}\n`);
  }
  for (const [name, value] of Object.entries(generated.meshes)) {
    fs.writeFileSync(path.join(SAIDA, `${name}.json`), `${JSON.stringify(value)}\n`);
  }
  fs.writeFileSync(path.join(SAIDA, 'comparacao.json'), `${JSON.stringify({ seed, report: generated.report, referencias: ANCORAS }, null, 2)}\n`);
  if (pack) {
    fs.mkdirSync(path.dirname(PACK), { recursive: true });
    fs.writeFileSync(PACK, `${JSON.stringify(empacotarF1(generated, seed))}\n`);
    console.log(`Asset F1 do jogo em ${PACK}; flora.json congelado intacto.`);
  }
  console.log(`Candidatas F1 em ${SAIDA}: ${Object.keys(generated.anchors).length} árvores, todas sob seu teto de triângulos.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
