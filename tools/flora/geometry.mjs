// Port of c9be619^:jogo/mundo3d/natureza/malhas.gd. Units: metres, Y up.
// The PRNG follows PCG32's seeding/step, but Godot's float conversion, colour
// rounding and 32-bit intermediate arithmetic are not guaranteed byte-identical.
import { lugarNaFolha } from '../../web/src/sim/lugar_folha.ts';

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
/**
 * T3: `emRamos` roda o gerador como `emCartoes` (os mesmos cartões e normais
 * do E3) e ainda guarda, por folha, o registro do cartão (`regs`) e o
 * esqueleto (galhos e raminhos), para `tools/flora/t3.mjs` montar a copa de
 * ramos texturizados e billboards. O sorteio é o mesmo: o tronco casa.
 */
let modoRamos = false;
export function emRamos(fn) {
  const antes = modoRamos;
  modoRamos = true;
  try { return emCartoes(fn); } finally { modoRamos = antes; }
}
export function emCartoes(fn) {
  const antes = modoCartoes;
  modoCartoes = true;
  try { return fn(); } finally { modoCartoes = antes; }
}

/**
 * FOLHA CURVA: o cartão da folha em `trechos` pelo comprimento e duas metades, que segue a linha `P(t)` e cai `cai`
 * nas beiras. Chama `tri(pontos, cores, lugares)` por triângulo, com a face de cima horária vista de cima.
 */
export function folhaCurva(tri, { P, lado, meia, cai, trechos, cores, forma }) {
  const aneis = Array.from({ length: trechos + 1 }, (_, i) => {
    const t = i / trechos, c = P(t), l = mul(lado, meia), b = V(0, -cai, 0);
    return { p: [sub(add(c, b), l), c, add(add(c, b), l)], f: [0, 0.5, 1].map(v => lugarNaFolha(forma, t, v)), cor: cores(t) };
  });
  for (let i = 0; i < trechos; i++) for (let k = 0; k < 2; k++) {
    const a = aneis[i], b = aneis[i + 1];
    tri([a.p[k], b.p[k], b.p[k + 1]], [a.cor, b.cor, b.cor], [a.f[k], b.f[k], b.f[k + 1]]);
    tri([a.p[k], b.p[k + 1], a.p[k + 1]], [a.cor, b.cor, a.cor], [a.f[k], b.f[k + 1], a.f[k + 1]]);
  }
}

/** Onde o pé nasce (do raio do fuste): por dentro da face plana dele, de 6 lados ou mais. */
const DENTRO_DA_CASCA = 0.84;
/** Os anéis do pé, do alto (0) à ponta das raízes (1). */
const ALTURAS_DO_PE = [0, 0.34, 0.6, 0.8, 1];
/** O tom da casca onde o pé nasce: a pele que se inclina vê mais céu que o fuste, e sem isto a emenda clareia de repente. */
const TOM_DA_JUNTA = 0.8;

