// Famílias autorais da F1: usam as primitivas da oficina F0 sem tocar suas malhas.
// Os pontos de fruto são metadados separados da copa para calendário/colheita.
import { Oficina, RNG } from './geometry.mjs';

const TAU = Math.PI * 2;
const P = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => a.map((n, i) => n + b[i]);
const scale = (a, n) => a.map(v => v * n);
const lerp = (a, b, t) => add(scale(a, 1 - t), scale(b, t));
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const lighten = (color, f) => color.map(v => v + (1 - v) * f);
const mesh = (wood, leaves, fruit) => ({ madeira: wood.mesh(), folhas: leaves.mesh(wood.segmentos), ancoras: fruit });
const anchor = p => p.map(n => Math.round(n * 1000) / 1000);

function latifolia(spec, seed) {
  const r = new RNG(seed), madeira = new Oficina(), folhas = new Oficina(), ancoras = [];
  const bark = rgb('#695139'), leaf = rgb(spec.cor_folha);
  const h = r.range(...spec.altura), radius = spec.copa, count = spec.ramos;
  const trunkTop = h * (spec.arquetipo === 'latifolia' && h < 8 ? 0.43 : 0.52);
  const eixo = [P()];
  for (let i = 1; i <= 7; i++) {
    const t = i / 7, next = P(Math.sin(t * 2.4 + seed) * 0.10, trunkTop * t, Math.cos(t * 1.6 + seed) * 0.09);
    madeira.ramo(eixo[i - 1], next, 0.23 * (1 - 0.7 * (i - 1) / 7), 0.23 * (1 - 0.7 * i / 7), bark, 7);
    eixo.push(next);
  }
  const raizes = [0.7, 0.58, 0.67, 0.55, 0.64].map((l, i) => [P(0, 0.85, 0), P(Math.cos(i * TAU / 5) * l, 0.02, Math.sin(i * TAU / 5) * l)]);
  madeira.pe(raizes, 0.1, { eixo, raio: 0.23, perde: 0.1 }, bark);
  // O contorno da copa difere por espécie: copa baixa da macieira, leve da
  // cerejeira, maciça do carvalho, alta e aberta do castanheiro.
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963 + r.range(-0.15, 0.15);
    const startY = trunkTop * (0.55 + 0.43 * (i % 4) / 3);
    const begin = P(0, startY, 0);
    const reach = radius * r.range(0.65, 1);
    const mid = P(Math.cos(a) * reach * 0.4, h * 0.66 + r.range(-0.3, 0.3), Math.sin(a) * reach * 0.4);
    const tip = P(Math.cos(a) * reach, h * r.range(0.68, 0.97), Math.sin(a) * reach);
    madeira.ramo(begin, mid, 0.105, 0.052, bark, 5);
    madeira.ramo(mid, tip, 0.052, 0.014, bark, 5);
    for (let j = 0; j < 3; j++) {
      const direction = a + (j - 1) * 0.78;
      const start = lerp(begin, tip, 0.32 + j * 0.22);
      const end = add(start, P(Math.cos(direction) * 0.7, 0.15 + r.range(0, 0.35), Math.sin(direction) * 0.7));
      madeira.ramo(start, end, 0.025, 0.004, bark, 4);
      if (j === 1) ancoras.push(anchor(end));
      const tufo = folhas.vertices.length;
      for (let k = 0; k < FOLHAS_RAMINHO; k++) {
        const base = lerp(start, end, 0.08 + 0.89 * k / FOLHAS_RAMINHO);
        const phi = direction + (k % 2 ? 1 : -1) * r.range(0.4, 1.7);
        const length = r.range(0.39, 0.69);
        const endLeaf = add(base, P(Math.cos(phi) * length, r.range(-0.21, 0.21), Math.sin(phi) * length));
        folhas.folha(base, endLeaf, length * 0.42, lighten(leaf, r.range(0, 0.13)), 0.045);
      }
      folhas.agrupar(tufo);
    }
    // T2: tufo no meio do galho, dentro da copa — sem ele o galho nu sai do
    // tronco em funil e a folha fica só na borda.
    const dentro = add(lerp(begin, mid, 0.8), P(0, 0.25, 0));
    tufoDeCopa(folhas, r, dentro, 0.55, FOLHAS_DENTRO, leaf);
  }
  // T2: o miolo e o topo da copa fecham o domo (as folhas que saíram dos
  // raminhos de fora; o total de triângulos não muda).
  const sobra = count * (3 * (24 - FOLHAS_RAMINHO) - FOLHAS_DENTRO);
  const topo = Math.max(1, Math.round(sobra / 40));
  for (let i = 0; i < topo; i++) {
    const a = i * 2.399963 + r.range(-0.3, 0.3), rr = radius * (i === 0 ? 0.08 : r.range(0.25, 0.45));
    const centro = P(Math.cos(a) * rr, h * r.range(0.74, 0.84), Math.sin(a) * rr);
    tufoDeCopa(folhas, r, centro, 0.75, Math.floor(sobra / topo) + (i < sobra % topo ? 1 : 0), leaf);
  }
  return mesh(madeira, folhas, ancoras);
}

