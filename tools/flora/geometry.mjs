// Port of c9be619^:jogo/mundo3d/natureza/malhas.gd. Units: metres, Y up.
// The PRNG follows PCG32's seeding/step, but Godot's float conversion, colour
// rounding and 32-bit intermediate arithmetic are not guaranteed byte-identical.
const TAU = 2 * Math.PI;
const V = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => V(a[0] + b[0], a[1] + b[1], a[2] + b[2]);
const sub = (a, b) => V(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mul = (a, s) => V(a[0] * s, a[1] * s, a[2] * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => V(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
const norm = a => { const l = Math.hypot(...a); return l ? mul(a, 1 / l) : V(); };
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const UP = V(0, 1, 0);
const color = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const light = (c, t) => mix(c, [1, 1, 1], t);
const dark = (c, t) => mix(c, [0, 0, 0], t);
const html = c => `#${c.map(x => Math.max(0, Math.min(255, Math.round(x * 255))).toString(16).padStart(2, '0')).join('')}`;
const round = x => { const n = Math.round(Math.fround(x) * 1000) / 1000; return n === 0 ? 0 : n; };

export class RNG {
  constructor(seed) {
    const mask = (1n << 64n) - 1n;
    this.mask = mask;
    this.inc = (1442695040888963407n << 1n | 1n) & mask;
    this.state = 0n;
    this.next();
    this.state = (this.state + BigInt(seed)) & mask;
    this.next();
  }
  next() {
    const old = this.state;
    this.state = (old * 6364136223846793005n + this.inc) & this.mask;
    const x = Number(((old >> 18n) ^ old) >> 27n & 0xffffffffn) >>> 0;
    const rot = Number(old >> 59n);
    return ((x >>> rot) | (x << ((-rot) & 31))) >>> 0;
  }
  randf() { return this.next() / 0xffffffff; }
  range(a, b) { return a + (b - a) * this.randf(); }
  integer(a, b) { return a + this.next() % (b - a + 1); }
}

/**
 * Estilo novo (E3): com `emCartoes`, cada folha vira UM cartão triangular
 * maior (base larga no galho, ponta para fora) e a malha ganha normais
 * "esféricas": metade apontando para fora do tufo (`agrupar`) e metade para
 * fora da copa inteira, com um leve viés para cima. A forma da árvore (o
 * sorteio) é a mesma; fora de `emCartoes` a saída é byte a byte a de antes.
 */
export const CARTAO = Object.freeze({ escala: 1.25, ponta: 0.12, tufo: 0.5, copa: 0.5, cima: 0.15 });
let modoCartoes = false;
export function emCartoes(fn) {
  const antes = modoCartoes;
  modoCartoes = true;
  try { return fn(); } finally { modoCartoes = antes; }
}

export class Oficina {
  constructor() { this.vertices = []; this.cores = []; this.cartoes = modoCartoes; this.grupos = []; this.nCartoes = 0; }
  /** Fecha um tufo de folhas (vértices desde `inicio`): o centro das normais esféricas. */
  agrupar(inicio) { if (this.cartoes && this.vertices.length > inicio) this.grupos.push([inicio, this.vertices.length]); }
  tri(a, b, c, cor, normal = V()) {
    const cr = cross(sub(b, a), sub(c, a));
    const n = dot(normal, normal) === 0 ? norm(cr) : normal;
    const pts = dot(cr, n) > 0 ? [a, c, b] : [a, b, c];
    const hex = html(cor);
    for (const p of pts) { this.vertices.push(p); this.cores.push(hex); }
  }
  ramo(a, b, ra, rb, cor, lados = 7) {
    const eixo = norm(sub(b, a));
    let u = norm(cross(eixo, V(0, 0, -1)));
    if (dot(u, u) < 0.1) u = norm(cross(eixo, V(1, 0, 0)));
    const v = norm(cross(eixo, u));
    for (let i = 0; i < lados; i++) {
      const p = add(mul(u, Math.cos(TAU * i / lados)), mul(v, Math.sin(TAU * i / lados)));
      const q = add(mul(u, Math.cos(TAU * (i + 1) / lados)), mul(v, Math.sin(TAU * (i + 1) / lados)));
      const ca = cor.map(x => x * (0.88 + 0.12 * Math.sin(i * 2.4)));
      const n = norm(add(p, q));
      this.tri(add(a, mul(p, ra)), add(b, mul(p, rb)), add(b, mul(q, rb)), ca, n);
      this.tri(add(a, mul(p, ra)), add(b, mul(q, rb)), add(a, mul(q, ra)), ca, n);
      this.tri(b, add(b, mul(q, rb)), add(b, mul(p, rb)), cor, eixo);
    }
  }
  folha(base, ponta, largura, cor, dobra = 0.07) {
    const eixo = sub(ponta, base);
    let lado = mul(norm(cross(eixo, UP)), largura);
    if (dot(lado, lado) < 0.000001) lado = V(largura, 0, 0);
    if (this.cartoes) {
      const l = mul(lado, CARTAO.escala);
      this.tri(add(base, l), sub(base, l), add(ponta, mul(eixo, CARTAO.ponta)), cor);
      this.nCartoes++;
      return;
    }
    const meio = add(add(base, mul(eixo, 0.46)), mul(UP, dobra));
    const esq = add(add(base, mul(eixo, 0.42)), lado);
    const dir = sub(add(base, mul(eixo, 0.42)), lado);
    this.tri(base, esq, meio, cor);
    this.tri(esq, ponta, meio, cor);
    this.tri(ponta, dir, meio, light(cor, 0.04));
    this.tri(dir, base, meio, light(cor, 0.04));
  }
  mesh() {
    const m = { v: this.vertices.flatMap(p => p.map(round)), c: this.cores, tri: this.cores.length / 3 };
    if (this.cartoes && this.nCartoes > 0) m.n = this.normaisEsfericas().flatMap(p => p.map(x => Math.round(x * 1000) / 1000 || 0));
    return m;
  }
  /** Por vértice: fora do tufo + fora da copa (caixas achatadas viram elipsoides) + um pouco de céu. */
  normaisEsfericas() {
    const caixa = (i0, i1) => {
      let min = [...this.vertices[i0]], max = [...min];
      for (let i = i0 + 1; i < i1; i++) {
        min = min.map((x, k) => Math.min(x, this.vertices[i][k]));
        max = max.map((x, k) => Math.max(x, this.vertices[i][k]));
      }
      return { centro: mul(add(min, max), 0.5), meia: sub(max, min).map(x => Math.max(0.15, x * 0.5)) };
    };
    const fora = (p, { centro, meia }) => norm(sub(p, centro).map((x, k) => x / meia[k]));
    const copa = caixa(0, this.vertices.length);
    const tufo = new Array(this.vertices.length).fill(null);
    for (const [i0, i1] of this.grupos) { const c = caixa(i0, i1); for (let i = i0; i < i1; i++) tufo[i] = c; }
    return this.vertices.map((p, i) => {
      const g = fora(p, copa), t = tufo[i] ? fora(p, tufo[i]) : g;
      const n = norm(add(add(mul(t, CARTAO.tufo), mul(g, CARTAO.copa)), mul(UP, CARTAO.cima)));
      return dot(n, n) ? n : UP;
    });
  }
}

function proxy(sombra, folhas, inicio) {
  folhas.agrupar(inicio);
  let min = [...folhas.vertices[inicio]], max = [...min];
  for (let i = inicio + 1; i < folhas.vertices.length; i++) {
    min = min.map((x, k) => Math.min(x, folhas.vertices[i][k]));
    max = max.map((x, k) => Math.max(x, folhas.vertices[i][k]));
  }
  const centro = mul(add(min, max), 0.5), raio = mul(sub(max, min), 0.5);
  const anel = [V(raio[0], 0, 0), V(0, 0, raio[2]), V(-raio[0], 0, 0), V(0, 0, -raio[2])];
  for (let i = 0; i < 4; i++) {
    const a = add(centro, anel[i]), b = add(centro, anel[(i + 1) % 4]);
    const topo = add(centro, mul(UP, raio[1])), fundo = sub(centro, mul(UP, raio[1]));
    sombra.tri(topo, a, b, [1, 1, 1], norm(cross(sub(b, topo), sub(a, topo))));
    sombra.tri(fundo, b, a, [1, 1, 1], norm(cross(sub(a, fundo), sub(b, fundo))));
  }
}
function massa(folhas, sombra, r, centro, raio, n, tamMin, tamMax, verde, caida = 0, achatar = 1) {
  const inicio = folhas.vertices.length;
  for (let k = 0; k < n; k++) {
    const ang = TAU * k / n + r.range(-0.35, 0.35), alt = r.range(-0.85, 0.95);
    const s = Math.sqrt(Math.max(0, 1 - alt * alt));
    let dir = V(Math.cos(ang) * s, alt, Math.sin(ang) * s);
    if (achatar !== 1) dir = norm(V(dir[0], dir[1] * achatar, dir[2]));
    const base = add(centro, mul(dir, raio * 0.55)), tam = r.range(tamMin, tamMax);
    let ponta = sub(dir, mul(UP, caida));
    if (dot(ponta, ponta) < 0.01) ponta = V(0, -1, 0);
    folhas.folha(base, add(base, mul(norm(ponta), tam)), tam * 0.30, light(verde, r.range(0, 0.12)), 0.045);
  }
  proxy(sombra, folhas, inicio);
}
function treeParts() { return [new Oficina(), new Oficina(), new Oficina()]; }
function result([lenho, folhas, sombra]) { return { madeira: lenho.mesh(), folhas: folhas.mesh(), sombra: sombra.mesh() }; }

export function arvore(seed, simples = false) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#6e5134'), verde = mix(color('#4fa63a'), color('#2d8a46'), r.randf());
  const altura = r.range(8.4, 11.8), raio = r.range(0.16, 0.24), pontos = [V()];
  for (let i = 1; i < 8; i++) {
    pontos.push(V(Math.sin(i * 0.66 + seed) * 0.30, altura * i / 7, Math.cos(i * 0.81 + seed) * 0.23));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.125), raio * (1 - i * 0.125), casca, 9);
  }
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6 + r.range(-0.2, 0.2), pe = V(Math.cos(a), 0, Math.sin(a));
    lenho.ramo(add(mul(pe, 0.08), V(0, 0.65)), sub(mul(pe, r.range(0.8, 1.4)), V(0, 0.15)), raio * 0.72, 0.025, dark(casca, 0.14), 5);
  }
  for (let i = 0; i < 13; i++) {
    const a = i * 2.399 + r.range(-0.25, 0.25), nivel = 2 + i % 5;
    const inicio = lerp(pontos[nivel], pontos[nivel + 1], r.range(0.05, 0.80));
    const alcance = r.range(1.5, 2.7) * (1 - Math.max(0, nivel - 4) * 0.16);
    const radial = V(Math.cos(a), 0, Math.sin(a)), subida = r.range(0.85, 1.6);
    const desvio = mul(V(-Math.sin(a), 0, Math.cos(a)), r.range(-0.24, 0.24));
    const curvaA = add(add(inicio, mul(radial, alcance * 0.32)), V(0, subida * 0.48));
    const curvaB = add(add(add(inicio, mul(radial, alcance * 0.68)), V(0, subida * 0.80)), desvio);
    const fim = add(add(add(inicio, mul(radial, alcance)), V(0, subida)), mul(desvio, 1.5));
    lenho.ramo(inicio, curvaA, raio * 0.43, 0.057, casca, 6);
    lenho.ramo(curvaA, curvaB, 0.057, 0.034, casca, 6);
    lenho.ramo(curvaB, fim, 0.034, 0.010, casca, 5);
    for (let j = 0; j < (simples ? 2 : 5); j++) {
      const giro = a + (j - 2) * 0.63 + (simples ? 0.63 : 0) + r.range(-0.3, 0.3);
      const broto = lerp(curvaA, fim, 0.14 + j * 0.20);
      const direcao = V(Math.cos(giro), r.range(0.10, 0.56), Math.sin(giro));
      const ponta = add(broto, mul(direcao, r.range(0.75, 1.3)));
      lenho.ramo(broto, ponta, 0.019, 0.004, casca, 4);
      const inicioFolhas = folhas.vertices.length;
      for (let k = 0; k < (simples ? 8 : 12); k++) {
        const t = 0.04 + k * (simples ? 0.12 : 0.081), origem = lerp(broto, ponta, t);
        const ang = giro + (k % 2 === 0 ? 1 : -1) * r.range(0.65, 1.8), tamanho = r.range(0.28, 0.50);
        const dest = add(origem, V(Math.cos(ang) * tamanho, r.range(-0.16, 0.19), Math.sin(ang) * tamanho));
        const esc = simples ? 1.35 : 1;
        folhas.folha(origem, add(origem, mul(sub(dest, origem), esc)), tamanho * 0.32 * esc, light(verde, r.range(0, 0.15)), 0.035);
      }
      proxy(sombra, folhas, inicioFolhas);
    }
  }
  for (let j = 0; j < 3; j++) {
    const ang = j * 2.399 + r.randf(), base = lerp(pontos[6], pontos[7], 0.4 + j * 0.25);
    const ponta = add(base, mul(V(Math.cos(ang), 0.6, Math.sin(ang)), 0.7));
    lenho.ramo(base, ponta, 0.024, 0.005, casca, 4);
    const inicioFolhas = folhas.vertices.length;
    for (let k = 0; k < 12; k++) {
      const origem = lerp(base, ponta, k / 12), lado = ang + (k % 2 === 0 ? 1.2 : -1.2);
      folhas.folha(origem, add(origem, V(Math.cos(lado) * 0.4, 0.10, Math.sin(lado) * 0.4)), 0.12, light(verde, 0.12), 0.035);
    }
    proxy(sombra, folhas, inicioFolhas);
  }
  return result(parts);
}

