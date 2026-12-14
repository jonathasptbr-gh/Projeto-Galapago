#!/usr/bin/env node
// Oficina da flora: candidatas para revisão e, com --pack, as cinco árvores
// da flora detalhada (web/public/data/flora.json) regeneradas pela oficina.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { especies, hastesDoSubBosque, samambaia, sub_bosque, rocha, tronco, capim } from './geometry.mjs';
import { ancorasNaCasca, comCopasResumidas } from './copa_resumo.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const FROZEN = path.join(ROOT, 'web/public/data/flora.json');
/** As cinco árvores antigas, refeitas pela oficina (decisão do operador, 2026-12-04). */
export const ARVORES = Object.freeze(['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro']);
export const DEFAULT_SEED = 20261126;
const names = Object.freeze(['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro', 'samambaia', 'sub_bosque', 'rocha', 'tronco']);
const title = Object.freeze({ mata: 'Mata', tilia: 'Tilia', betula: 'Betula', arvoreta: 'Arvoreta', salgueiro: 'Salgueiro' });
const plural = Object.freeze({ samambaia: 'Samambaias', sub_bosque: 'Sub_bosque', rocha: 'Rochas', tronco: 'Troncos_caidos' });
const variants = Object.freeze({ mata: 2, tilia: 2, betula: 1, arvoreta: 1, salgueiro: 1, samambaia: 3, sub_bosque: 3, rocha: 3, tronco: 1 });

