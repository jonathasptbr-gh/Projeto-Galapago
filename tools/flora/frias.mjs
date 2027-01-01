// GL3a — modelos das espécies das faixas frias (temperada fria, boreal,
// tundra), só na oficina: o jogo ainda não os põe no mapa (a colocação por
// faixa e a linha de árvore são o GL3). Parâmetros e dados das espécies em
// `dados/flora_especies.json` (chave `frias`).
//  * abeto: flecha estreita e densa, verticilos do pé ao topo, galhos que
//    pendem e voltam a subir na ponta, agulha curta e escura;
//  * pinheiro: fuste alto e nu (casca cinza embaixo, alaranjada em cima),
//    copa alta, chata e irregular de poucos galhos grossos com pincéis de
//    agulha longa na ponta;
//  * bétula-anã e salgueiro-anão: arbusto baixo da tundra e tapete rasteiro;
//  * musgo e líquen: almofadas baixas no chão, e o líquen em crosta na rocha.
// As árvores saem como as F1 (lenho + copa; a copa vira cartões do E3 e ramos
// do T3 pelos mesmos modos da `Oficina`); as plantas baixas, como as F2.
import { Oficina, OficinaSuave, RNG, emCartoes, moitaF2, rochaEstilo } from './geometry.mjs';

const TAU = Math.PI * 2;
const P = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => a.map((n, i) => n + b[i]);
const sub = (a, b) => a.map((n, i) => n - b[i]);
const scale = (a, n) => a.map(v => v * n);
const lerp = (a, b, t) => add(scale(a, 1 - t), scale(b, t));
const norm = a => { const l = Math.hypot(...a); return l ? scale(a, 1 / l) : P(0, 1, 0); };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const lighten = (c, f) => c.map(v => v + (1 - v) * f);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const anchor = p => p.map(n => Math.round(n * 1000) / 1000);
const UP = P(0, 1, 0);

export const SEMENTE_FRIAS = 20261126;

/** Ponto do eixo do tronco na altura `y` (o tronco é uma polilinha subindo). */
function noEixo(eixo, y) {
  for (let i = 1; i < eixo.length; i++) {
    if (eixo[i][1] >= y) return lerp(eixo[i - 1], eixo[i], (y - eixo[i - 1][1]) / Math.max(1e-6, eixo[i][1] - eixo[i - 1][1]));
  }
  return eixo.at(-1);
}

/** Pé aberto: 4 raízes curtas (o `peDaMalha` do jogo mede o pé por elas). */
function raizes(madeira, r, fuste, cor) {
  const pontas = [];
  for (let i = 0; i < 4; i++) {
    const a = TAU * i / 4 + r.range(-0.3, 0.3), d = P(Math.cos(a), 0, Math.sin(a));
    pontas.push([add(scale(d, 0.04), P(0, 0.5, 0)), sub(scale(d, r.range(0.45, 0.65)), P(0, 0.08, 0))]);
  }
  madeira.pe(pontas, fuste.raio * 0.42, fuste, cor);
}

/**
 * Abeto: flecha estreita (altura ≈ 3,5 × a largura), copa do chão ao topo.
 * Verticilos de 6 galhos (4 no alto) que saem do tronco, pendem até o meio e
 * erguem a ponta; ao longo de cada galho, pares de raminhos de agulha que
 * pendem para os lados (a "saia" do abeto). As pinhas pendem dos galhos
 * altos (âncoras).
 */