export class Oficina {
  constructor() {
    this.vertices = []; this.cores = []; this.cartoes = modoCartoes; this.grupos = []; this.nCartoes = 0;
    // T2b: o pêndulo por vértice (`p` da malha: queda abaixo do ponto de
    // pendurar, comprimento da cortina e fase), só enquanto `pendulo` está
    // ligado; e os eixos de cada `ramo` (o esqueleto, para os testes).
    this.pend = []; this.pendulo = null; this.segmentos = [];
    this.ramos = modoRamos; this.regs = []; this.emFolha = false; this.emFita = false;
    /** O lugar na folha de cada vértice de `folhaMacia` (esparso: o resto não é folha). */
    this.fo = [];
  }
  /** Fecha um tufo de folhas (vértices desde `inicio`): o centro das normais esféricas. */
  agrupar(inicio) { if (this.cartoes && this.vertices.length > inicio) this.grupos.push([inicio, this.vertices.length]); }
  tri(a, b, c, cor, normal = V()) {
    const cr = cross(sub(b, a), sub(c, a));
    const n = dot(normal, normal) === 0 ? norm(cr) : normal;
    const pts = dot(cr, n) > 0 ? [a, c, b] : [a, b, c];
    const hex = html(cor);
    if (this.ramos && !this.emFolha) this.regs.push({ k: this.emFita ? 'fita' : 'tri', i0: this.vertices.length });
    for (const p of pts) {
      this.vertices.push(p); this.cores.push(hex);
      const q = this.pendulo;
      this.pend.push(q ? [Math.max(0, q.topo - p[1]), q.comprimento, q.fase] : null);
    }
  }
  /**
   * Um trecho de tronco ou de galho. O que começa onde o anterior acabou, com a mesma grossura e os mesmos lados,
   * continua no anel dele, sem degrau nem tampa no meio; a cor varia em volta, de canto a canto. `tampa: false`: sem
   * a ponta fechada.
   */
  ramo(a, b, ra, rb, cor, lados = 7, { tampa = true } = {}) {
    this.segmentos.push([a, b]);
    const eixo = norm(sub(b, a)), volta = Array.from({ length: lados }, (_, i) => TAU * i / lados);
    let u = norm(cross(eixo, V(0, 0, -1)));
    if (dot(u, u) < 0.1) u = norm(cross(eixo, V(1, 0, 0)));
    const fim = this.fimDoRamo, segue = fim && fim.lados === lados && Math.abs(fim.r - ra) < 1e-6 && dot(sub(fim.b, a), sub(fim.b, a)) < 1e-12;
    if (segue) {
      // O primeiro canto sai do primeiro do anel anterior: o trecho não torce.
      const d = sub(fim.raios[0], mul(eixo, dot(fim.raios[0], eixo)));
      if (dot(d, d) > 0.01) u = norm(d);
      if (fim.ate === this.vertices.length) this.encolher(fim.de);
    }
    const v = norm(cross(eixo, u)), raios = volta.map(x => add(mul(u, Math.cos(x)), mul(v, Math.sin(x))));
    const pe = segue ? fim.anel : raios.map(p => add(a, mul(p, ra))), anel = raios.map(p => add(b, mul(p, rb)));
    const tons = volta.map(x => html(cor.map(y => y * (0.89 + 0.06 * Math.sin(x) + 0.04 * Math.sin(2 * x + 1)))));
    const lado = (pontos, n, cs) => {
      const i0 = this.vertices.length;
      this.tri(...pontos, cor, n);
      for (let k = i0; k < i0 + 3; k++) this.cores[k] = cs[pontos.indexOf(this.vertices[k])];
    };
    for (let i = 0; i < lados; i++) {
      const j = (i + 1) % lados, n = norm(add(raios[i], raios[j]));
      lado([pe[i], anel[i], anel[j]], n, [tons[i], tons[i], tons[j]]);
      lado([pe[i], anel[j], pe[j]], n, [tons[i], tons[j], tons[j]]);
    }
    const de = this.vertices.length;
    if (tampa) for (let i = 0; i < lados; i++) this.tri(b, anel[(i + 1) % lados], anel[i], cor, eixo);
    this.fimDoRamo = { b, r: rb, lados, raios, anel, de, ate: this.vertices.length };
  }
  /**
   * O PÉ: uma pele só em volta do fuste, que nasce por dentro da casca e abre em cristas arredondadas, uma por raiz, até
   * a ponta delas no chão. Raiz em tubo lê como peça espetada no tronco. `raizes`: `[de, ponta]` de cada uma, em volta do
   * tronco; `grosso`: a meia largura da crista; `eixo`: os primeiros nós do fuste, que começa com `raio` e perde `perde`
   * dele por nó; `corFim`: a cor na ponta.
   */
  pe(raizes, grosso, { eixo, raio, perde }, cor, corFim = cor) {
    const alto = Math.min(1.3, 0.3 + 1.1 * Math.max(...raizes.map(([a]) => a[1]))), baixo = Math.min(-0.05, ...raizes.map(([, b]) => b[1]));
    const noFuste = y => {
      const f = Math.max(0, y) / eixo[1][1], i = Math.min(eixo.length - 2, Math.floor(f));
      return { c: mix(eixo[i], eixo[i + 1], f - i), r: raio * (1 - perde * f) };
    };
    const voltas = raizes.map(([, b]) => ({ rumo: Math.atan2(b[2], b[0]), longe: Math.hypot(b[0], b[2]), fundo: b[1], torce: Math.sin(b[0] * 9 + b[2] * 7) }))
      .sort((p, q) => p.rumo - q.rumo);
    const aneis = ALTURAS_DO_PE.map(h => {
      const y = alto + (baixo - alto) * h, { c, r } = noFuste(y), por = (a, d, tom) => ({ p: V(c[0] + Math.cos(a) * d, y, c[2] + Math.sin(a) * d), cor: html(mix(cor, corFim, h).map(x => x * tom * (TOM_DA_JUNTA + (1 - TOM_DA_JUNTA) * Math.min(1, h / 0.8)))) });
      return voltas.flatMap(({ rumo, longe, fundo, torce }, i) => {
        // A crista descola da casca devagar e abre mais depressa embaixo, cada raiz no seu passo.
        const s = (alto - y) / (alto - fundo), abriu = s ** 2.6, crista = DENTRO_DA_CASCA * r * (1 + 0.16 * Math.min(1, 2.5 * h)) + ((longe - r) * abriu) / (abriu + (0.5 + 0.15 * torce) * (1 - s)), meia = grosso * (1.05 - 0.5 * h);
        const ombro = Math.max(crista - 0.55 * meia, Math.sqrt(Math.max(0, (DENTRO_DA_CASCA * r) ** 2 - meia * meia))), d = Math.hypot(meia, ombro), n = voltas.length;
        // O ombro para antes do meio do vão: passando dele, as cristas vizinhas se cruzariam.
        const [vem, vai] = [i ? voltas[i - 1].rumo : voltas[n - 1].rumo - TAU, i + 1 < n ? voltas[i + 1].rumo : voltas[0].rumo + TAU].map(v => 0.42 * Math.abs(v - rumo));
        const gira = rumo + 0.12 * torce * h * h, abre = Math.atan2(meia, ombro), meio = (rumo + (i + 1 < n ? voltas[i + 1].rumo : voltas[0].rumo + TAU)) / 2;
        return [por(gira - Math.min(abre, vem), d, 0.89), por(gira, crista, 0.95), por(gira + Math.min(abre, vai), d, 0.89), por(meio, r * (DENTRO_DA_CASCA + 0.2 * h * h), 0.78)];
      });
    });
    const face = (...q) => {
      // Para fora é o lado que a ordem da volta diz: no flanco da crista, a direção do fuste não decide.
      const i0 = this.vertices.length, [a, b, c] = q.map(x => x.p);
      this.tri(a, b, c, cor, norm(cross(sub(c, a), sub(b, a))));
      for (let k = i0; k < i0 + 3; k++) this.cores[k] = q.find(x => x.p === this.vertices[k]).cor;
    };
    for (let j = 0; j + 1 < aneis.length; j++) aneis[j].forEach((_, i) => {
      const k = (i + 1) % aneis[j].length, [A, B, C, D] = [aneis[j][i], aneis[j + 1][i], aneis[j + 1][k], aneis[j][k]];
      face(A, B, C);
      face(A, C, D);
    });
    // A tampa de baixo, na terra: é por ela que a árvore caída acha o meio de cada anel (`centrosDosVertices`).
    const fim = aneis.at(-1).map(x => x.p), meio = mul(fim.reduce((s, p) => add(s, p), V()), 1 / fim.length);
    fim.forEach((p, i) => { const q = fim[(i + 1) % fim.length]; this.tri(meio, p, q, corFim, norm(cross(sub(p, meio), sub(q, meio)))); });
    // No esqueleto, cada raiz é um galho.
    this.segmentos.push(...raizes);
  }
  /** Tira da malha os vértices de `n` em diante (a tampa do ramo que continua). */
  encolher(n) {
    for (const l of [this.vertices, this.cores, this.pend]) l.length = n;
    while (this.regs.length && this.regs.at(-1).i0 >= n) this.regs.pop();
  }
  /** Um triângulo com uma cor por canto, na ordem dada (horária vista de fora), e o lugar de cada canto na folha (`lugarNaFolha`). Só nas plantas baixas: a copa T3 não o lê. */
  triCores(pontos, cores, folha = [0, 0, 0]) {
    for (let k = 0; k < 3; k++) { this.vertices.push(pontos[k]); this.cores.push(html(cores[k])); this.pend.push(null); this.fo[this.vertices.length - 1] = folha[k]; }
  }
  /**
   * FOLHA MACIA: um cartão do tamanho da folha, com a cor do pé (escuro) à ponta (clara). O contorno, a nervura e o
   * bojo quem desenha é o jogo, no pixel (`web/src/folha_recortada.ts`), pela `forma`. `giro` vira a folha em volta do
   * eixo dela.
   */
  folhaMacia(base, ponta, meia, cor, { giro = 0, pe = 0.3, clara = 0.13, forma = 'oval' } = {}) {
    const eixo = sub(ponta, base);
    let lado = norm(cross(eixo, UP));
    if (dot(lado, lado) < 1e-6) lado = V(1, 0, 0);
    lado = add(mul(lado, Math.cos(giro)), mul(norm(cross(lado, eixo)), Math.sin(giro)));
    const l = mul(lado, meia), escura = dark(cor, pe), viva = light(cor, clara), na = (t, v) => lugarNaFolha(forma, t, v);
    this.triCores([sub(base, l), add(ponta, l), add(base, l)], [escura, viva, escura], [na(0, 0), na(1, 1), na(0, 1)]);
    this.triCores([sub(base, l), sub(ponta, l), add(ponta, l)], [escura, viva, viva], [na(0, 0), na(1, 0), na(1, 1)]);
    this.nCartoes++;
  }
  /**
   * VARA em fita por `pontos`, com a meia largura e a cor de cada um. Os primeiros `cruzados` trechos levam uma segunda
   * fita atravessada, para a vara não sumir de canto.
   */
  fitaX(pontos, meias, cores, frente, cruzados = pontos.length - 1) {
    const juntas = pontos.map((p, i) => {
      const eixo = norm(sub(pontos[Math.min(i + 1, pontos.length - 1)], pontos[Math.max(i - 1, 0)]));
      let u = norm(cross(eixo, frente));
      if (dot(u, u) < 1e-6) u = V(1, 0, 0);
      return [u, norm(cross(eixo, u))].map(l => [add(p, mul(l, meias[i])), sub(p, mul(l, meias[i]))]);
    });
    for (let s = 0; s + 1 < pontos.length; s++) {
      this.segmentos.push([pontos[s], pontos[s + 1]]);
      for (let k = 0; k < (s < cruzados ? 2 : 1); k++) {
        const [a, b] = juntas[s][k], [c, d] = juntas[s + 1][k], pe = cores[s], fim = cores[s + 1];
        this.triCores([a, b, d], [pe, pe, fim]);
        this.triCores([d, c, a], [fim, fim, pe]);
      }
    }
  }
  /** T2b: raminho fino como fita de dois triângulos (de frente para `frente`, no plano xz). */
  fita(a, b, largura, cor, frente) {
    this.segmentos.push([a, b]);
    let lado = cross(norm(sub(b, a)), frente);
    lado = dot(lado, lado) < 1e-6 ? V(largura, 0, 0) : mul(norm(lado), largura);
    this.emFita = true;
    this.tri(add(a, lado), sub(a, lado), sub(b, lado), cor, frente);
    this.tri(add(a, lado), sub(b, lado), add(b, lado), cor, frente);
    this.emFita = false;
  }
  folha(base, ponta, largura, cor, dobra = 0.07) {
    const eixo = sub(ponta, base);
    let lado = mul(norm(cross(eixo, UP)), largura);
    if (dot(lado, lado) < 0.000001) lado = V(largura, 0, 0);
    if (this.cartoes) {
      const l = mul(lado, CARTAO.escala);
      const topo = add(ponta, mul(eixo, CARTAO.ponta));
      if (this.ramos) this.regs.push({ k: 'folha', i0: this.vertices.length, base, topo, lado: l, cor: html(cor) });
      this.emFolha = true;
      this.tri(add(base, l), sub(base, l), topo, cor);
      this.emFolha = false;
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
  /** `galhos`: o esqueleto do lenho (T3 o guarda junto da copa; os outros modos o ignoram). */
  mesh(galhos = []) {
    const m = { v: this.vertices.flatMap(p => p.map(round)), c: this.cores, tri: this.cores.length / 3 };
    const normais = this.cartoes && this.nCartoes > 0 ? this.normaisEsfericas() : null;
    if (this.fo.length) m.fo = this.vertices.map((_, i) => this.fo[i] ?? 0);
    if (normais) m.n = normais.flatMap(p => p.map(x => Math.round(x * 1000) / 1000 || 0));
    if (this.pend.some(Boolean)) m.p = this.pend.flatMap(q => (q ?? [0, 0, 0]).map(round));
    if (this.ramos && this.regs.length) {
      Object.defineProperty(m, 't3', {
        enumerable: false,
        value: { regs: this.regs, vertices: this.vertices, cores: this.cores, normais, pend: this.pend, galhos: [...galhos, ...this.segmentos] },
      });
    }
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
function result([lenho, folhas, sombra]) { return { madeira: lenho.mesh(), folhas: folhas.mesh(lenho.segmentos), sombra: sombra.mesh() }; }

export function arvore(seed, simples = false) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#6e5134'), verde = mix(color('#4fa63a'), color('#2d8a46'), r.randf());
  const altura = r.range(8.4, 11.8), raio = r.range(0.16, 0.24), pontos = [V()];
  for (let i = 1; i < 8; i++) {
    pontos.push(V(Math.sin(i * 0.66 + seed) * 0.30, altura * i / 7, Math.cos(i * 0.81 + seed) * 0.23));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.125), raio * (1 - i * 0.125), casca, 9);
  }
  const raizes = [];
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6 + r.range(-0.2, 0.2), pe = V(Math.cos(a), 0, Math.sin(a));
    raizes.push([add(mul(pe, 0.08), V(0, 0.65)), sub(mul(pe, r.range(0.8, 1.4)), V(0, 0.15))]);
  }
  lenho.pe(raizes, raio * 0.5, { eixo: pontos, raio, perde: 0.125 }, casca, dark(casca, 0.14));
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

/**
 * T2b (operador, 2026-12-14): a tília no lugar da figueira, mesmo papel
 * (árvore grande de mata e campo). Fuste curto e grosso com raiz aberta,
 * 4–5 pernadas que sobem íngremes e abrem em galhos até a casca de uma
 * **copa larga em domo** que desce baixa nas bordas; tufos na casca, no
 * meio de cada galho (miolo cheio, sem funil) e no topo. Folha larga
 * (coração). As pontas de galho viram `ancoras`: a **flor de verão** pela
 * camada de fruto do jogo (`web/src/sim/frutos.ts`).
 */
export function tilia(seed) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts, ancoras = [];
  const casca = color('#5e4c3c'), verde = mix(color('#3c8636'), color('#4e9a3e'), r.randf());
  const altura = r.range(8.6, 9.6), raio = r.range(0.30, 0.37), fuste = r.range(2.5, 2.9);
  const largura = r.range(4.3, 4.7), centroY = fuste + r.range(2.5, 2.8), alto = altura - centroY;
  const pontos = [V()];
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    pontos.push(V(Math.sin(t * 2.1 + seed) * 0.12, fuste * t, Math.cos(t * 1.6 + seed) * 0.10));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.06), raio * (1 - i * 0.06), casca, 8);
  }
  const raizes = [];
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6 + r.range(-0.2, 0.2), pe = V(Math.cos(a), 0, Math.sin(a));
    const sobe = V(Math.sin(a * 0.8) * 0.08, r.range(0.8, 1.2), Math.cos(a * 0.9) * 0.08);
    raizes.push([sobe, add(mul(pe, r.range(1.1, 1.6)), V(0, 0.02))]);
  }
  lenho.pe(raizes, raio * 0.42, { eixo: pontos, raio, perde: 0.06 }, casca, dark(casca, 0.12));
  // Ponto da casca do domo pela direção (azimute, elevação): a copa é um
  // semi-elipsoide largo que desce abaixo do centro nas bordas.
  const casco = (az, el) => V(Math.cos(az) * Math.cos(el) * largura, centroY + Math.sin(el) * (el > 0 ? alto : alto * 0.9), Math.sin(az) * Math.cos(el) * largura);
  const topoFuste = pontos.at(-1), nPernadas = r.integer(4, 5);
  for (let p = 0; p < nPernadas; p++) {
    const a = TAU * p / nPernadas + r.range(-0.25, 0.25), radial = V(Math.cos(a), 0, Math.sin(a));
    const fim = add(topoFuste, add(mul(radial, largura * r.range(0.30, 0.38)), V(0, r.range(2.0, 2.5))));
    lenho.ramo(topoFuste, fim, raio * 0.66, raio * 0.36, casca, 7);
    // Miolo: um tufo no fim da pernada, dentro do domo.
    massa(folhas, sombra, r, add(fim, V(0, 0.3)), r.range(0.8, 0.95), 18, 0.44, 0.56, dark(verde, 0.04), 0.5, 0.7);
    for (let k = 0; k < 4; k++) {
      // Quatro galhos por pernada, em leque: da borda baixa (k = 0) ao alto.
      const az = a + (k % 2 === 0 ? -1 : 1) * r.range(0.25, 0.55), el = -0.32 + k * 0.36 + r.range(-0.08, 0.08);
      const ponta = casco(az, el), meio = add(lerp(fim, ponta, 0.5), V(0, 0.25 + 0.2 * (k === 0)));
      lenho.ramo(fim, meio, raio * 0.30, raio * 0.16, casca, 5);
      lenho.ramo(meio, ponta, raio * 0.16, 0.02, casca, 4);
      massa(folhas, sombra, r, ponta, r.range(0.85, 1.05), 18, 0.50, 0.64, verde, 0.45, 0.66);
      massa(folhas, sombra, r, lerp(fim, ponta, 0.3), r.range(0.70, 0.85), 14, 0.48, 0.62, dark(verde, 0.03), 0.5, 0.66);
      // Duas pontas de galho por pernada florescem (as do alto e as do lado).
      if (k >= 1 && k <= 2) ancoras.push(ponta.map(round));
    }
  }
  // Líder curto e o topo do domo.
  const lider = add(topoFuste, V(0, altura - 1.4 - fuste));
  lenho.ramo(topoFuste, lider, raio * 0.55, 0.05, casca, 7);
  for (let j = 0; j < 5; j++) {
    const az = TAU * j / 5 + r.range(-0.3, 0.3), ponta = casco(az, r.range(0.95, 1.2));
    lenho.ramo(lider, ponta, raio * 0.16, 0.02, casca, 4);
    massa(folhas, sombra, r, ponta, r.range(0.85, 1.0), 18, 0.50, 0.64, verde, 0.35, 0.66);
    if (j % 2 === 0) ancoras.push(ponta.map(round));
  }
  massa(folhas, sombra, r, add(lider, V(0, 0.25)), r.range(0.8, 0.95), 16, 0.44, 0.56, verde, 0.3, 0.7);
  // Miolo do domo: tufos em volta do líder, entre as pernadas (sem funil).
  for (let j = 0; j < 3; j++) {
    const az = TAU * j / 3 + r.range(-0.3, 0.3), centro = add(lerp(topoFuste, lider, 0.45 + 0.2 * j), V(Math.cos(az) * 0.9, 0, Math.sin(az) * 0.9));
    lenho.ramo(lerp(topoFuste, lider, 0.4 + 0.2 * j), centro, raio * 0.14, 0.02, casca, 4);
    massa(folhas, sombra, r, centro, r.range(0.8, 0.95), 18, 0.44, 0.56, dark(verde, 0.05), 0.45, 0.7);
  }
  return { ...result(parts), ancoras };
}

