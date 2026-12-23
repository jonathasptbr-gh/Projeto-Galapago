// T3: o pacote da folhagem E — `web/public/data/flora_t3.bin`: as copas
// `Folhas_*` em ramos + billboards, os contornos e o atlas. Gerado junto com o
// estilo por `node tools/flora/cli-estilo.mjs`; quem lê é `web/src/flora_t3_bin.ts`.
import zlib from 'node:zlib';
import { emRamos } from './geometry.mjs';
import { ARVORES, generate } from './cli.mjs';
import { generateF1 } from './cli-f1.mjs';
import { generateFrias } from './frias.mjs';
import { contornosT3, copaT3, especieDaCopa, gerarAtlas, png } from './t3.mjs';

/**
 * As copas de todas as árvores (F0 e F1), mesmas sementes e nomes dos assets
 * do jogo; com `frias`, só as de abeto e pinheiro (GL3a), que vão no
 * `flora_frias.json` (o jogo ainda não as usa e não as baixa).
 */
export function copasT3(registro, { frias = false } = {}) {
  const todas = emRamos(() => {
    if (frias) return generateFrias(registro, undefined, { plantas: false }).meshes;
    const meshes = {};
    for (const especie of ARVORES) Object.assign(meshes, generate(especie));
    Object.assign(meshes, generateF1(registro).meshes);
    return meshes;
  });
  const copas = {};
  for (const nome of Object.keys(todas).filter(n => n.startsWith('Folhas_')).sort((a, b) => a.localeCompare(b, 'en'))) {
    const especie = especieDaCopa(nome);
    if (especie) copas[nome] = copaT3(todas[nome], especie);
    else console.warn(`t3: ${nome} fica fora do pacote (espécie fora do atlas ${frias ? 'frio' : 'do jogo'})`);
  }
  return copas;
}

/** As malhas e os contornos do pacote; `atlas`: o do jogo já gerado. */
export function empacotarT3(registro, atlas = gerarAtlas()) {
  const meshes = copasT3(registro);
  let triangulos = 0;
  for (const m of Object.values(meshes)) triangulos += m.tri;
  return {
    meta: { malhas: Object.keys(meshes).length, triangulos },
    // AC7b: o polígono ajustado de cada célula de ramo e de tufo e a grade do atlas (o jogo usa a grade: `copa_sombra_simples`).
    contornos: contornosT3(atlas),
    meshes,
  };
}

/** O pacote do jogo antes do gzip (o formato está em `web/src/flora_t3_bin.ts`). */
export function binarioT3({ contornos, meshes }, atlas) {
  const malhas = Object.entries(meshes);
  const paleta = [...new Set(malhas.flatMap(([, m]) => m.c))];
  const indice = new Map(paleta.map((c, i) => [c, i]));
  const cabecalho = Buffer.from(JSON.stringify({
    contornos,
    paleta,
    atlas: { largura: atlas.largura, altura: atlas.altura },
    malhas: malhas.map(([nome, m]) => ({ nome, vertices: m.c.length, ...(m.p ? { pendulo: true } : {}) })),
  }));
  const inicio = Buffer.alloc(8);
  inicio.write('T3B1', 'latin1');
  inicio.writeUInt32LE(cabecalho.length, 4);
  const partes = [inicio, cabecalho];
  const coluna = (valores) => {
    const n = valores.length, out = Buffer.alloc(n * 2);
    let antes = 0;
    valores.forEach((x, i) => {
      if (!Number.isInteger(x) || x < -32768 || x > 32767) throw new Error(`T3: ${x} não cabe em milésimos de 16 bits`);
      const d = x - antes;
      out[i] = d & 255;
      out[n + i] = (d >> 8) & 255;
      antes = x;
    });
    partes.push(out);
  };
  const milesimos = (x) => {
    const m = Math.round(x * 1000);
    if (m / 1000 !== x) throw new Error(`T3: ${x} tem mais de 3 casas`);
    return m;
  };
  coluna(malhas.flatMap(([, m]) => m.c.map((c) => indice.get(c))));
  for (const [attr, k] of [['v', 3], ['n', 3], ['uv', 2], ['b', 4], ['p', 3]]) {
    for (let j = 0; j < k; j++) coluna(malhas.flatMap(([, m]) => (m[attr] ?? []).filter((_, i) => i % k === j).map(milesimos)));
  }
  for (const canal of [0, 3]) partes.push(Buffer.from(atlas.rgba.filter((_, i) => i % 4 === canal)));
  return Buffer.concat(partes);
}

/** O arquivo publicado: o gzip vai dentro dele, porque o Pages não comprime `.bin`. */
export function comprimirT3(binario) { return zlib.gzipSync(binario, { level: 9 }); }

export function atlasPng(atlas = gerarAtlas()) { return png(atlas); }