export function abeto(spec, seed) {
  const r = new RNG(seed), madeira = new Oficina(), folhas = new Oficina(), ancoras = [];
  const casca = rgb('#5b4a3c'), galho = rgb('#4a3c31'), verde = rgb(spec.cor_folha);
  const h = r.range(...spec.altura), R = 0.21, nSeg = 12, eixo = [P()];
  for (let i = 1; i <= nSeg; i++) {
    const t = i / nSeg;
    eixo.push(P(Math.sin(seed + t * 3) * 0.04, h * 0.95 * t, Math.cos(seed + t * 2) * 0.04));
    madeira.ramo(eixo[i - 1], eixo[i], R * (1 - 0.9 * (i - 1) / nSeg), R * (1 - 0.9 * i / nSeg), casca, i < 4 ? 7 : 5);
  }
  raizes(madeira, r, { eixo, raio: R, perde: 0.9 / nSeg }, casca);
  const niveis = spec.ramos, base = 0.07 * h;
  for (let lv = 0; lv < niveis; lv++) {
    const t = lv / (niveis - 1);
    const y = base + (h * 0.9 - base) * Math.pow(t, 0.95);
    const comp = spec.copa * (0.14 + 0.86 * Math.pow(1 - t, 1.1)) * r.range(0.9, 1.08);
    const n = t < 0.78 ? 7 : 5, centro = noEixo(eixo, y);
    // Galho longo leva mais pares de raminho: a saia de baixo não fica rala.
    const pares = 3 + Math.round(comp * 2.2);
    for (let i = 0; i < n; i++) {
      const a = TAU * (i + 0.5 * (lv % 2)) / n + r.range(-0.2, 0.2);
      const dir = P(Math.cos(a), 0, Math.sin(a)), lado = P(-dir[2], 0, dir[0]);
      const caida = comp * 0.3 * (1 - 0.6 * t);
      const meio = add(centro, add(scale(dir, comp * 0.55), P(0, -caida, 0)));
      const ponta = add(centro, add(scale(dir, comp), P(0, -caida * 0.7, 0)));
      madeira.ramo(centro, meio, 0.055 * (1 - 0.6 * t), 0.022, galho, 4);
      madeira.ramo(meio, ponta, 0.022, 0.004, galho, 3);
      if (i === 0 && t > 0.5 && t < 0.92) ancoras.push(anchor(add(lerp(meio, ponta, 0.6), P(0, -0.1, 0))));
      const tufo = folhas.vertices.length;
      for (let k = 0; k < pares; k++) {
        const s = (k + 0.7) / (pares + 0.3);
        const b = s < 0.55 ? lerp(centro, meio, s / 0.55) : lerp(meio, ponta, (s - 0.55) / 0.45);
        const tam = 0.22 + comp * 0.3 * (1 - 0.4 * s);
        for (const lad of [-1, 1]) {
          const fim = add(b, add(scale(lado, lad * tam * 0.85), add(scale(dir, tam * 0.4), P(0, -tam * 0.32, 0))));
          folhas.folha(b, fim, tam * 0.42, lighten(verde, r.range(0, 0.1)), 0.02);
        }
      }
      // A ponta do galho ergue um raminho (o "dedo" claro do broto).
      folhas.folha(lerp(meio, ponta, 0.6), add(ponta, add(scale(dir, 0.28), P(0, 0.1, 0))), 0.12, lighten(verde, r.range(0.06, 0.16)), 0.02);
      folhas.agrupar(tufo);
    }
  }
  const topo = noEixo(eixo, h * 0.9);
  madeira.ramo(topo, P(topo[0], h, topo[2]), 0.035, 0.004, galho, 3);
  const tufo = folhas.vertices.length;
  for (let k = 0; k < 4; k++) {
    const a = TAU * k / 4 + r.range(-0.3, 0.3), b = P(topo[0], h * (0.92 + 0.02 * k), topo[2]);
    folhas.folha(b, add(b, P(Math.cos(a) * 0.22, -0.18, Math.sin(a) * 0.22)), 0.1, verde, 0.02);
  }
  folhas.folha(P(topo[0], h * 0.93, topo[2]), P(topo[0], h * 1.02, topo[2]), 0.08, lighten(verde, 0.1), 0.02);
  folhas.agrupar(tufo);
  return { madeira: madeira.mesh(), folhas: folhas.mesh(madeira.segmentos), ancoras };
}