/**
 * T2b (operador, 2026-12-14): a bétula no lugar da emergente, mesmo papel (a
 * árvore alta que passa da mata) e a que segue nas faixas frias do GL3.
 * Tronco alto e fino de **casca branca**, de uma cor só: os riscos, as
 * manchas e o pé gretado são do shader (`web/src/casca_betula.ts`); galhos finos que sobem e arqueiam, com raminhos
 * pendentes de folha pequena e clara; copa estreita e oval nos dois terços
 * de cima.
 */
export function betula(seed) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const branca = color('#e8e4d8'), pe = color('#5a524a');
  const galho = color('#5b4c42'), verde = mix(color('#79bb48'), color('#90c757'), r.randf());
  const altura = r.range(13.2, 14.6), raio = r.range(0.17, 0.20), nSeg = 14, pontos = [V()];
  for (let i = 1; i <= nSeg; i++) {
    const t = i / nSeg;
    pontos.push(V(Math.sin(t * 2.6 + seed) * 0.16, altura * 0.97 * t, Math.cos(t * 2.0 + seed) * 0.12));
    // Os sorteios da cor antiga ficam: tirá-los mudaria os galhos e a copa.
    if (pontos[i][1] >= 1.1 && r.randf() >= 0.35) r.range(0, 0.05);
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.055), raio * (1 - i * 0.055), branca, 6);
  }
  const raizes = [];
  for (let i = 0; i < 4; i++) {
    const a = TAU * i / 4 + r.range(-0.3, 0.3), dir = V(Math.cos(a), 0, Math.sin(a));
    raizes.push([add(mul(dir, 0.04), V(0, 0.45)), sub(mul(dir, r.range(0.5, 0.75)), V(0, 0.1))]);
  }
  lenho.pe(raizes, raio * 0.45, { eixo: pontos, raio, perde: 0.055 }, branca, pe);
  const nGalhos = 12;
  for (let g = 0; g < nGalhos; g++) {
    const t = g / (nGalhos - 1), a = g * 2.399 + r.range(-0.3, 0.3), radial = V(Math.cos(a), 0, Math.sin(a));
    const nivel = Math.min(nSeg - 1, Math.round(nSeg * (0.4 + 0.52 * t)));
    const base = pontos[nivel];
    // Copa oval: galhos do meio mais longos, os de baixo e do topo curtos.
    const alcance = (1.2 + 1.8 * Math.sin(Math.PI * (0.25 + 0.75 * t))) * r.range(0.9, 1.1);
    const sobe = alcance * r.range(0.75, 1.0);
    const meio = add(add(base, mul(radial, alcance * 0.45)), V(0, sobe * 0.6));
    const ponta = add(add(base, mul(radial, alcance)), V(0, sobe * 0.7));
    lenho.ramo(base, meio, raio * 0.32, 0.03, mix(branca, galho, 0.4), 4);
    lenho.ramo(meio, ponta, 0.03, 0.008, galho, 3);
    // Raminhos que pendem do galho, com folhas pequenas ao longo deles.
    for (let j = 0; j < 3; j++) {
      const origem = aoLongo([base, meio, ponta], 0.35 + j * 0.28), giro = a + (j - 1) * 0.75 + r.range(-0.25, 0.25);
      const fim = add(origem, V(Math.cos(giro) * 0.6, -r.range(0.8, 1.25), Math.sin(giro) * 0.6));
      lenho.fita(origem, fim, 0.008, galho, radial);
      const inicio = folhas.vertices.length;
      for (let k = 0; k < 10; k++) {
        const p = lerp(origem, fim, 0.06 + k * 0.095), lado = giro + (k % 2 === 0 ? 1 : -1) * r.range(0.8, 1.7), tam = r.range(0.34, 0.46);
        const dest = add(p, V(Math.cos(lado) * tam, -tam * r.range(0.2, 0.6), Math.sin(lado) * tam));
        folhas.folha(p, dest, tam * 0.36, light(verde, r.range(0, 0.14)), 0.03);
      }
      proxy(sombra, folhas, inicio);
    }
  }
  // Topo: raminhos curtos em volta do líder.
  const topo = pontos.at(-1);
  for (let j = 0; j < 4; j++) {
    const a = TAU * j / 4 + r.range(-0.3, 0.3), base = pontos[nSeg - 1 - j % 2];
    const fim = add(base, V(Math.cos(a) * 0.6, r.range(0.2, 0.5), Math.sin(a) * 0.6));
    lenho.ramo(base, fim, 0.02, 0.005, galho, 3);
    const inicio = folhas.vertices.length;
    for (let k = 0; k < 9; k++) {
      const p = lerp(base, fim, 0.1 + k * 0.1), lado = a + (k % 2 === 0 ? 1.2 : -1.2), tam = r.range(0.2, 0.28);
      folhas.folha(p, add(p, V(Math.cos(lado) * tam, tam * 0.2, Math.sin(lado) * tam)), tam * 0.36, light(verde, r.range(0.04, 0.16)), 0.03);
    }
    proxy(sombra, folhas, inicio);
  }
  lenho.ramo(pontos[nSeg - 1], add(topo, V(0, 0.5)), raio * 0.2, 0.006, galho, 4);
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