/** Ponto a fração `t` do comprimento de uma polilinha (segue o arco do galho). */
function aoLongo(pts, t) {
  const seg = pts.slice(1).map((p, i) => Math.hypot(...sub(p, pts[i])));
  let resto = t * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (resto <= seg[i] || i === seg.length - 1) return lerp(pts[i], pts[i + 1], Math.min(1, resto / (seg[i] || 1)));
    resto -= seg[i];
  }
  return pts.at(-1);
}

export function figueira(seed, simples = false) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#6a4d33'), verde = mix(color('#2a7434'), color('#3f8f3d'), r.randf());
  const altura = r.range(8.5, 10.5), raio = r.range(0.32, 0.42), alcance = r.range(4.3, 4.6), pontos = [V()];
  for (let i = 1; i < 8; i++) {
    const t = i / 7;
    pontos.push(V(Math.sin(t * 2.1 + seed) * 0.22, altura * 0.46 * t, Math.cos(t * 1.6 + seed) * 0.18));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.07), raio * (1 - i * 0.07), casca, 9);
  }
  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8 + r.range(-0.16, 0.16), pe = V(Math.cos(a), 0, Math.sin(a));
    const alto = V(Math.sin(a * 0.8) * 0.10, r.range(0.95, 1.45), Math.cos(a * 0.9) * 0.10);
    lenho.ramo(alto, add(mul(pe, r.range(1.35, 1.95)), V(0, 0.02)), raio * 0.60, 0.045, dark(casca, 0.12), 5);
  }
  const nPernadas = r.integer(3, 4);
  for (let i = 0; i < nPernadas; i++) {
    const a = TAU * i / nPernadas + r.range(-0.28, 0.28);
    const radial = V(Math.cos(a), 0, Math.sin(a)), lateral = V(-Math.sin(a), 0, Math.cos(a));
    // Pernadas sobem em arco (não em prato): a ponta fica a ~5,5-6 m, na mesma
    // cúpula da copa alta. A versão histórica deixava um anel a ~4,5 m e outra
    // copa a ~8 m, com uma cintura vazia entre elas (perfil em
    // tools/flora/README.md); a fidelidade ao asset congelado cede aqui.
    const inicio = V(0, r.range(2.8, 3.3));
    const p1 = add(add(inicio, mul(radial, alcance * 0.30)), V(0, r.range(1.35, 1.65)));
    const p2 = add(add(add(inicio, mul(radial, alcance * 0.62)), V(0, r.range(2.30, 2.70))), mul(lateral, r.range(-0.30, 0.30)));
    const p3 = add(add(add(inicio, mul(radial, alcance * 0.92)), V(0, r.range(2.45, 2.85))), mul(lateral, r.range(-0.45, 0.45)));
    lenho.ramo(inicio, p1, raio * 0.72, raio * 0.52, casca, 7);
    lenho.ramo(p1, p2, raio * 0.52, raio * 0.28, casca, 6);
    lenho.ramo(p2, p3, raio * 0.28, 0.035, casca, 5);
    const massas = simples ? 4 : 7;
    for (let j = 0; j < massas; j++) {
      const t = 0.34 + 0.62 * (j + 1) / (massas + 1), centro = add(aoLongo([inicio, p1, p2, p3], t), V(0, r.range(0.00, 0.20)));
      massa(folhas, sombra, r, centro, r.range(0.80, 1.05), simples ? 16 : 19, 0.46, 0.60, verde, 0.55, 0.62);
    }
    for (let j = 0; j < (simples ? 2 : 3); j++) {
      const base = aoLongo([inicio, p1, p2, p3], 0.50 + j * 0.17);
      const dir = norm(add(mul(radial, 0.55), mul(lateral, j % 2 === 0 ? 1 : -1)));
      const fim = add(add(base, mul(dir, r.range(0.85, 1.40))), V(0, r.range(-0.10, 0.28)));
      lenho.ramo(base, fim, raio * 0.18, 0.025, casca, 5);
      massa(folhas, sombra, r, sub(fim, V(0, 0.15)), r.range(0.70, 0.90), simples ? 14 : 17, 0.46, 0.58, verde, 0.60, 0.62);
    }
  }
  const topoTronco = pontos.at(-1), lider = add(topoTronco, V(0, altura * 0.27));
  lenho.ramo(topoTronco, lider, raio * 0.58, 0.055, casca, 7);
  for (let j = 0; j < 3; j++) {
    const a = TAU * j / 3 + r.range(-0.25, 0.25);
    const fim = add(add(lider, mul(V(Math.cos(a), 0, Math.sin(a)), alcance * 0.55)), V(0, r.range(-0.60, -0.20)));
    lenho.ramo(lider, fim, raio * 0.24, 0.022, casca, 5);
    massa(folhas, sombra, r, fim, r.range(0.75, 0.95), simples ? 14 : 17, 0.46, 0.58, verde, 0.35, 0.65);
    massa(folhas, sombra, r, lerp(lider, fim, 0.60), r.range(0.55, 0.75), simples ? 12 : 15, 0.46, 0.56, verde, 0.50, 0.65);
  }
  for (let j = 0; j < (simples ? 2 : 3); j++) {
    const t = 0.15 + 0.25 * j, centro = lerp(topoTronco, lider, t);
    massa(folhas, sombra, r, centro, r.range(0.80, 1.00), simples ? 14 : 16, 0.46, 0.58, verde, 0.45, 0.62);
  }
  const topo = simples ? 3 : 7;
  for (let j = 0; j < topo; j++) {
    const a = TAU * j / topo + r.range(-0.30, 0.30), rr = alcance * r.range(0.15, 0.70);
    // Mais baixa no anel externo: a copa desce até as pernadas, sem cintura.
    const centro = V(Math.cos(a) * rr, altura - r.range(2.45, 2.85) - rr * 0.30, Math.sin(a) * rr);
    massa(folhas, sombra, r, centro, r.range(0.90, 1.15), simples ? 14 : 18, 0.46, 0.60, verde, 0.35, 0.62);
  }
  return result(parts);
}