/** Pincel de agulhas na ponta do raminho: `n` agulhas longas em leque para a frente. */
function pincel(folhas, r, ponta, eixo, n, verde, tam) {
  const inicio = folhas.vertices.length;
  const h = Math.hypot(eixo[2], eixo[0]);
  const u = h < 0.1 ? P(1, 0, 0) : P(-eixo[2] / h, 0, eixo[0] / h);
  const v = norm([eixo[1] * u[2] - eixo[2] * u[1], eixo[2] * u[0] - eixo[0] * u[2], eixo[0] * u[1] - eixo[1] * u[0]]);
  for (let k = 0; k < n; k++) {
    const ang = TAU * k / n + r.range(-0.3, 0.3), abre = r.range(0.35, 0.85);
    const dir = norm(add(add(scale(eixo, 0.8), add(scale(u, Math.cos(ang) * abre), scale(v, Math.sin(ang) * abre))), P(0, -0.15, 0)));
    const base = sub(ponta, scale(eixo, r.range(0, 0.3)));
    const l = tam * r.range(0.8, 1.15);
    folhas.folha(base, add(base, scale(dir, l)), 0.09, lighten(verde, r.range(-0.02, 0.12)), 0.015);
  }
  folhas.agrupar(inicio);
}

/**
 * Pinheiro (Pinus sylvestris): fuste alto, quase reto, nu até ~60% da
 * altura, casca cinza-parda embaixo e alaranjada em cima, tocos secos de
 * galho; copa alta, chata e irregular — poucos galhos grossos que sobem e
 * se abrem, com 4 raminhos cada um terminando num pincel de agulha longa.
 */
export function pinheiro(spec, seed) {
  const r = new RNG(seed), madeira = new Oficina(), folhas = new Oficina(), ancoras = [];
  const cascaBaixa = rgb('#5e5148'), cascaAlta = rgb('#b06a3e'), galho = rgb('#7a5038'), seco = rgb('#4e443c');
  const verde = rgb(spec.cor_folha);
  const h = r.range(...spec.altura), R = 0.24, nSeg = 12, eixo = [P()];
  const inclina = r.range(0.15, 0.35), fase = r.range(0, TAU);
  for (let i = 1; i <= nSeg; i++) {
    const t = i / nSeg;
    eixo.push(P(Math.sin(t * 2.2 + seed) * 0.12 + Math.cos(fase) * inclina * t * t, h * 0.92 * t, Math.cos(t * 1.7 + seed) * 0.1 + Math.sin(fase) * inclina * t * t));
    const cor = mix(cascaBaixa, cascaAlta, Math.max(0, Math.min(1, (t - 0.4) / 0.25)));
    madeira.ramo(eixo[i - 1], eixo[i], R * (1 - 0.78 * (i - 1) / nSeg), R * (1 - 0.78 * i / nSeg), cor, i < 5 ? 7 : 5);
  }
  raizes(madeira, r, { eixo, raio: R, perde: 0.78 / nSeg }, cascaBaixa);
  // Tocos secos no fuste (a desrama natural do pinheiro).
  for (let k = 0; k < 4; k++) {
    const y = h * r.range(0.22, 0.55), a = r.range(0, TAU), c = noEixo(eixo, y);
    madeira.ramo(c, add(c, P(Math.cos(a) * r.range(0.25, 0.5), r.range(-0.05, 0.1), Math.sin(a) * r.range(0.25, 0.5))), 0.035, 0.01, seco, 3);
  }
  const n = spec.ramos;
  for (let g = 0; g < n; g++) {
    const t = g / (n - 1), y0 = h * (0.55 + 0.31 * t), a = g * 2.399963 + r.range(-0.35, 0.35);
    const dir = P(Math.cos(a), 0, Math.sin(a)), c = noEixo(eixo, y0);
    const alcance = spec.copa * (1 - 0.45 * t) * r.range(0.8, 1.1), sobe = r.range(0.7, 1.3) * (1 - 0.35 * t);
    const meio = add(c, add(scale(dir, alcance * 0.5), P(0, sobe, 0)));
    const ponta = add(c, add(scale(dir, alcance), P(0, sobe * 1.15 + 0.15, 0)));
    madeira.ramo(c, meio, 0.1 * (1 - 0.4 * t), 0.05, mix(cascaAlta, galho, 0.3), 5);
    madeira.ramo(meio, ponta, 0.05, 0.016, galho, 4);
    for (let j = 0; j < 5; j++) {
      const s = 0.3 + 0.16 * j, base = s < 0.5 ? lerp(c, meio, s / 0.5) : lerp(meio, ponta, (s - 0.5) / 0.5);
      const giro = a + (j % 2 ? 1 : -1) * r.range(0.5, 0.95);
      const d2 = P(Math.cos(giro), 0, Math.sin(giro));
      const fim = add(base, add(scale(d2, r.range(0.5, 0.75)), P(0, r.range(0.15, 0.4), 0)));
      madeira.ramo(base, fim, 0.025, 0.007, galho, 3);
      pincel(folhas, r, fim, norm(sub(fim, base)), 14, verde, 0.5);
      if (j === 3 && g % 2 === 0) ancoras.push(anchor(add(lerp(base, fim, 0.7), P(0, -0.08, 0))));
    }
    pincel(folhas, r, ponta, norm(sub(ponta, meio)), 14, verde, 0.5);
  }
  // Topo: o líder curto e três pincéis em volta dele.
  const topo = eixo.at(-1), lider = add(topo, P(0, 0.45, 0));
  madeira.ramo(topo, lider, 0.05, 0.01, galho, 4);
  pincel(folhas, r, lider, UP, 12, verde, 0.45);
  for (let k = 0; k < 3; k++) {
    const a = TAU * k / 3 + r.range(-0.4, 0.4), b = noEixo(eixo, h * 0.86);
    const fim = add(b, P(Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55));
    madeira.ramo(b, fim, 0.03, 0.008, galho, 3);
    pincel(folhas, r, fim, norm(sub(fim, b)), 12, verde, 0.45);
  }
  return { madeira: madeira.mesh(), folhas: folhas.mesh(madeira.segmentos), ancoras };
}

