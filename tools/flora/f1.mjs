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
const mesh = (wood, leaves, fruit) => ({ madeira: wood.mesh(), folhas: leaves.mesh(), ancoras: fruit });
const anchor = p => p.map(n => Math.round(n * 1000) / 1000);

function latifolia(spec, seed) {
  const r = new RNG(seed), madeira = new Oficina(), folhas = new Oficina(), ancoras = [];
  const bark = rgb('#695139'), leaf = rgb(spec.cor_folha);
  const h = r.range(...spec.altura), radius = spec.copa, count = spec.ramos;
  const trunkTop = h * (spec.arquetipo === 'latifolia' && h < 8 ? 0.43 : 0.52);
  let prev = P();
  for (let i = 1; i <= 7; i++) {
    const t = i / 7, next = P(Math.sin(t * 2.4 + seed) * 0.10, trunkTop * t, Math.cos(t * 1.6 + seed) * 0.09);
    madeira.ramo(prev, next, 0.23 * (1 - 0.7 * (i - 1) / 7), 0.23 * (1 - 0.7 * i / 7), bark, 7);
    prev = next;
  }
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    madeira.ramo(P(0, 0.85, 0), P(Math.cos(a) * 0.7, 0.02, Math.sin(a) * 0.7), 0.12, 0.014, bark, 5);
  }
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
      for (let k = 0; k < 24; k++) {
        const base = lerp(start, end, 0.08 + 0.89 * k / 24);
        const phi = direction + (k % 2 ? 1 : -1) * r.range(0.4, 1.7);
        const length = r.range(0.39, 0.69);
        const endLeaf = add(base, P(Math.cos(phi) * length, r.range(-0.21, 0.21), Math.sin(phi) * length));
        folhas.folha(base, endLeaf, length * 0.42, lighten(leaf, r.range(0, 0.13)), 0.045);
      }
      folhas.agrupar(tufo);
    }
  }
  return mesh(madeira, folhas, ancoras);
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

function palma(spec, seed) {
  const r = new RNG(seed), madeira = new Oficina(), folhas = new Oficina(), ancoras = [];
  const bark = rgb('#796447'), leaf = rgb(spec.cor_folha), h = r.range(...spec.altura);
  let prev = P();
  for (let i = 1; i <= 9; i++) {
    const t = i / 9, next = P(Math.sin(t * 2.2 + seed) * 0.18, h * t, Math.cos(t * 2 + seed) * 0.13);
    madeira.ramo(prev, next, 0.14 * (1 - 0.50 * (i - 1) / 9), 0.14 * (1 - 0.50 * i / 9), bark, 7);
    prev = next;
  }
  const top = prev;
  for (let i = 0; i < spec.ramos; i++) {
    const a = TAU * i / spec.ramos + r.range(-0.1, 0.1), length = spec.copa * r.range(0.83, 1.13);
    let last = top;
    const tufo = folhas.vertices.length;
    for (let k = 1; k <= 12; k++) {
      const t = k / 12;
      const next = add(top, P(Math.cos(a) * length * t, 0.6 * Math.sin(t * Math.PI) - 1.25 * t * t, Math.sin(a) * length * t));
      madeira.ramo(last, next, 0.024 * (1 - t * 0.6), 0.012 * (1 - t * 0.5), bark, 3);
      for (const side of [-1, 1]) {
        const opening = 0.62 * Math.sin(t * Math.PI) + 0.08;
        const tip = add(next, P(-Math.sin(a) * side * opening, -opening * 0.42, Math.cos(a) * side * opening));
        folhas.folha(next, tip, opening * 0.22 + 0.035, lighten(leaf, r.range(0, 0.12)), 0.012);
      }
      last = next;
    }
    folhas.agrupar(tufo);
  }
  // Cachos pertencem à camada de fruto, e não ficam pintados na copa perene.
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4;
    ancoras.push(anchor(add(top, P(Math.cos(a) * 0.28, -0.55, Math.sin(a) * 0.28))));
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
  if (spec.arquetipo === 'palma') return palma(spec, seed);
  throw new Error(`arquétipo F1 desconhecido: ${spec.arquetipo}`);
}