export function emergente(seed) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#70543a'), verde = mix(color('#63b03e'), color('#7cc04d'), r.randf());
  const altura = r.range(13, 14.8), raio = r.range(0.28, 0.34), pontos = [V()];
  for (let i = 1; i < 12; i++) {
    const t = i / 11;
    pontos.push(V(Math.sin(t * 2.3 + seed) * 0.18, altura * 0.96 * t, Math.cos(t * 1.8 + seed) * 0.14));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.075), raio * (1 - i * 0.075), casca, 9);
  }
  const topo = pontos.at(-1);
  for (let i = 0; i < 5; i++) {
    const a = TAU * i / 5 + r.range(-0.25, 0.25), radial = V(Math.cos(a), 0, Math.sin(a));
    const base = V(0, 10.8 + (altura - 1.8 - 10.8) * i / 4);
    const fim = add(add(base, mul(radial, r.range(1.55, 1.85))), V(0, r.range(0.55, 0.95)));
    lenho.ramo(base, fim, raio * 0.30, 0.030, casca, 5);
    massa(folhas, sombra, r, add(fim, V(0, 0.10)), r.range(0.65, 0.85), 20, 0.30, 0.40, verde, 0.15);
    massa(folhas, sombra, r, lerp(base, fim, 0.55), r.range(0.52, 0.70), 15, 0.30, 0.40, verde, 0.25);
    const a2 = a + (i % 2 === 0 ? 0.7 : -0.7), meio = lerp(base, fim, 0.55);
    const fim2 = add(meio, mul(V(Math.cos(a2), 0.35, Math.sin(a2)), r.range(0.55, 0.85)));
    lenho.ramo(meio, fim2, raio * 0.16, 0.022, casca, 4);
    massa(folhas, sombra, r, fim2, r.range(0.50, 0.70), 16, 0.30, 0.40, verde, 0.20);
  }
  for (let j = 0; j < 3; j++) {
    const a = TAU * j / 3 + r.randf(), centro = add(topo, V(Math.cos(a) * 0.55, -0.25, Math.sin(a) * 0.55));
    massa(folhas, sombra, r, centro, r.range(0.70, 0.90), 18, 0.30, 0.40, verde, 0.10);
  }
  return result(parts);
}