export const ARQUETIPOS_FRIOS = Object.freeze({ abeto, pinheiro });

/** Uma árvore fria pela forma do registro (`frias.<chave>.forma`). */
export function gerarArvoreFria(spec, seed) {
  if (!Number.isSafeInteger(seed)) throw new Error('semente inválida');
  const gerar = ARQUETIPOS_FRIOS[spec?.arquetipo];
  if (!gerar || !Array.isArray(spec.altura) || !(spec.copa > 0) || !Number.isInteger(spec.ramos) || spec.ramos < 2 || !/^#[0-9a-fA-F]{6}$/.test(spec.cor_folha)) {
    throw new Error(`forma de árvore fria inválida: ${spec?.arquetipo}`);
  }
  return gerar(spec, seed);
}

// --- plantas baixas -----------------------------------------------------------

/** Bétula-anã (Betula nana): moita baixa e larga de raminhos pardo-avermelhados, folha miúda redonda. Sem fruto comestível. */
export function betulaAnaEstilo(seed) {
  return emCartoes(() => moitaF2(seed, {
    hastes: 14, altura: [0.28, 0.48], alcance: [0.3, 0.5], arco: 0.55, trechos: 3, grossura: 0.007,
    corHaste: '#5b3a2c', corFolha: '#4a8a3c', tufos: 6, folhas: 5, tamFolha: [0.05, 0.08], largura: 0.85,
    ancoras: 0, ancoraDe: [0.5, 0.9],
  }));
}

/**
 * Salgueiro-anão (Salix herbacea): tapete rasteiro — caules que correm no
 * chão a partir do pé, folhas redondas e lustrosas erguidas em pares; as
 * âncoras são os amentos da primavera (flor, não comida) na ponta dos caules.
 */