export function generate(species, seed = DEFAULT_SEED, variant = null) {
  if (!names.includes(species) && species !== 'capim') throw new Error(`espécie inválida: ${species}`);
  if (!Number.isSafeInteger(seed)) throw new Error('semente deve ser inteiro seguro');
  const count = variants[species] ?? 3;
  if (variant !== null && (!Number.isInteger(variant) || variant < 0 || variant >= count)) throw new Error(`variante inválida: ${variant}`);
  const meshes = {};
  for (const i of (variant === null ? Array.from({ length: count }, (_, j) => j) : [variant])) {
    if (title[species]) {
      const stem = title[species];
      const result = especies[stem](seed + i * 101);
      meshes[`Troncos_${stem}_${i}`] = result.madeira;
      meshes[`Folhas_${stem}_${i}`] = result.folhas;
      // Proxy is available separately for inspection; it is NOT in frozen flora.json.
    } else if (species === 'tronco') meshes.Troncos_caidos = tronco(seed);
    else meshes[`${plural[species] ?? 'Gramineas'}_${i}`] = { samambaia, sub_bosque, rocha, capim }[species](seed + i);
  }
  return Object.fromEntries(Object.entries(meshes).sort(([a], [b]) => a.localeCompare(b, 'en')));
}
export function bounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.v.length; i++) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis], mesh.v[i]);
    max[axis] = Math.max(max[axis], mesh.v[i]);
  }
  return { min, max };
}
const hash = a => createHash('sha256').update(JSON.stringify(a)).digest('hex');
export function compare(candidate, reference) {
  const report = {};
  for (const [name, mesh] of Object.entries(candidate)) {
    const frozen = reference.meshes[name];
    const b = bounds(mesh), fb = frozen && bounds(frozen);
    report[name] = {
      triangles: { candidate: mesh.tri, frozen: frozen?.tri ?? null },
      vertices: { candidate: mesh.c.length, frozen: frozen?.c.length ?? null },
      bbox: { candidate: b, frozen: fb ?? null },
      bboxDelta: fb ? { min: b.min.map((v, i) => +(v - fb.min[i]).toFixed(3)), max: b.max.map((v, i) => +(v - fb.max[i]).toFixed(3)) } : null,
      vertexSha256: { candidate: hash(mesh.v), frozen: frozen ? hash(frozen.v) : null },
      colorSha256: { candidate: hash(mesh.c), frozen: frozen ? hash(frozen.c) : null },
      palette: { candidate: [...new Set(mesh.c)].sort(), frozen: frozen ? [...new Set(frozen.c)].sort() : null },
    };
  }
  return report;
}
function svgSafe(hex) { return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#ff00ff'; }
function projection(mesh, view) {
  const triangles = [];
  for (let k = 0; k < mesh.c.length; k += 3) {
    const pts = [];
    let depth = 0;
    for (let j = 0; j < 3; j++) {
      const p = mesh.v.slice((k + j) * 3, (k + j) * 3 + 3);
      pts.push(view === 'side' ? [p[0], p[1]] : [p[0], p[2]]);
      depth += view === 'side' ? p[2] : p[1];
    }
    triangles.push({ pts, depth: depth / 3, fill: svgSafe(mesh.c[k]) });
  }
  // Painter order: depth increasing toward the top (+Y) or viewer (+Z).
  triangles.sort((a, b) => a.depth - b.depth);
  return triangles;
}
export function preview(name, candidate, frozen, referenceLabel = 'Congelada') {
  const panels = [{ mesh: candidate, view: 'side', label: 'Candidata · lateral' }, { mesh: frozen, view: 'side', label: `${referenceLabel} · lateral` },
    { mesh: candidate, view: 'top', label: 'Candidata · topo' }, { mesh: frozen, view: 'top', label: `${referenceLabel} · topo` }];
  const width = 620, height = 460, padding = 32;
  const cells = panels.map(({ mesh, view }) => projection(mesh, view));
  const extents = [0, 2].map(row => {
    const points = [...cells[row].flatMap(t => t.pts), ...cells[row + 1].flatMap(t => t.pts)];
    return { min: [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1]))], max: [Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))] };
  });
  const body = panels.map(({ label }, index) => {
    const x = (index % 2) * width, y = Math.floor(index / 2) * height;
    const bb = extents[Math.floor(index / 2)];
    const range = [Math.max(0.01, bb.max[0] - bb.min[0]), Math.max(0.01, bb.max[1] - bb.min[1])];
    const scale = Math.min((width - 2 * padding) / range[0], (height - 2 * padding - 32) / range[1]);
    const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
    const shapes = cells[index].map(t => {
      const pts = t.pts.map(p => `${((p[0] - cx) * scale + width / 2).toFixed(2)},${((cy - p[1]) * scale + height / 2 + 12).toFixed(2)}`).join(' ');
      return `<polygon points="${pts}" fill="${t.fill}"/>`;
    }).join('');
    return `<g transform="translate(${x},${y})"><rect width="${width}" height="${height}" fill="#e9f0e6"/><text x="16" y="26" font-size="18" font-family="sans-serif" fill="#1d2b24">${label}</text>${shapes}</g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="920" viewBox="0 0 1240 920"><title>${name.replace(/[<>&]/g, '')} · escala igual por vista</title>${body}</svg>\n`;
}
/** Serializa como o asset sempre foi: uma malha por linha. */
export function serializar(flora) {
  const nomes = Object.keys(flora.meshes);
  const linhas = ['{', `  "_leia": ${JSON.stringify(flora._leia)},`, `  "meta": ${JSON.stringify(flora.meta)},`, '  "meshes": {'];
  nomes.forEach((nome, i) => linhas.push(`    ${JSON.stringify(nome)}: ${JSON.stringify(flora.meshes[nome])}${i < nomes.length - 1 ? ',' : ''}`));
  linhas.push('  }', '}');
  return `${linhas.join('\n')}\n`;
}

/**
 * O asset com as cinco árvores da oficina; sub-bosque, samambaias, rochas e
 * troncos caídos continuam os da cena histórica. Puro: não lê nem grava disco.
 */
/** T2 (2026-12-14): a palmeira saiu do ecossistema temperado; o salgueiro entrou no lugar. */
const APOSENTADAS = Object.freeze(['Folhas_Palmeira_0', 'Troncos_Palmeira_0',
  // T2b (2026-12-14): a figueira e a emergente saíram; a tília e a bétula entraram.
  'Folhas_Figueira_0', 'Folhas_Figueira_1', 'Troncos_Figueira_0', 'Troncos_Figueira_1', 'Folhas_Emergente_0', 'Troncos_Emergente_0']);

/** T2b: as âncoras de flor das árvores da oficina que florescem (a tília), por nome `Tilia_0`. */
export function ancorasF0(seed = DEFAULT_SEED) {
  const out = {};
  for (const especie of ARVORES) {
    const stem = title[especie];
    for (let i = 0; i < variants[especie]; i++) {
      const feita = especies[stem](seed + i * 101);
      if (feita.ancoras?.length) out[`${stem}_${i}`] = feita.ancoras;
    }
  }
  return out;
}

export function empacotar(asset, seed = DEFAULT_SEED) {
  const meshes = { ...asset.meshes };
  for (const velha of APOSENTADAS) delete meshes[velha];
  for (const especie of ARVORES) Object.assign(meshes, generate(especie, seed));
  // V3b: as plantas do sub-bosque (cena histórica) ganham os grupos por haste,
  // com a geometria intacta (`hastesDoSubBosque`, refeito a cada pack).
  for (const nome of Object.keys(meshes)) {
    if (!nome.startsWith('Sub_bosque_')) continue;
    const { v, c, tri } = meshes[nome];
    meshes[nome] = hastesDoSubBosque({ v, c, tri });
  }
  // Fim das copas de reserva: a copa clássica vai como resumo, e as flores
  // da tília já na casca dela (`copa_resumo.mjs`).
  const ancoras = ancorasNaCasca(ancorasF0(seed), meshes);
  const ordenadas = Object.fromEntries(Object.entries(comCopasResumidas(meshes)).sort(([a], [b]) => a.localeCompare(b, 'en')));
  let vertices = 0, triangulos = 0;
  for (const m of Object.values(ordenadas)) { vertices += m.c.length; triangulos += m.tri; }
  return {
    _leia: 'Árvores (mata, tília, bétula, arvoreta, salgueiro) geradas por `node tools/flora/cli.mjs --pack`; sub-bosque (com os grupos por haste do V3b), samambaias, rochas e troncos caídos vêm da cena histórica. As copas Folhas_* vão só como resumo (tri, y0, y1): o jogo usa a copa T3 ou a do estilo; as âncoras da tília já estão na casca. Não editar à mão. Sem normais: o jogo recomputa.',
    meta: { fonte: 'oficina F0 (árvores) + cena histórica (resto)', mapa: 'NATUREZA', semente: seed, malhas: Object.keys(ordenadas).length, vertices, triangulos, ancoras },
    meshes: ordenadas,
  };
}

export function usage() {
  return `uso: node tools/flora/cli.mjs --species ${names.join('|')} [--variant N] [--seed N] [--out diretório]\n` +
    'Padrão: gera TODAS as variantes da espécie em tools/flora/candidates/<espécie>/.\n' +
    'Para cada malha grava candidata JSON, comparação JSON (hashes SHA-256, caixa e paleta), e lateral/topo SVG de igual escala.\n' +
    '--species all gera as 24 malhas; capim é extra sem referência. --out nunca aponta para o asset.\n' +
    'node tools/flora/cli.mjs --pack [--seed N] regrava as cinco árvores de web/public/data/flora.json.\n';
}
export function main(argv) {
  if (argv.includes('--help') || argv.length === 0) { console.log(usage()); return; }
  if (argv[0] === '--pack') {
    const seed = argv[1] === '--seed' ? Number(argv[2]) : DEFAULT_SEED;
    const flora = empacotar(JSON.parse(fs.readFileSync(FROZEN, 'utf8')), seed);
    fs.writeFileSync(FROZEN, serializar(flora));
    console.log(`flora.json: ${flora.meta.malhas} malhas, ${flora.meta.triangulos} triângulos (árvores da oficina, semente ${seed})`);
    return;
  }
  const opts = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--species', '--variant', '--seed', '--out'].includes(argv[i]) || !argv[i + 1]) throw new Error(`opção inválida: ${argv[i]}`);
    opts[argv[i].slice(2)] = argv[i + 1];
  }
  const selected = opts.species === 'all' ? names : [opts.species];
  if (selected.some(s => !names.includes(s) && s !== 'capim')) throw new Error(`espécie inválida: ${opts.species}`);
  if (selected.length > 1 && opts.variant !== undefined) throw new Error('--variant requer espécie individual');
  const seed = opts.seed === undefined ? DEFAULT_SEED : Number(opts.seed);
  const variant = opts.variant === undefined ? null : Number(opts.variant);
  const out = path.resolve(opts.out ?? path.join(DIR, 'candidates', opts.species));
  const frozenReal = fs.realpathSync(FROZEN);
  if (out === frozenReal || out.startsWith(`${frozenReal}${path.sep}`)) throw new Error('não sobrescrever flora.json congelado');
  if (fs.existsSync(out) && fs.statSync(out).isFile()) throw new Error('--out deve ser diretório, não arquivo');
  const reference = JSON.parse(fs.readFileSync(FROZEN, 'utf8'));
  const candidate = Object.fromEntries(selected.flatMap(s => Object.entries(generate(s, seed, variant))));
  if (Object.keys(candidate).length === 0) throw new Error('nenhuma malha gerada');
  const report = compare(candidate, reference);
  fs.mkdirSync(out, { recursive: true });
  for (const [name, mesh] of Object.entries(candidate)) {
    fs.writeFileSync(path.join(out, `${name}.json`), `${JSON.stringify(mesh)}\n`);
    if (reference.meshes[name]) fs.writeFileSync(path.join(out, `${name}.svg`), preview(name, mesh, reference.meshes[name]));
    console.log(`${name}: ${mesh.tri} tri (congelada ${report[name].triangles.frozen ?? 'sem par'})`);
  }
  // Prévia do organismo inteiro: madeira e folhas dividem o mesmo espaço.
  // Comparar só as copas separadas esconderia a silhueta real das cinco árvores.
  for (const [name, stem] of Object.entries(title)) {
    for (let i = 0; i < variants[name]; i++) {
      const wood = `Troncos_${stem}_${i}`, leaves = `Folhas_${stem}_${i}`;
      if (!candidate[wood] || !candidate[leaves] || !reference.meshes[wood] || !reference.meshes[leaves]) continue;
      const unite = (a, b) => ({ v: [...a.v, ...b.v], c: [...a.c, ...b.c] });
      const whole = `Arvore_${stem}_${i}`;
      fs.writeFileSync(path.join(out, `${whole}.svg`), preview(whole,
        unite(candidate[wood], candidate[leaves]),
        unite(reference.meshes[wood], reference.meshes[leaves])));
    }
  }
  fs.writeFileSync(path.join(out, 'comparacao.json'), `${JSON.stringify({ seed, species: selected, report }, null, 2)}\n`);
  console.log(`Candidatas e comparação: ${out}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