const FOLHAS_RAMINHO = 16;
const FOLHAS_DENTRO = 16;

/** Tufo esférico de folhas em volta de `centro`, ponta para fora e um pouco para baixo. */
function tufoDeCopa(folhas, r, centro, raio, n, leaf) {
  const tufo = folhas.vertices.length;
  for (let k = 0; k < n; k++) {
    const ang = TAU * k / n + r.range(-0.35, 0.35), alt = r.range(-0.6, 0.9);
    const s = Math.sqrt(1 - alt * alt), dir = P(Math.cos(ang) * s, alt, Math.sin(ang) * s);
    const base = add(centro, scale(dir, raio * r.range(0.2, 0.75)));
    const length = r.range(0.39, 0.69);
    const endLeaf = add(base, scale(add(dir, P(0, -0.25, 0)), length));
    folhas.folha(base, endLeaf, length * 0.42, lighten(leaf, r.range(0, 0.13)), 0.045);
  }
  folhas.agrupar(tufo);
}

function conifera(spec, seed) {
  const r = new RNG(seed), madeira = new Oficina(), folhas = new Oficina(), ancoras = [];
  const bark = rgb('#665746'), leaf = rgb(spec.cor_folha), h = r.range(...spec.altura);
  let prev = P();
  for (let i = 1; i <= 9; i++) {
    const t = i / 9, next = P(Math.sin(seed + t * 4) * 0.07, h * t, Math.cos(seed + t * 3) * 0.06);
    madeira.ramo(prev, next, 0.19 * (1 - 0.9 * (i - 1) / 9), 0.19 * (1 - 0.9 * i / 9), bark, 7);
    prev = next;
  }
  for (let level = 0; level < spec.ramos; level++) {
    const t = level / spec.ramos, y = h * (0.17 + 0.72 * t), length = spec.copa * (1 - 0.78 * t);
    for (let i = 0; i < 7; i++) {
      const a = TAU * (i + 0.5 * (level % 2)) / 7 + r.range(-0.13, 0.13);
      const inner = P(Math.cos(a) * length * 0.48, y - 0.13, Math.sin(a) * length * 0.48);
      const tip = P(Math.cos(a) * length, y + 0.10, Math.sin(a) * length);
      madeira.ramo(P(0, y, 0), inner, 0.065 * (1 - 0.55 * t), 0.024, bark, 4);
      madeira.ramo(inner, tip, 0.024, 0.004, bark, 4);
      if (i === 0 && level > 2) ancoras.push(anchor(tip));
      const tufo = folhas.vertices.length;
      for (let k = 0; k < 3; k++) {
        const base = lerp(P(0, y, 0), tip, (k + 0.55) / 3), off = 0.37 * (1 - 0.55 * t);
        for (const side of [-1, 1]) {
          const end = add(base, P(-Math.sin(a) * off * side, r.range(-0.24, -0.04), Math.cos(a) * off * side));
          folhas.folha(base, end, 0.16, lighten(leaf, r.range(0, 0.10)), 0.02);
          // Abanador vertical: a fronde não desaparece quando vista de lado.
          folhas.tri(base, add(base, P(0, -0.72 * (1 - 0.45 * t), 0)), end, leaf);
        }
      }
      folhas.agrupar(tufo);
    }
  }
  return mesh(madeira, folhas, ancoras);
}


export function gerarArvoreF1(spec, seed) {
  if (!Number.isSafeInteger(seed)) throw new Error('semente inválida');
  if (!spec || !Array.isArray(spec.altura) || spec.altura.length !== 2 ||
      !spec.altura.every(Number.isFinite) || spec.altura[0] <= 0 || spec.altura[0] > spec.altura[1] ||
      !Number.isInteger(spec.ramos) || spec.ramos < 3 || spec.ramos > 16 ||
      !Number.isFinite(spec.copa) || spec.copa <= 0 || !/^#[0-9a-fA-F]{6}$/.test(spec.cor_folha)) {
    throw new Error('forma de árvore F1 inválida');
  }
  if (spec.arquetipo === 'latifolia') return latifolia(spec, seed);
  if (spec.arquetipo === 'conifera') return conifera(spec, seed);
  throw new Error(`arquétipo F1 desconhecido: ${spec.arquetipo}`);
}