/**
 * T2 (2026-12-14): o salgueiro da beira, no lugar da palmeira. Tronco curto e
 * grosso que abre em 3–4 pernadas; delas saem arcos de galho que sobem, viram
 * e caem em cortinas de raminhos até perto do chão, com folha estreita e
 * clara ao longo de cada raminho. A curva sobre a água vem do jogo (L5).
 */
export function salgueiro(seed) {
  const r = new RNG(seed), parts = treeParts(), [lenho, folhas, sombra] = parts;
  const casca = color('#6a5a44'), verde = mix(color('#8db04a'), color('#6f9e3e'), r.randf());
  const altura = r.range(6.6, 8.2), raio = r.range(0.20, 0.25), fuste = altura * r.range(0.30, 0.36);
  const pontos = [V()];
  for (let i = 1; i <= 4; i++) {
    const t = i / 4;
    pontos.push(V(Math.sin(t * 2.1 + seed) * 0.10, fuste * t, Math.cos(t * 1.7 + seed) * 0.08));
    lenho.ramo(pontos[i - 1], pontos[i], raio * (1 - (i - 1) * 0.07), raio * (1 - i * 0.07), casca, 8);
  }
  const raizes = [];
  for (let i = 0; i < 5; i++) {
    const a = TAU * i / 5 + r.range(-0.25, 0.25), pe = V(Math.cos(a), 0, Math.sin(a));
    raizes.push([add(mul(pe, 0.06), V(0, 0.45)), sub(mul(pe, r.range(0.55, 0.85)), V(0, 0.12))]);
  }
  lenho.pe(raizes, raio * 0.45, { eixo: pontos, raio, perde: 0.07 }, casca, dark(casca, 0.14));
  const topoFuste = pontos.at(-1), nPernadas = r.integer(3, 4);
  const raminho = mix(dark(casca, 0.1), verde, 0.35);
  let nCortinas = 0;
  for (let p = 0; p < nPernadas; p++) {
    const a = TAU * p / nPernadas + r.range(-0.35, 0.35), radial = V(Math.cos(a), 0, Math.sin(a));
    const fim = add(topoFuste, add(mul(radial, r.range(0.7, 1.0)), V(0, altura * r.range(0.26, 0.32))));
    lenho.ramo(topoFuste, fim, raio * 0.62, raio * 0.3, casca, 6);
    for (let k = 0; k < 3; k++) {
      const giro = a + (k - 1) * r.range(0.6, 0.9), dir = V(Math.cos(giro), 0, Math.sin(giro));
      const alcance = r.range(1.6, 2.3), sobe = altura - fim[1] + r.range(-0.4, 0.1);
      // Arco: sobe para fora, faz a crista a 40% e desce na ponta (a "fonte").
      const arco = [fim];
      for (let s = 1; s <= 4; s++) {
        const t = s / 4, y = sobe * (Math.sin(Math.min(1, t / 0.4) * Math.PI / 2) - 0.55 * Math.max(0, (t - 0.4) / 0.6) ** 2);
        arco.push(add(fim, add(mul(dir, alcance * t), V(0, y))));
        lenho.ramo(arco[s - 1], arco[s], 0.055 * (1 - 0.6 * (s - 1) / 4), 0.055 * (1 - 0.6 * s / 4), casca, 4);
      }
      // T2b: folhas AO LONGO do arco (base no galho), pendendo para os lados;
      // antes um tufo solto cobria a crista longe do galho.
      const inicioArco = folhas.vertices.length;
      for (let j = 0; j < 12; j++) {
        const base = aoLongo(arco, 0.12 + 0.88 * j / 11);
        for (const sinal of [-1, 1]) {
          const ang = giro + sinal * r.range(0.8, 1.6), tam = r.range(0.26, 0.36);
          const dest = add(base, V(Math.cos(ang) * tam * 0.5, -tam * 0.8, Math.sin(ang) * tam * 0.5));
          folhas.folha(base, dest, tam * 0.16, light(verde, r.range(0, 0.1)), 0.02);
        }
      }
      proxy(sombra, folhas, inicioArco);
      // Cortina: raminhos que nascem NO arco (antes na corda entre dois pontos
      // dele, com um desvio de lado: soltos do galho) e caem quase retos até
      // perto do chão, com o raminho visível e as folhas presas nele. Cada
      // cortina grava o pêndulo (`p`) que o jogo balança com a brisa.
      for (let c = 0; c < 5; c++) {
        const origem = aoLongo(arco, 0.3 + c * 0.175);
        const queda = Math.max(1.2, origem[1] * r.range(0.6, 0.78));
        const fundo = add(origem, add(mul(dir, r.range(0.1, 0.25)), V(0, -queda)));
        folhas.pendulo = { topo: origem[1], comprimento: queda, fase: (nCortinas++ * 2.399) % TAU };
        const inicioFolhas = folhas.vertices.length;
        folhas.fita(origem, fundo, 0.012, raminho, dir);
        for (let j = 1; j <= 10; j++) {
          const t = (j - 0.4) / 10;
          const p2 = lerp(origem, fundo, t);
          const tam = r.range(0.26, 0.36) * (1 - 0.3 * t);
          for (const sinal of [-1, 1]) {
            const ang = giro + sinal * r.range(0.9, 1.9);
            const dest = add(p2, V(Math.cos(ang) * tam * 0.4, -tam, Math.sin(ang) * tam * 0.4));
            folhas.folha(p2, dest, tam * 0.16, light(verde, r.range(0, 0.14) + 0.06 * t), 0.02);
          }
        }
        folhas.pendulo = null;
        proxy(sombra, folhas, inicioFolhas);
      }
    }
    // Coroa: folhas na metade de cima da pernada (antes um tufo solto acima dela).
    const inicioCoroa = folhas.vertices.length;
    for (let j = 0; j < 8; j++) {
      const base = lerp(topoFuste, fim, 0.45 + 0.55 * j / 7);
      for (const sinal of [-1, 1]) {
        const ang = a + sinal * r.range(0.7, 1.7), tam = r.range(0.28, 0.38);
        const dest = add(base, V(Math.cos(ang) * tam * 0.7, tam * 0.35, Math.sin(ang) * tam * 0.7));
        folhas.folha(base, dest, tam * 0.16, light(verde, r.range(0.02, 0.12)), 0.02);
      }
    }
    proxy(sombra, folhas, inicioCoroa);
  }
  // O esqueleto (eixos de galho e raminho) não vai ao asset: serve aos testes.
  return { ...result(parts), esqueleto: { lenho: lenho.segmentos, raminhos: folhas.segmentos } };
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
/**
 * V3b (operador, 2026-12-14): a planta do sub-bosque abre na passagem como a
 * samambaia do L15 — em grupos rígidos que giram pela base. A forma dela são
 * `SUB_BOSQUE_HASTES` hastes de pé, cada uma com duas folhas, todas saindo do
 * mesmo pé (`SUB_BOSQUE_PIVO`): cada haste com as folhas é UM grupo. A malha
 * leva `fr` (o grupo de cada triângulo), `frondes` (o centro de cada grupo,
 * relativo ao pivô) e `pivo`, como a `samambaiaEstilo`. `hastesDoSubBosque`
 * também dá os grupos às malhas históricas `Sub_bosque_*` do `flora.json`,
 * que vêm do mesmo gerador (mesma ordem: a haste e as duas folhas, haste por
 * haste); a geometria não muda.
 */
export const SUB_BOSQUE_HASTES = 7;
export const SUB_BOSQUE_PIVO = [0, 0, 0];
export function hastesDoSubBosque(malha) {
  return emHastes(malha, SUB_BOSQUE_HASTES, SUB_BOSQUE_PIVO);
}
/** A malha feita de `hastes` hastes seguidas, com o mesmo número de triângulos, com os grupos delas (`fr`, `frondes`, `pivo`). */
function emHastes(malha, hastes, pivo) {
  const tri = malha.c.length / 3;
  if (!Number.isInteger(tri) || tri % hastes) throw new Error(`${tri} triângulos não dividem em ${hastes} hastes`);
  const porHaste = tri / hastes;
  const fr = Array.from({ length: tri }, (_, t) => Math.floor(t / porHaste));
  const frondes = Array.from({ length: hastes }, (_, g) => {
    const soma = [0, 0, 0];
    for (let k = g * porHaste * 3; k < (g + 1) * porHaste * 3; k++) for (let e = 0; e < 3; e++) soma[e] += malha.v[k * 3 + e];
    return soma.map((s, e) => round(s / (porHaste * 3) - pivo[e]));
  });
  return { ...malha, fr, frondes, pivo: pivo.slice() };
}
export function sub_bosque(seed) {
  return hastesDoSubBosque(subBosqueMalha(seed));
}
function subBosqueMalha(seed) {
  const r = new RNG(seed), o = new Oficina();
  for (let i = 0; i < SUB_BOSQUE_HASTES; i++) {
    const a = TAU * i / 7 + r.range(-0.3, 0.3), altura = r.range(0.45, 1.2);
    const p = V(Math.cos(a) * 0.15, altura * 0.72, Math.sin(a) * 0.15);
    o.ramo(V(), p, 0.012, 0.005, color('#5f7a3c'), 3);
    o.folha(mul(p, 0.55), add(p, V(Math.cos(a) * 0.53, altura * 0.2, Math.sin(a) * 0.53)), 0.14, light(color('#2c8a50'), r.range(0, 0.12)), 0.06);
    o.folha(mul(p, 0.8), add(p, V(-Math.sin(a) * 0.4, -0.1, Math.cos(a) * 0.4)), 0.12, color('#3a8f4a'), 0.04);
  }
  return o.mesh();
}
/** A mesma planta no estilo novo: os pecíolos e as folhas nos mesmos lugares, cada folha um arco inteiro (`folhaCurva`). */
export function subBosqueEstilo(seed) {
  const r = new RNG(seed), o = new OficinaSuave(), talo = color('#5f7a3c'), cupula = p => norm(V(p[0] * 0.9, 1, p[2] * 0.9));
  for (let i = 0; i < SUB_BOSQUE_HASTES; i++) {
    const a = TAU * i / 7 + r.range(-0.3, 0.3), altura = r.range(0.45, 1.2), dir = V(Math.cos(a), 0, Math.sin(a)), lado = V(-Math.sin(a), 0, Math.cos(a));
    const p = V(dir[0] * 0.15, altura * 0.72, dir[2] * 0.15);
    for (let k = 0; k < 3; k++) {
      const u = [0, 1].map(n => TAU * (k + n) / 3 + a), c = u.map(x => V(Math.cos(x), 0, Math.sin(x))), fora = norm(add(c[0], c[1]));
      const [b0, b1, t0, t1] = [mul(c[0], 0.013), mul(c[1], 0.013), add(p, mul(c[0], 0.007)), add(p, mul(c[1], 0.007))], pe = dark(talo, 0.2), ns = q => q.map(x => c[x]);
      o.tri(b0, t0, t1, [pe, talo, talo], fora, ns([0, 0, 1]));
      o.tri(b0, t1, b1, [pe, talo, pe], fora, ns([0, 1, 1]));
    }
    for (const [pe, ponta, meia, cor] of [
      [mul(p, 0.55), add(p, V(dir[0] * 0.53, altura * 0.2, dir[2] * 0.53)), 0.15, light(color('#2f8a42'), r.range(0, 0.12))],
      [mul(p, 0.8), add(p, V(lado[0] * 0.4, -0.1, lado[2] * 0.4)), 0.13, color('#3f9140')],
    ]) {
      const eixo = sub(ponta, pe), l = norm(cross(eixo, UP)), comp = Math.hypot(...eixo);
      // Sobe e depois verga: o arco passa por cima da reta do pé à ponta.
      const P = t => add(add(pe, mul(eixo, t)), V(0, comp * 0.34 * (Math.sin(Math.PI * Math.pow(t, 0.8)) - 0.35 * t), 0));
      folhaCurva(([x, y, z], cores, lugares) => {
        let f = norm(cross(sub(y, x), sub(z, x)));
        if (f[1] < 0) f = mul(f, -1);
        // A normal é a da curva em cada ponto, não a da face: a folha não dobra como papel.
        o.tri(x, y, z, cores, f, [x, y, z].map((q, n) => {
          const t = Math.floor((lugares[n] % 64) / 3) / 12, c = norm(cross(l, sub(P(Math.min(t + 0.04, 1)), P(Math.max(t - 0.04, 0)))));
          return norm(lerp(cupula(q), c[1] < 0 ? mul(c, -1) : c, 0.6));
        }), lugares);
      }, { P, lado: l, meia, cai: meia * 0.3, trechos: 3, forma: 'larga', cores: t => mix(dark(cor, 0.3), light(cor, 0.1), t) });
    }
  }
  return emHastes({ ...o.mesh(), fo: Array.from(o.vertices, (_, i) => o.fo[i] ?? 0) }, SUB_BOSQUE_HASTES, SUB_BOSQUE_PIVO);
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

export const especies = Object.freeze({ Mata: arvore, Tilia: tilia, Betula: betula, Arvoreta: arvoreta, Salgueiro: salgueiro });

// --- E4: samambaia, rocha e tronco caído do estilo novo ---------------------

/**
 * Estilo novo (E4): malha com cor e normal POR VÉRTICE. A cor pinta
 * gradientes (base escura, topo e ponta claros) e a normal vem pronta ou de
 * `suavizar`: a silhueta continua low poly e o sombreamento entre facetas é
 * macio (nada de "vidro lapidado"). Não toca na `Oficina` das outras malhas.
 */
export const SUAVE = Object.freeze({ vinco: 62, facetas: 0.28 });
export class OficinaSuave {
  constructor() { this.vertices = []; this.cores = []; this.normais = []; this.fo = []; }
  /**
   * `cores`: uma cor ou três (por vértice). `fora`: o lado da frente (mesma
   * convenção da `Oficina`: horário visto de fora; o jogo inverte).
   * `normais`: três normais prontas, ou nada para `suavizar` calcular.
   */
  tri(a, b, c, cores, fora, normais = null, folha = null) {
    const ordem = dot(cross(sub(b, a), sub(c, a)), fora) > 0 ? [0, 2, 1] : [0, 1, 2];
    const pts = [a, b, c], cs = Array.isArray(cores[0]) ? cores : [cores, cores, cores];
    for (const k of ordem) {
      this.vertices.push(pts[k]);
      this.cores.push(html(cs[k]));
      this.normais.push(normais ? norm(normais[k]) : null);
      if (folha) this.fo[this.vertices.length - 1] = folha[k];
    }
  }
  /**
   * Normal de quina para os vértices sem normal: média (por área) das faces que
   * dividem a posição e não dobram mais que `vinco` graus, misturada à própria
   * face por `facetas` (0 = liso, 1 = facetado).
   */
  suavizar(vinco = SUAVE.vinco, facetas = SUAVE.facetas) {
    const limite = Math.cos(vinco * Math.PI / 180), faces = [];
    for (let t = 0; t < this.vertices.length; t += 3) {
      const [a, b, c] = this.vertices.slice(t, t + 3), cr = cross(sub(c, a), sub(b, a));
      faces.push({ n: norm(cr), area: Math.hypot(...cr) });
    }
    const chave = p => p.map(round).join(','), porPos = new Map();
    this.vertices.forEach((p, i) => {
      const k = chave(p);
      if (!porPos.has(k)) porPos.set(k, []);
      porPos.get(k).push(i);
    });
    this.normais = this.normais.map((pronta, i) => {
      if (pronta) return pronta;
      const f = faces[Math.floor(i / 3)].n;
      let soma = V();
      for (const j of porPos.get(chave(this.vertices[i]))) {
        const g = faces[Math.floor(j / 3)];
        if (dot(g.n, f) >= limite) soma = add(soma, mul(g.n, g.area));
      }
      const n = norm(lerp(norm(soma), f, facetas));
      return dot(n, n) ? n : f;
    });
  }
  mesh() {
    if (this.normais.some(n => !n)) this.suavizar();
    return {
      v: this.vertices.flatMap(p => p.map(round)),
      c: this.cores,
      n: this.normais.flatMap(p => p.map(x => Math.round(x * 1000) / 1000 || 0)),
      tri: this.cores.length / 3,
    };
  }
}

/**
 * Samambaia (E4): roseta de frondes em arco, cada uma com um raque fino e
 * pares de folíolos de UM triângulo (facetados), maiores no terço de baixo e
 * curtos na ponta. Folíolo escuro no raque e claro na ponta, frondes de fora
 * mais claras. Normais de cúpula (para cima e para fora da touceira) com um
 * pouco da face; a frente fica para cima, então o avesso visto de baixo
 * escurece como uma folha de verdade. ~45% dos triângulos da histórica.
 *
 * L15 (B28): as 8 frondes formam `SAMAMBAIA_GRUPOS` grupos de duas vizinhas,
 * que o jogo gira cada um INTEIRO pela base (`web/src/sim/fronde.ts`). A
 * malha leva `fr` (o grupo de cada triângulo), `frondes` (o centro de cada
 * grupo, relativo ao pivô) e `pivo` (a base comum das frondes, P(0)). A
 * geometria e o sorteio são os de antes.
 */
export const SAMAMBAIA_GRUPOS = 4;
export const SAMAMBAIA_PIVO = [0, 0.06, 0];
export function samambaiaEstilo(seed) {
  const r = new RNG(seed), o = new OficinaSuave();
  const escuro = color('#2f6a2f'), claro = color('#7fa64e');
  const cupula = p => norm(V(p[0] * 0.65, 1, p[2] * 0.65));
  const nFrondes = 8, porGrupo = nFrondes / SAMAMBAIA_GRUPOS;
  const fr = [];
  for (let i = 0; i < nFrondes; i++) {
    const antes = o.vertices.length / 3;
    const ang = TAU * i / nFrondes + r.range(-0.2, 0.2);
    const radial = V(Math.cos(ang), 0, Math.sin(ang)), lateral = V(-Math.sin(ang), 0, Math.cos(ang));
    const L = r.range(0.8, 1.3), sobe = r.range(0.45, 0.58), tom = r.range(-0.05, 0.05);
    const P = t => add(mul(radial, L * t), V(0, 0.06 + Math.sin(t * 2.4) * L * sobe - t * t * L * 0.1));
    const folha = ([a, b, c], cores, lugares) => {
      let f = norm(cross(sub(b, a), sub(c, a)));
      if (f[1] < 0) f = mul(f, -1);
      o.tri(a, b, c, cores, f, [a, b, c].map(p => lerp(cupula(p), f, 0.25)), lugares);
    };
    folhaCurva(folha, { P, lado: lateral, meia: L * 0.27, cai: L * 0.07, trechos: 6, forma: 'fronde', cores: t => mix(escuro, claro, Math.max(0, Math.min(1, 0.12 + t * 0.7 + tom))) });
    for (let k = antes; k < o.vertices.length / 3; k++) fr.push(Math.floor(i / porGrupo));
  }
  const malha = { ...o.mesh(), fo: Array.from(o.vertices, (_, i) => o.fo[i] ?? 0) };
  // O centro de cada grupo: a média dos vértices (já arredondados), menos o pivô.
  const frondes = Array.from({ length: SAMAMBAIA_GRUPOS }, (_, g) => {
    const soma = [0, 0, 0];
    let n = 0;
    fr.forEach((gt, t) => {
      if (gt !== g) return;
      for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) soma[e] += malha.v[(t * 3 + k) * 3 + e];
      n += 3;
    });
    return soma.map((s, e) => round(s / n - SAMAMBAIA_PIVO[e]));
  });
  return { ...malha, fr, frondes, pivo: SAMAMBAIA_PIVO.slice() };
}

/**
 * Rocha (E4): pedra baixa de 8 lados em quatro anéis, com um anel de chanfro
 * entre o flanco e o topo quase plano (laje quando `forma` é alta). Base
 * escura e enterrada, topo claro, uma mancha de musgo em parte das pedras.
 * Normais de quina macias (`suavizar`).
 */
export function rochaEstilo(seed, opcoes = {}) {
  const r = new RNG(seed), o = new OficinaSuave(), lados = 8;
  const forma = r.randf(), alt = 0.8 - forma * 0.28, largo = 1 + forma * 0.12, achata = r.range(0.66, 0.78);
  const inclina = r.range(-0.1, 0.1), pedra = mix(color('#878d8c'), color('#9b9a92'), r.randf());
  const musgo = r.randf() < 0.7, inicioMusgo = r.integer(0, lados - 1), largMusgo = r.integer(2, 4);
  const angs = Array.from({ length: lados }, (_, i) => TAU * i / lados + r.range(-0.14, 0.14));
  const raios = Array.from({ length: lados }, () => r.range(0.82, 1.04));
  const perfil = [[-0.1, 0.97], [0.4, 1], [0.76, 0.88 + forma * 0.05], [0.96, 0.6 + forma * 0.2]];
  const tons = [dark(pedra, 0.38), dark(pedra, 0.1), light(pedra, 0.06), light(pedra, 0.13)];
  const aneis = perfil.map(([fy, fr], j) => angs.map((ang, i) => {
    const rad = raios[i] * fr * (j ? r.range(0.96, 1.04) : 1);
    const x = Math.cos(ang) * rad * largo, z = Math.sin(ang) * rad * achata;
    return V(x, fy * alt + (j > 1 ? r.range(-0.025, 0.025) : 0) + inclina * x * fy, z);
  }));
  const cor = (j, i) => {
    // GL3a: líquen em crosta (manchas pálidas e alaranjadas no topo) no lugar do musgo.
    if (opcoes.liquen) return corLiquen(tons[j], j, i, seed);
    const d = (i - inicioMusgo + lados) % lados;
    const verde = musgo && j >= 2 && d < largMusgo ? (j === 2 ? 0.6 : 0.4) : 0;
    return mix(tons[j], color('#6c9a44'), verde);
  };
  for (let i = 0; i < lados; i++) {
    const n = (i + 1) % lados;
    for (let j = 0; j < 3; j++) {
      const q = [aneis[j][i], aneis[j + 1][i], aneis[j + 1][n], aneis[j][n]];
      const meio = mul(q.reduce(add), 0.25), fora = norm(V(meio[0], j * 0.6, meio[2]));
      o.tri(q[0], q[1], q[2], [cor(j, i), cor(j + 1, i), cor(j + 1, n)], fora);
      o.tri(q[0], q[2], q[3], [cor(j, i), cor(j + 1, n), cor(j, n)], fora);
    }
  }
  const topo = V(r.range(-0.06, 0.06), alt * 0.99 + 0.02, r.range(-0.05, 0.05)), corTopo = light(pedra, 0.17);
  for (let i = 0; i < lados; i++) {
    const n = (i + 1) % lados;
    o.tri(aneis[3][i], topo, aneis[3][n], [cor(3, i), corTopo, cor(3, n)], UP);
  }
  o.suavizar(50, 0.42);
  return o.mesh();
}

/** GL3a: a crosta de líquen da rocha fria — sem sorteio (a forma da rocha é a mesma). */
function corLiquen(tom, j, i, seed) {
  if (j < 1) return tom;
  const h = Math.abs(Math.sin((i + 1) * 12.9898 + j * 78.233 + seed * 0.0137) * 43758.5453) % 1;
  if (h < 0.42) return mix(tom, color('#b9bf9c'), j === 1 ? 0.45 : 0.7);
  if (h < 0.58 && j >= 2) return mix(tom, color('#c98a3a'), 0.6);
  return tom;
}

/**
 * Tronco caído (E4): cilindro de 8 lados com chanfro nas duas pontas, topo
 * de madeira clara com um anel de crescimento, três tocos de galho quebrado e
 * manchas de musgo deitadas em cima. Casca mais clara em cima e escura
 * embaixo. Mesmo comprimento e raio do histórico.
 */
export function troncoCaidoEstilo(seed) {
  const r = new RNG(seed), o = new OficinaSuave(), k = 8, L = 3.7;
  const casca = color('#77492c'), cerne = color('#d3a875'), anel = color('#9c6e45'), miolo = color('#bb8f5d');
  const centro = t => V(L * t, 0.24 - 0.02 * t + Math.sin(t * Math.PI) * 0.03, 0.14 * t + Math.sin(t * 2.4) * 0.035);
  const raioEm = t => 0.27 + (0.19 - 0.27) * t;
  const sulcos = Array.from({ length: k }, () => r.range(0.93, 1.05));
  const angs = Array.from({ length: k }, (_, i) => TAU * (i + 0.5) / k);
  const radial = a => V(0, Math.cos(a), Math.sin(a));
  const corCasca = (i, t) => {
    const cima = 0.5 + 0.5 * Math.cos(angs[i]);
    return light(dark(casca, 0.34 * (1 - cima)), 0.1 * cima + 0.04 * Math.sin(t * 11 + i));
  };
  const anelEm = (t, s, sulco = true) => angs.map((a, i) => add(centro(t), mul(radial(a), raioEm(t) * s * (sulco ? sulcos[i] : 1))));
  const chanfro = 0.07 / L;
  const corpo = [0, 0.34, 0.67, 1].map(t => chanfro + t * (1 - 2 * chanfro));
  const aneisCorpo = corpo.map(t => anelEm(t, 1));
  for (let b = 0; b < corpo.length - 1; b++) {
    for (let i = 0; i < k; i++) {
      const n = (i + 1) % k, A = aneisCorpo[b], B = aneisCorpo[b + 1];
      const fora = radial((angs[i] + angs[n] + (n ? 0 : TAU)) / 2);
      o.tri(A[i], B[i], B[n], [corCasca(i, corpo[b]), corCasca(i, corpo[b + 1]), corCasca(n, corpo[b + 1])], fora);
      o.tri(A[i], B[n], A[n], [corCasca(i, corpo[b]), corCasca(n, corpo[b + 1]), corCasca(n, corpo[b])], fora);
    }
  }
  for (const [t, borda, sinal] of [[0, aneisCorpo[0], -1], [1, aneisCorpo.at(-1), 1]]) {
    const eixo = V(sinal, 0, 0), meio = centro(t), aro = anelEm(t, 0.84), anelInterno = anelEm(t, 0.48, false);
    const tc = corpo[t ? corpo.length - 1 : 0];
    for (let i = 0; i < k; i++) {
      const n = (i + 1) % k, fora = norm(add(radial((angs[i] + angs[n] + (n ? 0 : TAU)) / 2), eixo));
      o.tri(borda[i], aro[i], aro[n], [corCasca(i, tc), light(cerne, 0.04), light(cerne, 0.04)], fora);
      o.tri(borda[i], aro[n], borda[n], [corCasca(i, tc), light(cerne, 0.04), corCasca(n, tc)], fora);
      o.tri(aro[i], anelInterno[i], anelInterno[n], [cerne, anel, anel], eixo);
      o.tri(aro[i], anelInterno[n], aro[n], [cerne, anel, cerne], eixo);
      o.tri(anelInterno[i], meio, anelInterno[n], [anel, miolo, anel], eixo);
    }
  }
  for (let g = 0; g < 3; g++) {
    const t = 0.2 + g * 0.27 + r.range(-0.05, 0.05), a = r.range(-1.1, 1.1);
    const sai = norm(add(add(radial(a), V(r.range(0.2, 0.6), 0, 0)), V(0, 0.25, 0)));
    const base = add(centro(t), mul(radial(a), raioEm(t) * 0.55)), fim = add(base, mul(sai, raioEm(t) * 0.45 + r.range(0.3, 0.55)));
    let u = norm(cross(sai, V(1, 0, 0)));
    if (dot(u, u) < 0.1) u = norm(cross(sai, UP));
    const w = cross(sai, u), lados = 5, ra = 0.09, rb = 0.05;
    const roda = (c, raio, i) => add(c, mul(add(mul(u, Math.cos(TAU * i / lados)), mul(w, Math.sin(TAU * i / lados))), raio));
    for (let i = 0; i < lados; i++) {
      const n = (i + 1) % lados, fora = norm(add(mul(u, Math.cos(TAU * (i + 0.5) / lados)), mul(w, Math.sin(TAU * (i + 0.5) / lados))));
      o.tri(roda(base, ra, i), roda(fim, rb, i), roda(fim, rb, n), [dark(casca, 0.1), casca, casca], fora);
      o.tri(roda(base, ra, i), roda(fim, rb, n), roda(base, ra, n), [dark(casca, 0.1), casca, dark(casca, 0.1)], fora);
      o.tri(roda(fim, rb, i), add(fim, mul(sai, 0.015)), roda(fim, rb, n), [cerne, miolo, cerne], sai);
    }
  }
  const verde = color('#5c9a3a'), verdeClaro = color('#8cc24f');
  for (let m = 0; m < 7; m++) {
    const t = r.range(0.08, 0.92), a = r.range(-0.75, 0.75), n = radial(a);
    const c = add(centro(t), mul(n, raioEm(t) * 1.03 + 0.012)), tam = r.range(0.1, 0.17);
    const tx = V(1, 0, 0), ty = cross(n, tx);
    for (let p = 0; p < 3; p++) {
      const giro = r.range(0, TAU), q = [0, 1, 2].map(s => {
        const ang = giro + TAU * s / 3, raio = tam * (s ? r.range(0.7, 1) : 1);
        return add(add(c, mul(tx, Math.cos(ang) * raio * 1.3)), mul(ty, Math.sin(ang) * raio));
      });
      o.tri(q[0], q[1], q[2], [verde, mix(verde, verdeClaro, 0.6), verdeClaro], n, [n, n, n].map(x => norm(add(x, mul(UP, 0.3)))));
    }
  }
  return o.mesh();
}

/*
 * F2 (item 3) — arbustos e plantas de chão no estilo novo: hastes finas em
 * fita cruzada (`fitaX`) e folhas macias (`folhaMacia`) com normais esféricas
 * por tufo (`emCartoes`), como as copas do E3. Cada malha devolve também as
 * `ancoras` de fruto (espaço da malha, na casca da moita), que o jogo usa com
 * a camada de fruto do item 2 (`web/src/sim/frutos.ts`). Uma malha por
 * espécie; medidas reais em u (o lobo tem ~1,4 u).
 */

/**
 * Moita de hastes: `hastes` varas saem do pé, sobem até `altura` e se abrem
 * até `alcance`; `arco` 0 = ereta, 1 = a ponta volta ao chão (a amora).
 * Tufos de folha ao longo da metade de cima de cada vara; as âncoras de fruto
 * ficam entre `ancoraDe[0]` e `ancoraDe[1]` do comprimento, um pouco para
 * fora e para baixo da vara.
 *
 * R53: com `porVara`, cada vara com as folhas dela é um grupo (`emHastes`),
 * que o jogo dobra inteiro, e a âncora leva também o centro do grupo da vara
 * dela (x, y, z, Mx, My, Mz), para o fruto dobrar junto.
 *
 * Com `macia`, a vara é uma fita contínua, da cor da haste no pé à da folha na
 * ponta, cruzada só no primeiro trecho (o resto some na folhagem), e as `folhas` (macias) se alternam ao longo
 * dela, mais escuras embaixo e menores no alto; sem ele (a bétula-anã das espécies
 * frias), fitas soltas e tufos de cartões.
 */
export function moitaF2(seed, p) {
  const r = new RNG(seed), o = new Oficina(), ancoras = [];
  const haste = color(p.corHaste), folha = color(p.corFolha);
  const perfil = t => Math.sin(t * Math.PI * (0.5 + 0.5 * p.arco));
  let pico = 0;
  for (let k = 0; k <= 40; k++) pico = Math.max(pico, perfil(k / 40));
  const porVara = Math.ceil(p.ancoras / p.hastes), varaDaAncora = [];
  for (let i = 0; i < p.hastes; i++) {
    const ang = TAU * i / p.hastes + r.range(-0.35, 0.35);
    const radial = V(Math.cos(ang), 0, Math.sin(ang));
    const h = r.range(p.altura[0], p.altura[1]), alc = r.range(p.alcance[0], p.alcance[1]);
    const pe = mul(radial, r.range(0.02, 0.07));
    const P = t => add(add(pe, mul(radial, alc * Math.pow(t, 1.15))), V(0, h * perfil(t) / pico, 0));
    const trechos = p.trechos ?? 4;
    if (p.macia) varaMacia(o, r, p, P, radial, haste, folha, trechos);
    else for (let s = 0; s < trechos; s++) {
      const a = P(s / trechos), b = P((s + 1) / trechos);
      o.fita(a, b, p.grossura * (1 - 0.5 * s / trechos), light(haste, 0.05 * s), radial);
    }
    for (let k = 0; k < (p.macia ? 0 : p.tufos); k++) {
      const t = 0.35 + 0.62 * (k + r.range(0.2, 0.8)) / p.tufos, c = P(t);
      const inicio = o.vertices.length;
      for (let f = 0; f < p.folhas; f++) {
        const fa = r.range(0, TAU), sobe = r.range(-0.25, 0.55);
        const dir = norm(add(add(mul(radial, 0.45), V(Math.cos(fa), sobe, Math.sin(fa))), V(0, 0.1, 0)));
        const tam = r.range(p.tamFolha[0], p.tamFolha[1]);
        o.folha(c, add(c, mul(dir, tam)), tam * p.largura, light(folha, r.range(-0.04, 0.12)), 0.02);
      }
      o.agrupar(inicio);
    }
    for (let k = 0; k < porVara && ancoras.length < p.ancoras; k++) {
      const t = p.ancoraDe[0] + (p.ancoraDe[1] - p.ancoraDe[0]) * (k + r.range(0.2, 0.8)) / porVara;
      const c = P(t);
      ancoras.push(add(c, add(mul(radial, p.fora ?? 0.06), V(0, -0.04, 0))).map(round));
      varaDaAncora.push(i);
    }
  }
  if (!p.porVara) return { ...o.mesh(), ancoras };
  const malha = emHastes(o.mesh(), p.hastes, [0, 0, 0]);
  return { ...malha, ancoras: ancoras.map((a, k) => [...a, ...malha.frondes[varaDaAncora[k]]]) };
}

/** Folhas por grupo de normal da vara macia. */
const FOLHAS_POR_GRUPO = 5;

/** A vara e as folhas dela, no desenho macio (`macia`: folha de pé no lugar `de` da vara, meia largura `meia` do comprimento). */
function varaMacia(o, r, p, P, radial, haste, folha, trechos) {
  const ts = Array.from({ length: trechos + 1 }, (_, s) => s / trechos);
  const { de, meia, cruza } = p.macia;
  o.fitaX(ts.map(P), ts.map(t => p.grossura * (1 - 0.6 * t)), ts.map(t => mix(haste, dark(folha, 0.1), 0.15 + 0.6 * t)), radial, cruza ? 1 : 0);
  const giro0 = r.range(0, TAU);
  let inicio = o.vertices.length;
  for (let k = 0; k < p.folhas; k++) {
    const fim = k === p.folhas - 1, t = fim ? 0.99 : de + (0.97 - de) * (k + r.range(0.15, 0.85)) / (p.folhas - 1), c = P(t);
    const fa = giro0 + k * 2.39996 + r.range(-0.4, 0.4);
    const dir = fim ? norm(add(sub(P(1), P(0.85)), mul(radial, 0.04))) : norm(add(mul(radial, 0.4), V(Math.cos(fa), r.range(-0.2, 0.45), Math.sin(fa))));
    const tam = r.range(p.tamFolha[0], p.tamFolha[1]) * (1.1 - 0.3 * t * t);
    const tom = light(dark(folha, 0.42 * (1 - t)), r.range(0, 0.08));
    o.folhaMacia(c, add(c, mul(dir, tam)), tam * meia, tom, { giro: r.range(-0.5, 0.5), forma: p.macia.forma });
    if ((k + 1) % FOLHAS_POR_GRUPO === 0 || fim) { o.agrupar(inicio); inicio = o.vertices.length; }
  }
}

/** Amora (Rubus): varas arqueadas avermelhadas que voltam ao chão, folha escura. */
export function amoraEstilo(seed) {
  return emCartoes(() => moitaF2(seed, {
    hastes: 7, altura: [0.85, 1.1], alcance: [0.95, 1.3], arco: 0.72, trechos: 3, grossura: 0.014,
    corHaste: '#70443c', corFolha: '#2f5f28', folhas: 24, tamFolha: [0.15, 0.21], macia: { de: 0.2, meia: 0.36, cruza: true, forma: 'serrilha' },
    ancoras: 6, ancoraDe: [0.45, 0.8], fora: 0.08, porVara: true,
  }));
}
/** Framboesa (Rubus idaeus): varas eretas, folha mais clara. */
export function framboesaEstilo(seed) {
  return emCartoes(() => moitaF2(seed, {
    hastes: 8, altura: [1.0, 1.35], alcance: [0.22, 0.45], arco: 0.12, trechos: 3, grossura: 0.012,
    corHaste: '#6f6a3c', corFolha: '#40733a', folhas: 19, tamFolha: [0.14, 0.2], macia: { de: 0.26, meia: 0.36, cruza: true, forma: 'serrilha' },
    ancoras: 6, ancoraDe: [0.55, 0.92], fora: 0.07, porVara: true,
  }));
}
/** Mirtilo (Vaccinium): moita baixa e densa de raminhos verdes, folha miúda. */
export function mirtiloEstilo(seed) {
  return emCartoes(() => moitaF2(seed, {
    hastes: 9, altura: [0.24, 0.4], alcance: [0.12, 0.3], arco: 0.25, trechos: 2, grossura: 0.007,
    corHaste: '#5f7a34', corFolha: '#3a6c38', folhas: 8, tamFolha: [0.07, 0.095], macia: { de: 0.2, meia: 0.34, cruza: false },
    ancoras: 3, ancoraDe: [0.5, 0.9], fora: 0.03,
  }));
}
/** Rosa-mosqueta (Rosa canina): varas longas em arco aberto, folíolos pequenos. */
export function rosaMosquetaEstilo(seed) {
  return emCartoes(() => moitaF2(seed, {
    hastes: 6, altura: [1.2, 1.55], alcance: [0.6, 0.95], arco: 0.48, trechos: 3, grossura: 0.012,
    corHaste: '#5e6a3a', corFolha: '#3d6a2a', folhas: 27, tamFolha: [0.12, 0.17], macia: { de: 0.22, meia: 0.33, cruza: true, forma: 'serrilha' },
    ancoras: 6, ancoraDe: [0.6, 0.98], fora: 0.06, porVara: true,
  }));
}

/**
 * Azevinho (Ilex): arbusto perene, denso e arredondado, de folha escura. O
 * tronco vai do chão até perto do alto; cada tufo da casca tem o raminho dele,
 * com folhas maiores e mais escuras no meio do caminho, que enchem o miolo. As
 * âncoras ficam na casca.
 */
export function azevinhoEstilo(seed) {
  return emCartoes(() => {
    const r = new RNG(seed), o = new Oficina(), ancoras = [];
    const folha = color('#316720'), madeira = color('#5f5340');
    const H = r.range(1.55, 1.7), base = 0.16, R = r.range(0.67, 0.72);
    const meio = V(0.02, H * 0.5, 0.01);
    o.ramo(V(0, 0, 0), meio, 0.045, 0.03, madeira, 4, { tampa: false });
    o.ramo(meio, V(0, H * 0.9, 0), 0.03, 0.01, mix(madeira, folha, 0.3), 4, { tampa: false });
    // Ovo de pé: mais largo no terço de baixo, redondo no alto.
    const raio = y => R * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, (y - base) / (H + 0.06 - base))), 0.72)), 0.6);
    const tufos = 32;
    for (let k = 0; k < tufos; k++) {
      const y = base + 0.08 + (H - base - 0.16) * (k + r.range(0.3, 0.7)) / tufos;
      const ang = k * 2.39996 + r.range(-0.2, 0.2), rr = raio(y) * 0.78;
      const c = V(Math.cos(ang) * rr, y, Math.sin(ang) * rr), nasce = V(0.01, Math.max(0.06, y - 0.1 - rr * 0.35), 0);
      const fora = norm(V(Math.cos(ang), 0.1 + 1.5 * Math.pow(y / H, 3), Math.sin(ang)));
      // De frente para cima: é como a câmera o vê, de qualquer giro.
      o.fitaX([nasce, c], [0.013, 0.008], [madeira, mix(madeira, folha, 0.6)], UP, 0);
      const inicio = o.vertices.length;
      for (let f = 0; f < 2; f++) {
        const de = lerp(nasce, c, 0.35 + 0.35 * f), fa = ang + (f ? -1 : 1) * r.range(0.5, 1.1);
        const dir = norm(V(Math.cos(fa), r.range(0, 0.5), Math.sin(fa))), tam = r.range(0.26, 0.32);
        o.folhaMacia(de, add(de, mul(dir, tam)), tam * 0.42, dark(folha, 0.38), { giro: r.range(-0.6, 0.6), forma: 'espinho' });
      }
      const giro0 = r.range(0, TAU);
      for (let f = 0; f < 7; f++) {
        const fa = giro0 + f * 2.39996 + r.range(-0.3, 0.3);
        const dir = norm(add(mul(fora, 0.75), V(Math.cos(fa), r.range(-0.55, 0.45), Math.sin(fa))));
        const tam = r.range(0.17, 0.22), pe = sub(c, mul(fora, 0.05));
        const tom = light(dark(folha, 0.2 * (1 - y / H)), r.range(0, 0.09));
        o.folhaMacia(pe, add(pe, mul(dir, tam)), tam * 0.34, tom, { giro: r.range(-0.5, 0.5), clara: 0.1, forma: 'espinho' });
      }
      o.agrupar(inicio);
    }
    for (let k = 0; k < 8; k++) {
      const y = base + 0.2 + (H - base - 0.45) * (k + 0.5) / 8;
      const ang = k * 2.39996 * 1.7 + 0.6, rr = raio(y) * 0.95 + 0.03;
      ancoras.push(V(Math.cos(ang) * rr, y, Math.sin(ang) * rr).map(round));
    }
    return { ...o.mesh(), ancoras };
  });
}