export function arvoreta(seed) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#6b5338'), verde = mix(color('#3f9440'), color('#57a94a'), r.randf());
  const altura = r.range(4, 6.2), raio = r.range(0.09, 0.12), nHastes = r.integer(2, 3);
  for (let h = 0; h < nHastes; h++) {
    const a = TAU * h / nHastes + r.range(-0.5, 0.5), radial = V(Math.cos(a), 0, Math.sin(a));
    const incl = r.range(0.08, 0.15), base = mul(radial, r.range(0.05, 0.16));
    const comp = altura * r.range(0.82, 1), topo = add(base, mul(add(mul(radial, Math.sin(incl)), mul(UP, Math.cos(incl))), comp));
    const pontos = [base];
    for (let i = 1; i < 6; i++) {
      const t = i / 5, p = add(lerp(base, topo, t), V(Math.sin(t * 2.4 + h) * 0.05, 0, Math.cos(t * 1.9 + h) * 0.05));
      pontos.push(p);
      lenho.ramo(pontos[i - 1], p, raio * (1 - (i - 1) * 0.12), raio * (1 - i * 0.12), casca, 5);
    }
    for (let j = 0; j < 4; j++) {
      const base2 = lerp(base, topo, 0.42 + j * 0.15), a2 = a + (j % 2 === 0 ? 1.1 : -1.1);
      const fim = add(base2, mul(V(Math.cos(a2) * 0.48, 0.35, Math.sin(a2) * 0.48), r.range(0.9, 1.15)));
      lenho.ramo(base2, fim, raio * 0.35, 0.018, casca, 4);
      massa(folhas, sombra, r, fim, r.range(0.44, 0.55), 16, 0.24, 0.32, verde, 0.20);
    }
    massa(folhas, sombra, r, add(topo, V(0, 0.04)), r.range(0.50, 0.64), 20, 0.24, 0.32, verde, 0.10);
    massa(folhas, sombra, r, lerp(base, topo, 0.62), r.range(0.42, 0.53), 14, 0.24, 0.32, verde, 0.25);
  }
  return result(parts);
}

