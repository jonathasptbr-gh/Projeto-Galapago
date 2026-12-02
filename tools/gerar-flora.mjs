#!/usr/bin/env node
// Gera `web/public/data/flora.json` — o SUBCONJUNTO de flora da cena antiga.
//
// O jogo procedural em chunks não baixa a cena inteira: baixa só as malhas de
// flora (troncos, folhas, samambaias, sub-bosque, rochas e troncos caídos), sem
// as normais (o `makeGeometry` recomputa) e sem `mundo`/`batches`.
//
// A cena exportada do Godot (`web/public/data/cena.json`, 8 MB) saiu do
// repositório em 2026-12-02 com o mundo antigo (`?mundo=antigo`), por decisão
// do operador. O `flora.json` é agora o asset-fonte da flora detalhada; esta
// ferramenta só serve para regenerá-lo a partir da fonte recuperada do
// histórico do git (fora do repositório):
//
//   git show 4c17907:web/public/data/cena.json > ~/tmp/cena.json && node tools/gerar-flora.mjs ~/tmp/cena.json
//
// Reproduzível: mesma entrada, mesma saída (o texto `_leia`/`meta.fonte` fica
// como estava para a regeneração sair idêntica). Nada de data/hora no arquivo.
//
//   node tools/gerar-flora.mjs <entrada> [saída]   # saída padrão: web/public/data/flora.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRADA = process.argv[2];
const SAIDA = process.argv[3] ?? path.join(RAIZ, 'web/public/data/flora.json');

/** Malhas de flora que o planejamento (`flora_detalhada.ts`) sabe parear. */
export function malhasDeFlora(nomes) {
  const regras = [
    /^Troncos_(Mata|Figueira|Emergente|Arvoreta|Palmeira)_\d+$/,
    /^Folhas_(Mata|Figueira|Emergente|Arvoreta|Palmeira)_\d+$/,
    /^Samambaias_\d+$/,
    /^Sub_bosque_\d+$/,
    /^Rochas_\d+$/,
    /^Troncos_caidos$/,
  ];
  return nomes.filter((nome) => regras.some((r) => r.test(nome))).sort();
}

/** Arredonda para 3 casas e normaliza o -0 (senão o JSON muda à toa). */
function arredondar(valor) {
  const n = Math.round(valor * 1000) / 1000;
  return n === 0 ? 0 : n;
}

/** Malha exportada -> malha enxuta: `v` e `c` (sem `n` e sem `i`; `tri` é recalculado). */
export function enxugarMalha(malha) {
  if (!malha || !Array.isArray(malha.v) || !Array.isArray(malha.c)) {
    throw new Error('malha sem v/c');
  }
  if (malha.v.length !== malha.c.length * 3) {
    throw new Error(`v (${malha.v.length}) não casa com c (${malha.c.length})`);
  }
  if (malha.i && malha.i.length) throw new Error('malha indexada: o formato enxuto não tem i');
  const v = new Array(malha.v.length);
  for (let i = 0; i < malha.v.length; i++) v[i] = arredondar(malha.v[i]);
  return { v, c: malha.c.slice(), tri: malha.c.length / 3 };
}

export function montarFlora(cena) {
  const nomes = malhasDeFlora(Object.keys(cena.meshes ?? {}));
  if (!nomes.length) throw new Error('nenhuma malha de flora na cena');
  const meshes = {};
  let triangulos = 0;
  let vertices = 0;
  for (const nome of nomes) {
    const enxuta = enxugarMalha(cena.meshes[nome]);
    meshes[nome] = enxuta;
    triangulos += enxuta.tri;
    vertices += enxuta.c.length;
  }
  // O planejamento pareia tronco e copa pelo sufixo `_0/_1`; falhar aqui é
  // melhor que descobrir no jogo que falta metade de uma espécie.
  const faltando = [];
  for (const especie of ['Mata', 'Figueira', 'Emergente', 'Arvoreta', 'Palmeira']) {
    const troncos = nomes.filter((n) => n.startsWith(`Troncos_${especie}_`));
    const folhas = nomes.filter((n) => n.startsWith(`Folhas_${especie}_`));
    if (!troncos.length || !folhas.length) faltando.push(especie);
    for (const t of troncos) {
      const par = t.replace('Troncos_', 'Folhas_');
      if (!nomes.includes(par)) faltando.push(par);
    }
  }
  if (faltando.length) throw new Error(`pares tronco/copa faltando: ${faltando.join(', ')}`);
  return {
    _leia:
      'Gerado por tools/gerar-flora.mjs a partir de web/public/data/cena.json; ' +
      'não editar à mão. Sem normais: o jogo recomputa. Sem mundo/batches.',
    meta: {
      fonte: 'cena.json',
      mapa: cena.meta?.mapa ?? 'NATUREZA',
      fonte_gerado: cena.meta?.gerado ?? null,
      semente: cena.meta?.estatisticas?.semente ?? null,
      malhas: nomes.length,
      vertices,
      triangulos,
    },
    meshes,
  };
}

/** Uma malha por linha: o arquivo tem 2 MB e assim o diff mostra qual mudou. */
export function serializar(flora) {
  const linhas = ['{', `  "_leia": ${JSON.stringify(flora._leia)},`, `  "meta": ${JSON.stringify(flora.meta)},`, '  "meshes": {'];
  const nomes = Object.keys(flora.meshes);
  nomes.forEach((nome, i) => {
    const virgula = i + 1 < nomes.length ? ',' : '';
    linhas.push(`    ${JSON.stringify(nome)}: ${JSON.stringify(flora.meshes[nome])}${virgula}`);
  });
  linhas.push('  }', '}');
  return `${linhas.join('\n')}\n`;
}

function principal() {
  if (!ENTRADA) {
    console.error(
      'uso: node tools/gerar-flora.mjs <cena.json> [saída]\n' +
        'A cena exportada saiu do repositório em 2026-12-02; recupere-a do histórico:\n' +
        '  git show 4c17907:web/public/data/cena.json > ~/tmp/cena.json && node tools/gerar-flora.mjs ~/tmp/cena.json',
    );
    process.exitCode = 1;
    return;
  }
  const cena = JSON.parse(fs.readFileSync(ENTRADA, 'utf8'));
  const flora = montarFlora(cena);
  fs.mkdirSync(path.dirname(SAIDA), { recursive: true });
  fs.writeFileSync(SAIDA, serializar(flora));
  const bytes = fs.statSync(SAIDA).size;
  console.log(
    `flora.json: ${flora.meta.malhas} malhas · ${flora.meta.vertices} vértices · ` +
      `${flora.meta.triangulos} triângulos · ${(bytes / 1048576).toFixed(2)} MB`,
  );
  const familias = {};
  for (const [nome, malha] of Object.entries(flora.meshes)) {
    const familia = nome.replace(/_\d+$/, '');
    familias[familia] = (familias[familia] ?? 0) + malha.tri;
  }
  for (const [familia, tri] of Object.entries(familias)) console.log(`  ${familia.padEnd(22)} ${tri} tri`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