/** As malhas F2 do estilo, nomes `F2_<Especie>_0` (uma variante), na semente da oficina. */
export const GERADORES_F2 = Object.freeze({
  Amora: amoraEstilo,
  Framboesa: framboesaEstilo,
  Mirtilo: mirtiloEstilo,
  Rosa_mosqueta: rosaMosquetaEstilo,
  Azevinho: azevinhoEstilo,
  Morango: morangoEstilo,
  Cenoura: cenouraEstilo,
});

/**
 * Morango silvestre (Fragaria vesca): roseta rente ao chão — pecíolos em fita
 * que sobem acima do capim baixo e se abrem, cada um com três folíolos. As
 * âncoras ficam baixas, entre os pecíolos.
 */
export function morangoEstilo(seed) {
  return emCartoes(() => {
    const r = new RNG(seed), o = new Oficina(), ancoras = [];
    const haste = color('#647c32'), folha = color('#447e2a');
    const n = 6;
    for (let i = 0; i < n; i++) {
      const ang = TAU * i / n + r.range(-0.25, 0.25);
      const radial = V(Math.cos(ang), 0, Math.sin(ang)), lado = V(-Math.sin(ang), 0, Math.cos(ang));
      const alc = r.range(0.14, 0.2), h = r.range(0.2, 0.3);
      const topo = add(mul(radial, alc), V(0, h, 0));
      o.fitaX([V(0, 0, 0), topo], [0.006, 0.005], [haste, mix(haste, folha, 0.5)], radial, 0);
      const inicio = o.vertices.length;
      for (const d of [-1, 0, 1]) {
        const dir = norm(add(add(mul(radial, 1), mul(lado, d * 0.9)), V(0, 0.1, 0)));
        const tam = r.range(0.1, 0.13);
        o.folhaMacia(topo, add(topo, mul(dir, tam)), tam * 0.44, light(folha, r.range(0, 0.1)), { giro: r.range(-0.3, 0.3), forma: 'serrilha' });
      }
      o.agrupar(inicio);
      if (i % 2 === 0) {
        const a = ang + TAU / n / 2;
        ancoras.push(V(Math.cos(a) * 0.15, 0.12, Math.sin(a) * 0.15).map(round));
      }
    }
    return { ...o.mesh(), ancoras };
  });
}