export function palmeira(seed) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#7a6748'), verde = mix(color('#3f9a3c'), color('#2f8a46'), r.randf());
  const altura = r.range(6.5, 9), raio = r.range(0.10, 0.13);
  const topo = V(r.range(-0.35, 0.35), altura, r.range(-0.30, 0.30)), pontos = [V()];
  for (let i = 1; i < 9; i++) {
    const t = i / 8;
    pontos.push(V(topo[0] * t * t + Math.sin(t * 3 + seed) * 0.05, altura * t, topo[2] * t * t + Math.cos(t * 2.2 + seed) * 0.04));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.06), raio * (1 - i * 0.06), casca, 8);
  }
  for (let i = 1; i < 8; i++) lenho.ramo(add(pontos[i], V(0, 0.035)), sub(pontos[i], V(0, 0.035)), raio * 1.15, raio * 1.15, dark(casca, 0.20), 8);
  const nFolhas = r.integer(9, 11);
  for (let i = 0; i < nFolhas; i++) {
    const a = TAU * i / nFolhas + r.range(-0.14, 0.14);
    const radial = V(Math.cos(a), 0, Math.sin(a)), lateral = V(-Math.sin(a), 0, Math.cos(a));
    const comp = r.range(2, 2.8), sobe = r.range(0.35, 0.60), caida = r.range(1.15, 1.65);
    const inicio = add(topo, V(0, 0.06)), inicioFolhas = folhas.vertices.length;
    let anterior = inicio;
    for (let j = 1; j <= 14; j++) {
      const t = j / 14, h = Math.sin(t * Math.PI * 0.78) * sobe - t * t * caida;
      const p = add(add(inicio, mul(radial, comp * t * 0.95)), V(0, h));
      const lado = mul(lateral, 0.030 * (1 - 0.55 * t));
      folhas.tri(sub(anterior, lado), sub(p, lado), add(p, lado), color('#5c7a3a'));
      folhas.tri(sub(anterior, lado), add(p, lado), add(anterior, lado), color('#5c7a3a'));
      const tam = Math.sin(t * Math.PI) * 0.42 + 0.16;
      for (const sinal of [-1, 1]) {
        const dest = add(add(sub(p, V(0, tam * 0.35)), mul(lateral, sinal * tam * 1.35)), mul(radial, 0.05));
        folhas.folha(p, dest, tam * 0.24, light(verde, 0.06 + 0.10 * Math.sin(t * Math.PI)), 0.012);
      }
      anterior = p;
    }
    proxy(sombra, folhas, inicioFolhas);
  }
  return result(parts);
}