export function salgueiroAnaoEstilo(seed) {
  return emCartoes(() => {
    const r = new RNG(seed), o = new Oficina(), ancoras = [];
    const haste = rgb('#6b4a36'), folha = rgb('#5d9a45');
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n + r.range(-0.3, 0.3), radial = P(Math.cos(a), 0, Math.sin(a)), lado = P(-radial[2], 0, radial[0]);
      const alc = r.range(0.32, 0.5), fase = r.range(0, TAU);
      const C = t => add(add(scale(radial, alc * t), scale(lado, Math.sin(t * 3 + fase) * 0.05)), P(0, 0.012 + 0.025 * t, 0));
      for (let s = 0; s < 4; s++) o.fita(C(s / 4), C((s + 1) / 4), 0.007, haste, UP);
      const inicio = o.vertices.length;
      for (let k = 0; k < 7; k++) {
        const t = 0.12 + 0.88 * k / 7, b = add(C(t), P(0, 0.012, 0));
        for (const lad of [-1, 1]) {
          const dir = norm(add(add(scale(lado, lad), scale(radial, 0.35)), P(0, 0.55, 0)));
          const tam = r.range(0.05, 0.075);
          o.folha(b, add(b, scale(dir, tam)), tam * 0.6, lighten(folha, r.range(-0.03, 0.12)), 0.01);
        }
      }
      o.agrupar(inicio);
      if (i % 2 === 0) ancoras.push(anchor(add(C(1), P(0, 0.05, 0))));
    }
    return { ...o.mesh(), ancoras };
  });
}

/**
 * Almofada baixa (musgo, líquen): domo de `lados` × 3 anéis, raio e altura
 * com rugas sorteadas, a base 1 cm abaixo do chão (não deixa fresta), cor
 * do pé escuro ao topo claro.
 */
function almofada(o, r, centro, raio, alt, corPe, corTopo, lados, rugas) {
  const perfil = [[-0.15, 1.02], [0.45, 0.9], [0.85, 0.55]];
  const angs = Array.from({ length: lados }, (_, i) => TAU * i / lados + r.range(-0.15, 0.15));
  const raios = Array.from({ length: lados }, () => r.range(1 - rugas, 1 + rugas * 0.4));
  const aneis = perfil.map(([fy, fr]) => angs.map((a, i) => add(centro, P(Math.cos(a) * raio * fr * raios[i], Math.max(-0.01, fy * alt * r.range(1 - rugas, 1 + rugas)), Math.sin(a) * raio * fr * raios[i]))));
  const cor = j => mix(corPe, corTopo, [0, 0.55, 0.85][j]);
  for (let i = 0; i < lados; i++) {
    const n = (i + 1) % lados;
    for (let j = 0; j < 2; j++) {
      const q = [aneis[j][i], aneis[j + 1][i], aneis[j + 1][n], aneis[j][n]];
      const fora = norm(sub(scale(add(q[0], q[2]), 0.5), centro));
      o.tri(q[0], q[1], q[2], [cor(j), cor(j + 1), cor(j + 1)], fora);
      o.tri(q[0], q[2], q[3], [cor(j), cor(j + 1), cor(j)], fora);
    }
  }
  const topo = add(centro, P(r.range(-0.2, 0.2) * raio, alt, r.range(-0.2, 0.2) * raio));
  for (let i = 0; i < lados; i++) o.tri(aneis[2][i], topo, aneis[2][(i + 1) % lados], [cor(2), corTopo, cor(2)], UP);
}

/** Espalha `n` almofadas num disco de `area` u, as maiores no meio. */
function tapete(seed, p) {
  const r = new RNG(seed), o = new OficinaSuave();
  for (let k = 0; k < p.n; k++) {
    const a = k * 2.399963 + r.range(-0.4, 0.4), d = p.area * Math.sqrt((k + 0.5) / p.n) * r.range(0.7, 1);
    const raio = r.range(...p.raio) * (1 - 0.35 * d / p.area), alt = r.range(...p.alt) * (1 - 0.3 * d / p.area);
    const [pe, topo] = p.cores[k % p.cores.length].map(rgb);
    almofada(o, r, P(Math.cos(a) * d, 0, Math.sin(a) * d), raio, alt, pe, lighten(topo, r.range(0, 0.08)), p.lados, p.rugas);
  }
  o.suavizar(70, 0.25);
  return o.mesh();
}