/**
 * Cenoura-selvagem (Daucus carota): folhas finas e recortadas que sobem do pé
 * entre o capim e 3–4 hastes altas, com um botão verde na ponta; a âncora é o topo de cada haste, onde a camada de
 * fruto põe a umbela (branca no verão, seca e marrom depois).
 */
export function cenouraEstilo(seed) {
  return emCartoes(() => {
    const r = new RNG(seed), o = new Oficina(), ancoras = [];
    const haste = color('#62843a'), folha = color('#4e8030');
    const hastes = r.integer(3, 4);
    for (let i = 0; i < hastes; i++) {
      const ang = TAU * i / hastes + r.range(-0.4, 0.4);
      const radial = V(Math.cos(ang), 0, Math.sin(ang));
      const h = r.range(0.7, 0.95), sai = r.range(0.05, 0.16);
      const P = t => add(mul(radial, sai * t * t), V(0, h * t, 0));
      o.fitaX([P(0), P(0.5), P(1)], [0.011, 0.009, 0.006], [dark(haste, 0.15), haste, light(haste, 0.08)], radial);
      ancoras.push(P(1).map(round));
      const inicio = o.vertices.length;
      for (let f = 0; f < 3; f++) {
        const fa = ang + TAU * f / 3, pe = P(0.97), dir = norm(V(Math.cos(fa), 0.45, Math.sin(fa)));
        o.folhaMacia(pe, add(pe, mul(dir, 0.055)), 0.013, light(haste, 0.05));
      }
      o.agrupar(inicio);
    }
    const inicio = o.vertices.length;
    for (let k = 0; k < 6; k++) {
      const ang = TAU * k / 6 + r.range(-0.25, 0.25), radial = V(Math.cos(ang), 0, Math.sin(ang)), lado = V(-Math.sin(ang), 0, Math.cos(ang));
      const tam = r.range(0.34, 0.44), eixo = norm(add(radial, V(0, r.range(1.3, 1.9), 0))), E = t => mul(eixo, tam * t);
      o.fitaX([V(), E(0.8)], [0.006, 0.004], [dark(folha, 0.25), folha], radial, 0);
      for (const [t, d] of [[0.42, 1], [0.58, -1], [0.74, 1]]) {
        const c = E(t), dir = norm(add(mul(lado, d), mul(eixo, 0.9)));
        o.folhaMacia(c, add(c, mul(dir, tam * 0.36)), tam * 0.085, folha);
      }
      o.folhaMacia(E(0.7), E(1), tam * 0.08, light(folha, 0.05));
    }
    o.agrupar(inicio);
    return { ...o.mesh(), ancoras };
  });
}