export function samambaia(seed) {
  const r = new RNG(seed), o = new Oficina();
  for (let i = 0; i < 8; i++) {
    const ang = TAU * i / 8 + r.range(-0.18, 0.18);
    const radial = V(Math.cos(ang), 0, Math.sin(ang)), lateral = V(-Math.sin(ang), 0, Math.cos(ang));
    const comprimento = r.range(0.8, 1.3);
    let anterior = V(0, 0.06);
    for (let j = 1; j <= 10; j++) {
      const t = j / 10, p = add(mul(radial, comprimento * t), V(0, 0.07 + Math.sin(t * 2.3) * comprimento * 0.55));
      const haste = mul(lateral, 0.007 * (1.05 - t));
      o.tri(sub(anterior, haste), sub(p, haste), add(p, haste), color('#5c9a3c'));
      o.tri(sub(anterior, haste), add(p, haste), add(anterior, haste), color('#5c9a3c'));
      const tamanho = Math.sin(t * Math.PI) * comprimento * 0.25 + 0.025;
      for (const lado of [-1, 1]) {
        const dest = sub(add(add(p, mul(lateral, lado * tamanho)), mul(radial, 0.10)), V(0, tamanho * 0.13));
        o.folha(p, dest, tamanho * 0.16, light(color('#3f9a3a'), t * 0.13), 0.015);
      }
      anterior = p;
    }
  }
  return o.mesh();
}
export function sub_bosque(seed) {
  const r = new RNG(seed), o = new Oficina();
  for (let i = 0; i < 7; i++) {
    const a = TAU * i / 7 + r.range(-0.3, 0.3), altura = r.range(0.45, 1.2);
    const p = V(Math.cos(a) * 0.15, altura * 0.72, Math.sin(a) * 0.15);
    o.ramo(V(), p, 0.012, 0.005, color('#5f7a3c'), 3);
    o.folha(mul(p, 0.55), add(p, V(Math.cos(a) * 0.53, altura * 0.2, Math.sin(a) * 0.53)), 0.14, light(color('#2c8a50'), r.range(0, 0.12)), 0.06);
    o.folha(mul(p, 0.8), add(p, V(-Math.sin(a) * 0.4, -0.1, Math.cos(a) * 0.4)), 0.12, color('#3a8f4a'), 0.04);
  }
  return o.mesh();
}
export function capim(seed) {
  const r = new RNG(seed), o = new Oficina();
  for (let i = 0; i < 11; i++) {
    const a = r.range(0, TAU), p = V(r.range(-0.18, 0.18), 0.015, r.range(-0.18, 0.18)), h = r.range(0.15, 0.42);
    o.folha(p, add(p, V(Math.cos(a) * h * 0.65, h, Math.sin(a) * h * 0.65)), 0.022, mix(color('#8fae48'), color('#4f8a36'), r.randf()), 0.01);
  }
  return o.mesh();
}
export function rocha(seed) {
  const r = new RNG(seed), o = new Oficina(), aneis = [];
  for (let j = 0; j < 3; j++) {
    const anel = [];
    for (let i = 0; i < 8; i++) {
      const a = TAU * i / 8, raio = r.range(0.75, 1.04) * (j === 2 ? 0.68 : 1);
      anel.push(V(Math.cos(a) * raio, j * 0.33 + r.range(-0.07, 0.07), Math.sin(a) * raio * 0.72));
    }
    aneis.push(anel);
  }
  for (let i = 0; i < 8; i++) {
    const n = (i + 1) % 8;
    for (let j = 0; j < 2; j++) {
      let cor = mix(color('#7f8077'), color('#8f8c80'), r.randf() * 0.5);
      if (j === 1 && i % 3 !== 0) cor = mix(cor, color('#4f9a3c'), 0.40);
      o.tri(aneis[j][i], aneis[j + 1][i], aneis[j + 1][n], cor);
      o.tri(aneis[j][i], aneis[j + 1][n], aneis[j][n], cor);
    }
    o.tri(aneis[2][i], V(0.05, 0.78), aneis[2][n], color('#87897d'));
  }
  return o.mesh();
}
export function tronco(seed) {
  const r = new RNG(seed), o = new Oficina(), fim = V(3.7, 0.22, 0.14);
  o.ramo(V(0, 0.24), fim, 0.27, 0.19, color('#5e4630'), 11);
  o.ramo(fim, add(fim, V(0.014)), 0.154, 0.15, color('#c4a477'), 11);
  for (let i = 0; i < 4; i++) {
    const p = V(0.6 + i * 0.72, 0.35, 0.04);
    o.ramo(p, add(p, V(0.22, r.range(0.3, 0.6), -0.31)), 0.07, 0.017, color('#6a5036'), 5);
  }
  for (let i = 0; i < 24; i++) {
    const p = V(r.range(0.1, 3.5), 0.49, r.range(-0.09, 0.12));
    o.folha(p, add(p, V(0.19, 0.015, 0.07)), 0.08, color('#5aa23e'), 0.01);
  }
  return o.mesh();
}

export const especies = Object.freeze({ Mata: arvore, Figueira: figueira, Emergente: emergente, Arvoreta: arvoreta, Palmeira: palmeira });