/** Musgo da tundra e da mata boreal: almofadas fofas verde-oliva, pontas amareladas, algumas ferrugem. */
export function musgoEstilo(seed) {
  return tapete(seed, {
    n: 7, area: 0.42, raio: [0.14, 0.26], alt: [0.05, 0.1], lados: 8, rugas: 0.12,
    cores: [['#30461f', '#86973a'], ['#2f4a22', '#6f8f33'], ['#3d3a20', '#9a7a3a']],
  });
}

/** Líquen de chão (Cladonia, o "líquen-das-renas"): almofadas miúdas e grumosas, cinza-esverdeado pálido. */
export function liquenEstilo(seed) {
  return tapete(seed, {
    n: 9, area: 0.36, raio: [0.08, 0.17], alt: [0.04, 0.08], lados: 9, rugas: 0.28,
    cores: [['#7d8470', '#d3d7bf'], ['#858a6c', '#c9cd96'], ['#77806f', '#e0e2d2']],
  });
}

/** Líquen em rocha: a rocha do E4 (mesma forma e sorteio) com crosta pálida e alaranjada no lugar do musgo. */
export function rochaLiquenEstilo(seed) {
  return rochaEstilo(seed, { liquen: true });
}

/** As plantas baixas frias, nomes `Frio_<Especie>_0`. */
export const GERADORES_FRIOS = Object.freeze({
  Betula_ana: betulaAnaEstilo,
  Salgueiro_anao: salgueiroAnaoEstilo,
  Musgo: musgoEstilo,
  Liquen: liquenEstilo,
});

const titulo = nome => nome[0].toUpperCase() + nome.slice(1);

/**
 * Todas as malhas frias: árvores `Troncos_<Especie>_<i>` e `Folhas_<Especie>_<i>`
 * (no modo da `Oficina` em vigor: clássico, `emCartoes` ou `emRamos`),
 * plantas baixas `Frio_*_0` e as rochas com líquen `Frio_Rocha_liquen_<i>`.
 * `ancoras`: pinhas das árvores e amentos do salgueiro-anão.
 */
export function generateFrias(registro, seed = SEMENTE_FRIAS, { plantas = true } = {}) {
  const frias = registro?.frias;
  if (!frias || typeof frias !== 'object') throw new Error('registro sem frias');
  const meshes = {}, ancoras = {}, report = {};
  const arvores = Object.entries(frias).filter(([, e]) => e.tipo === 'arvore');
  arvores.forEach(([key, especie], idx) => {
    const { forma } = especie;
    for (let i = 0; i < forma.variantes; i++) {
      const prefixo = `${titulo(key)}_${i}`;
      const feita = gerarArvoreFria(forma, seed + 31 + i * 101 + idx * 7919);
      const tri = feita.madeira.tri + feita.folhas.tri;
      if (tri > forma.limite_triangulos) throw new Error(`${prefixo}: ${tri} tri excede ${forma.limite_triangulos}`);
      meshes[`Troncos_${prefixo}`] = feita.madeira;
      meshes[`Folhas_${prefixo}`] = feita.folhas;
      ancoras[prefixo] = feita.ancoras;
      report[prefixo] = { lenho: feita.madeira.tri, copa: feita.folhas.tri };
    }
  });
  if (plantas) {
    for (const [nome, gerar] of Object.entries(GERADORES_FRIOS)) {
      const { ancoras: pontos, ...malha } = gerar(seed);
      meshes[`Frio_${nome}_0`] = malha;
      if (pontos?.length) ancoras[`Frio_${nome}_0`] = pontos;
      report[`Frio_${nome}_0`] = { tri: malha.tri };
    }
    for (let i = 0; i < 3; i++) {
      meshes[`Frio_Rocha_liquen_${i}`] = rochaLiquenEstilo(seed + i);
      report[`Frio_Rocha_liquen_${i}`] = { tri: meshes[`Frio_Rocha_liquen_${i}`].tri };
    }
  }
  return { meshes, ancoras, report };
}
