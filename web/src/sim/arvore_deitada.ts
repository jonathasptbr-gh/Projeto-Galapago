/**
 * A ÁRVORE CAÍDA INTEIRA (R36, R37): a recente em três seções — touceira,
 * tronco e copa — feitas das peças da árvore em pé. Lógica pura.
 *
 * - **Tronco:** o da espécie (`Troncos_<Espécie>_<n>`), com os galhos, virado
 *   ao longo de +X. Cada anel anda pelo CENTRO dele, então a copa achata e o
 *   galho continua redondo.
 * - **Copa:** a da espécie, pela mesma conta (`sim/copa_deitada`), com a
 *   abertura da árvore em pé: só a altura encolhe.
 * - **Touceira:** o prato de raízes de pé na ponta do tronco; a grama dele é a
 *   grama do jogo (`TUFOS_TOUCEIRA`, plantada por `sim/grama_lote`).
 * - **Cova:** o buraco de onde ela saiu, uma malha rasa junto da touceira,
 *   assentada no chão dali (`covaDaCaida`). É desenho: o relevo, a água, o
 *   contato e o save não a conhecem.
 *
 * O eixo, o comprimento e o raio da caída (contato, ponte) seguem em
 * `sim/caidas`; daqui saem o desenho e o tamanho da copa que abriga (`copaNoChao`).
 */
import { MEDIDA_RAIZ, Oficina, PREFIXO_CAIDO, PREFIXO_RECENTE, RAIZ, RAIZES_RECENTE, RECENTE, entre, raiz, torrao, type MalhaCaido } from './caidos_malha';
import { misturarHex } from './cor';
import { DOBRA_DA_CASCA, amaciarNormais } from './normal_macia';
import { clamp, smoothstep, sorteio } from './rng';
import { encaixeDaMalha, pontosNoCorte } from './tronco_grosso';
import { TAU } from './vec';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

/** O separador dos nomes `<caída>@<malha da espécie>` (o tronco inteiro e a copa deitada). */
export const SEP = '@';
/** A malha da recente inteira: a da recente e o tronco da espécie. */
export function nomeDaRecenteInteira(copa: string): string {
  return `${PREFIXO_RECENTE}_0${SEP}${copa.replace(/^Folhas_/, 'Troncos_')}`;
}
/** O tronco em pé de que a caída é feita, recente ou antiga, ou `null` (as de desenho próprio). */
export function troncoDaCaida(nome: string): string | null {
  const i = nome.indexOf(SEP);
  return i >= 0 && nome.startsWith(PREFIXO_CAIDO) ? nome.slice(i + 1) : null;
}
/** O mesmo, só nas recentes. */
export function troncoDaRecente(nome: string): string | null {
  return nome.startsWith(PREFIXO_RECENTE) ? troncoDaCaida(nome) : null;
}

/** O nome pelo qual `RAIO_CAIDO` e `COMPRIMENTO_CAIDO` conhecem a caída: a espécie não muda o eixo. */
export function formaDaCaida(nome: string): string {
  const i = nome.indexOf(SEP);
  return i < 0 ? nome : nome.slice(0, i);
}

/** As medidas da árvore deitada (u, escala 1 da instância). */
export const DEITADA = {
  /** Onde a copa acaba (a ponta da copa que o abrigo conta). */
  fim: RECENTE.centroCopa + 1.75,
  /** A escala da árvore em pé: a copa mantém a abertura dela, e a árvore pequena não passa disto. */
  escalaMax: 0.85,
  /** Tronco à vista antes da copa, no mínimo. */
  troncoMin: 1.7,
  /** O eixo: a altura no pé, quanto desce por u e a mais baixa (a do tronco de antes, acima do capim). */
  eixo: { pe: 0.575, desce: 0.0726, min: 0.29 },
  /** O galho de baixo encosta no chão; a copa para acima dele. */
  chaoGalho: 0.07,
  topo: 1.45,
} as const;

/** Como a árvore em pé vira a deitada. */
export interface MedidaDeitada {
  /** Altura da malha em pé em que a copa começa, e o X dela na deitada. */
  yc: number;
  xc: number;
  /** Escala da copa (comprimento e largura) e do raio dos galhos. */
  k: number;
  /** Raio da copa (u da deitada). */
  r: number;
  /** Quanto o fuste engrossa (≥ 1): o fino some no capim e fica longe do contato. */
  fuste: number;
}

/** A caixa (x0, x1, z0, z1) do corte da malha na altura `y`. */
function caixaNoCorte(v: ArrayLike<number>, y: number): [number, number, number, number] {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  pontosNoCorte(v, y, (x, z) => {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  });
  return [x0, x1, z0, z1];
}

/** O raio do fuste no meio dele, sem contar o quanto o tronco entorta. */
function raioDoFuste(v: ArrayLike<number>, yc: number): number {
  const [x0, x1, z0, z1] = caixaNoCorte(v, 0.45 * yc);
  return Math.max(0, Math.min(x1 - x0, z1 - z0) / 2);
}

/** Quanto as folhas passam da ponta dos galhos. */
const FOLGA_FOLHAS = 1.12;

export function medirDeitada(tronco: { v: ArrayLike<number> }, copa: { y0?: number; y1?: number }): MedidaDeitada {
  let topo = 0, r = 0;
  for (let i = 0; i < tronco.v.length; i += 3) {
    topo = Math.max(topo, tronco.v[i + 1]);
    r = Math.max(r, Math.hypot(tronco.v[i], tronco.v[i + 2]));
  }
  const alto = Math.max(topo, copa.y1 ?? 0);
  // O salgueiro tem folha até o chão: a copa dele começa onde os galhos abrem.
  const yc = clamp(Math.max(copa.y0 ?? 0, encaixeDaMalha(tronco.v)), 0.12 * alto, 0.5 * alto);
  const k = Math.min(DEITADA.escalaMax, DEITADA.fim / alto, (DEITADA.fim - DEITADA.troncoMin) / (alto - yc));
  // As folhas passam um pouco da ponta dos galhos.
  const fino = raioDoFuste(tronco.v, yc) * k;
  return { yc, xc: DEITADA.fim - k * (alto - yc), k, r: Math.max(0.5, r * k * FOLGA_FOLHAS), fuste: clamp(RECENTE.raio / Math.max(fino, 1e-3), 1, 3) };
}

/** A copa deitada vista de cima (u, escala 1): o centro ao longo do tronco e os meios eixos, sem a folga das folhas. */
export type CopaNoChao = readonly [centro: number, a: number, b: number];
export const copaNoChao = (m: MedidaDeitada): CopaNoChao => [(m.xc + DEITADA.fim) / 2, (DEITADA.fim - m.xc) / 2, m.r / FOLGA_FOLHAS];

const xDeitado = (m: MedidaDeitada, y: number): number => (y < m.yc ? (y * m.xc) / m.yc : m.xc + (y - m.yc) * m.k);
export const eixoDeitadoEm = (x: number): number =>
  Math.max(DEITADA.eixo.min, DEITADA.eixo.pe - DEITADA.eixo.desce * Math.max(0, x));

/** A escala da altura de cada lado do eixo: para cima até o topo, para baixo até `piso`. */
export function achatarEm(m: MedidaDeitada, eixo: number, lado: number, piso: number): number {
  return Math.min(1, (lado > 0 ? DEITADA.topo - eixo : eixo - piso) / m.r);
}

/** Um ponto da árvore em pé na deitada: a altura vira o comprimento, o lado (−x) vira a altura. */
export function pontoDeitado(m: MedidaDeitada, x: number, y: number, z: number, piso: number): V3 {
  const X = xDeitado(m, y), eixo = eixoDeitadoEm(X), u = -x * m.k;
  return [X, eixo + u * achatarEm(m, eixo, u, piso), z * m.k];
}

/**
 * O meio de cada anel da peça `is`, por ponto: o galho que dobra segue a curva dele. Anda pelas faces a partir do meio
 * da tampa, um anel por passo. `null`: a peça não tem tampa.
 */
function meiosDosAneis(pontos: readonly V3[], is: readonly number[], vizinhos: readonly ReadonlySet<number>[]): Map<number, V3> | null {
  const meio = (l: readonly number[]): V3 => mul(l.reduce<V3>((s, i) => soma(s, pontos[i]), [0, 0, 0]), 1 / l.length);
  const longe = (a: V3, b: V3): number => Math.hypot(...sub(a, b));
  // O meio da tampa é o ponto que está no meio dos vizinhos; 0,2 aceita o arredondamento da malha.
  let tampa = -1, menor = 0.2;
  for (const i of is) {
    const em = [...vizinhos[i]], fora = longe(pontos[i], meio(em)) / Math.min(...em.map((q) => longe(pontos[q], pontos[i])));
    if (fora < menor) { menor = fora; tampa = i; }
  }
  if (tampa < 0) return null;
  const meios = new Map<number, V3>();
  for (let anel = [tampa]; anel.length;) {
    const c = meio(anel);
    for (const i of anel) meios.set(i, c);
    anel = [...new Set(anel.flatMap((i) => [...vizinhos[i]]))].filter((i) => !meios.has(i));
  }
  return meios;
}

const CORTES = 24;
/**
 * O centro da peça em cada vértice: no fuste, o meio do corte naquela altura;
 * nos galhos (cada um uma peça solta da malha), o meio do anel, ou, sem tampa, o ponto mais perto na linha dele.
 */
export function centrosDosVertices(v: ArrayLike<number>): { centros: Float32Array; peca: Int32Array } {
  const nv = v.length / 3;
  const lugar = new Int32Array(nv), vistos = new Map<string, number>();
  for (let i = 0; i < nv; i++) {
    const c = `${Math.round(v[i * 3] * 1e3)},${Math.round(v[i * 3 + 1] * 1e3)},${Math.round(v[i * 3 + 2] * 1e3)}`;
    lugar[i] = vistos.get(c) ?? vistos.size;
    vistos.set(c, lugar[i]);
  }
  // A peça são as faces ligadas por aresta: dois galhos que nascem do mesmo ponto só dividem um canto.
  const pai = Array.from({ length: nv / 3 }, (_, f) => f), arestas = new Map<number, number>();
  const raizDe = (f: number): number => {
    while (pai[f] !== f) f = pai[f] = pai[pai[f]];
    return f;
  };
  for (let i = 0; i < nv; i++) {
    const f = Math.floor(i / 3), a = lugar[i], b = lugar[f * 3 + ((i + 1) % 3)];
    const k = Math.min(a, b) * nv + Math.max(a, b), outra = arestas.get(k);
    if (outra === undefined) arestas.set(k, f);
    else pai[raizDe(f)] = raizDe(outra);
  }
  const pontos: V3[] = [], pecaDe: number[] = [], de = new Int32Array(nv), doPonto = new Map<number, number>();
  for (let i = 0; i < nv; i++) {
    const r = raizDe(Math.floor(i / 3)), k = r * nv + lugar[i];
    let q = doPonto.get(k);
    if (q === undefined) {
      doPonto.set(k, (q = pontos.length));
      pontos.push([v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]);
      pecaDe.push(r);
    }
    de[i] = q;
  }
  const pecas = new Map<number, { is: number[]; y0: number; y1: number }>();
  pontos.forEach((p, i) => {
    const r = pecaDe[i];
    let g = pecas.get(r);
    if (!g) pecas.set(r, (g = { is: [], y0: Infinity, y1: -Infinity }));
    g.is.push(i);
    g.y0 = Math.min(g.y0, p[1]);
    g.y1 = Math.max(g.y1, p[1]);
  });
  let fuste = -1, alto = 0;
  for (const [r, g] of pecas) if (g.y0 < 0.3 && g.y1 - g.y0 > alto) { fuste = r; alto = g.y1 - g.y0; }
  const centros: V3[] = new Array(pontos.length), vizinhos = pontos.map(() => new Set<number>());
  for (let i = 0; i < nv; i++) for (const k of [1, 2]) {
    const q = de[i - (i % 3) + ((i + k) % 3)];
    if (q !== de[i]) vizinhos[de[i]].add(q);
  }
  for (const [r, g] of pecas) {
    if (r === fuste) {
      const soDele: number[] = [];
      for (let i = 0; i < nv; i += 3) if (pecaDe[de[i]] === r) for (let q = 0; q < 9; q++) soDele.push(v[i * 3 + q]);
      // O meio em `CORTES` alturas, e a reta entre elas.
      const passo = (g.y1 - g.y0 - 0.04) / CORTES;
      const meios = Array.from({ length: CORTES + 1 }, (_, k) => {
        const c = caixaNoCorte(soDele, g.y0 + 0.02 + k * passo);
        return [(c[0] + c[1]) / 2, (c[2] + c[3]) / 2];
      });
      for (const i of g.is) {
        const u = clamp((pontos[i][1] - g.y0 - 0.02) / passo, 0, CORTES), k = Math.min(CORTES - 1, Math.floor(u)), f = u - k;
        const [a, b] = [meios[k], meios[k + 1]];
        centros[i] = [a[0] + (b[0] - a[0]) * f, pontos[i][1], a[1] + (b[1] - a[1]) * f];
      }
      continue;
    }
    const meios = meiosDosAneis(pontos, g.is, vizinhos);
    if (meios) { for (const i of g.is) centros[i] = meios.get(i)!; continue; }
    const m = mul(g.is.reduce<V3>((s, i) => soma(s, pontos[i]), [0, 0, 0]), 1 / g.is.length);
    // A direção em que a peça é comprida.
    let eixo: V3 = [0, 0, 0], longe = -1;
    for (const i of g.is) {
      const d = sub(pontos[i], m), l = ponto(d, d);
      if (l > longe) { longe = l; eixo = d; }
    }
    for (let volta = 0; volta < 6; volta++) {
      eixo = unit(g.is.reduce<V3>((s, i) => {
        const d = sub(pontos[i], m);
        return soma(s, mul(d, ponto(d, eixo)));
      }, [0, 0, 0]));
    }
    for (const i of g.is) centros[i] = soma(m, mul(eixo, ponto(sub(pontos[i], m), eixo)));
  }
  const saida = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) saida.set(centros[de[i]], i * 3);
  return { centros: saida, peca: de.map((q) => pecaDe[q]) };
}

/** O fuste mais grosso (u): perto do raio do contato (`RECENTE.raio`). */
const FUSTE_MAX = 0.28;

/** O tronco da espécie deitado, com os galhos, redondo à luz como de pé. */
export function deitarTronco(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaDeitada): MalhaCaido {
  const { centros } = centrosDosVertices(tronco.v);
  const nv = tronco.c.length;
  const v: number[] = new Array(nv * 3), n = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const cx = centros[i * 3], cy = centros[i * 3 + 1], cz = centros[i * 3 + 2];
    const c = pontoDeitado(m, cx, cy, cz, DEITADA.chaoGalho);
    // Engrossa o fuste, não os galhos: some para o lado e copa adentro.
    const s0 = m.k * (1 + (m.fuste - 1) * (1 - smoothstep(0.15, 0.5, Math.hypot(cx, cz) * m.k)) * (1 - 0.6 * smoothstep(m.xc, DEITADA.fim, c[0])));
    // O pé que abre em raízes não passa do contato: ali fica a touceira.
    const q = Math.hypot(tronco.v[i * 3] - cx, tronco.v[i * 3 + 1] - cy, tronco.v[i * 3 + 2] - cz) * s0;
    const s = c[0] < m.xc && Math.hypot(cx, cz) * m.k < 0.3 && q > FUSTE_MAX ? (s0 * FUSTE_MAX) / q : s0;
    v[i * 3] = c[0] + (tronco.v[i * 3 + 1] - cy) * s;
    v[i * 3 + 1] = c[1] - (tronco.v[i * 3] - cx) * s;
    v[i * 3 + 2] = c[2] + (tronco.v[i * 3 + 2] - cz) * s;
  }
  for (let i = 0; i < nv; i += 3) {
    const P = (k: number): V3 => [v[(i + k) * 3], v[(i + k) * 3 + 1], v[(i + k) * 3 + 2]];
    const f = unit(cruz(sub(P(2), P(0)), sub(P(1), P(0))));
    for (let k = 0; k < 3; k++) n.set(f, (i + k) * 3);
  }
  amaciarNormais([{ posicao: v, normal: n }], DOBRA_DA_CASCA);
  return { v, c: tronco.c.slice(), n: Array.from(n), tri: nv / 3 };
}

const TERRA = '#46331f';
const TERRA_CLARA = '#74573a';
const TERRA_FUNDA = '#23180f';
const RAIZ_CLARA = '#8d7152';
const TURFA = '#4f5a2c';

/** O prato da touceira: centro, raio, quantas pontas e quanto a altura achata. */
export const PRATO = { y: 0.56, raio: 0.76, pontas: 18, achata: 0.94 } as const;

interface Prato {
  /** O ponto da face (`lado` −1: a terra de baixo; +1: o chão de antes) a `t` do centro, na ponta `k`. */
  em: (k: number, t: number, lado: number) => V3;
  radial: (k: number) => V3;
}

function formarPrato(r: () => number): Prato {
  const { pontas, raio, y, achata } = PRATO;
  const ang = Array.from({ length: pontas }, (_, k) => (k / pontas) * TAU + (r() - 0.5) * 0.16);
  const borda = Array.from({ length: pontas }, () => raio * (0.8 + 0.32 * r()));
  const torto = Array.from({ length: pontas * 8 }, () => (r() - 0.5) * 0.1);
  return {
    em: (k0, t, lado) => {
      const k = k0 % pontas;
      const grosso = (lado < 0 ? 0.34 : 0.1) * (1 - t * t) + 0.06 + (t > 0 && t < 1 ? torto[k * 8 + Math.floor(t * 4) + (lado > 0 ? 4 : 0)] : 0);
      return [lado * grosso, y + Math.sin(ang[k]) * borda[k] * t * achata, Math.cos(ang[k]) * borda[k] * t];
    },
    radial: (k) => unit([0, Math.sin(ang[k % pontas]) * achata, Math.cos(ang[k % pontas])]),
  };
}

/** Uma malha de anéis (`ponto(k, j)`), com a normal lisa e a cor de cada vértice. */
function aneis(o: Oficina, pontas: number, voltas: number, em: (k: number, j: number) => V3, cor: (k: number, j: number) => string, fora: V3): void {
  const normal = (k: number, j: number): V3 => {
    const a = em((k + pontas - 1) % pontas, Math.max(j, 1)), b = em((k + 1) % pontas, Math.max(j, 1));
    const c = em(k, Math.max(0, j - 1)), d = em(k, Math.min(voltas, j + 1));
    if (j === 0) return fora;
    const n = unit(cruz(sub(b, a), sub(d, c)));
    return ponto(n, fora) < 0 ? mul(n, -1) : n;
  };
  for (let k = 0; k < pontas; k++) {
    const q = (k + 1) % pontas;
    for (let j = 0; j < voltas; j++) {
      const A = em(k, j), B = em(k, j + 1), C = em(q, j + 1), D = em(q, j);
      o.tri(A, B, C, [cor(k, j), cor(k, j + 1), cor(q, j + 1)], [normal(k, j), normal(k, j + 1), normal(q, j + 1)], fora);
      if (j > 0) o.tri(A, C, D, [cor(k, j), cor(q, j + 1), cor(q, j)], [normal(k, j), normal(q, j + 1), normal(q, j)], fora);
    }
  }
}

/** Um tufo da grama do jogo plantado na touceira: o pé, para onde cresce e o tamanho. */
export interface TufoTouceira { p: V3; n: V3; tam: number }
/** Um cartão do carpete na touceira: `tam` é a largura e `alto` a altura, em vezes as do cartão do chão. */
export interface CartaoTouceira extends TufoTouceira { alto: number }

/**
 * O carpete da touceira, por anel do prato: [distância do centro, cartões, quanto o cartão sai da face].
 * Cartões mais estreitos que os do chão, para não passar da borda, e em número que fecha a face.
 */
const CARPETE_TOUCEIRA: readonly (readonly [number, number, number])[] = [[0.96, 18, 0.35], [0.8, 18, 0.9], [0.62, 14, 1.2], [0.42, 10, 1.3], [0.2, 6, 1.3]];

function touceira(o: Oficina): { tufos: TufoTouceira[]; cartoes: CartaoTouceira[] } {
  const r = sorteio(0x7c1d36);
  const { pontas } = PRATO;
  const prato = formarPrato(r);
  const mancha = Array.from({ length: pontas * 5 }, () => r());
  // A terra que estava embaixo, com os veios das raízes, e o chão de antes, em pé.
  const T = [0, 0.3, 0.58, 0.82, 1];
  for (const lado of [-1, 1]) {
    aneis(o, pontas, 4, (k, j) => prato.em(k, T[j], lado), (k, j) => {
      const f = mancha[k * 5 + j];
      if (lado > 0) return misturarHex(TERRA, TURFA, 0.35 + 0.5 * f);
      return k % 3 === 0 && j > 0 && j < 4 ? misturarHex(RAIZ, RAIZ_CLARA, f) : misturarHex(TERRA_FUNDA, TERRA_CLARA, 0.25 + 0.6 * f);
    }, [lado, 0, 0]);
  }
  for (let k = 0; k < pontas; k++) {
    const q = k + 1;
    const a = prato.em(k, 1, -1), b = prato.em(k, 1, 1), c = prato.em(q, 1, 1), d = prato.em(q, 1, -1);
    const nk = prato.radial(k), nq = prato.radial(q), f = unit(soma(nk, nq));
    o.tri(a, b, c, [TERRA_CLARA, TURFA, TURFA], [nk, nk, nq], f);
    o.tri(a, c, d, [TERRA_CLARA, TURFA, TERRA_CLARA], [nk, nq, nq], f);
  }
  // As raízes: as inteiras da borda e da frente, e os restos das que partiram.
  const inteira = MEDIDA_RAIZ.inteira, resto = MEDIDA_RAIZ.resto;
  const n = RAIZES_RECENTE.inteiras + 4;
  for (let j = 0; j < n; j++) {
    const daFrente = j >= n - 5;
    const k = daFrente ? (j * 5 + 2) % pontas : Math.round((j / (n - 5)) * pontas) % pontas;
    const rad = prato.radial(k);
    const de = daFrente ? prato.em(k, 0.4, -1) : soma(prato.em(k, 0.9, -1), [0.04, 0, 0]);
    const dir: V3 = daFrente ? [-1, rad[1] * 0.6, rad[2] * 0.6] : [-0.4 - 0.35 * r(), rad[1], rad[2]];
    raiz(o, de, dir, entre(r, inteira.comprimento) * (daFrente ? 0.6 : 0.8), entre(r, inteira.raio), {
      queda: 0.5, chao: 0, ponta: 'fina', cor: [RAIZ, RAIZ_CLARA], r,
    });
  }
  for (let j = 0; j < RAIZES_RECENTE.restos + 1; j++) {
    const k = (j * 4 + 1) % pontas, rad = prato.radial(k);
    raiz(o, prato.em(k, 0.6, -1), [-1, rad[1] * 0.4, rad[2] * 0.4], entre(r, resto.comprimento), entre(r, resto.raio) * 0.8, {
      queda: 0.2, ponta: 'quebrada', cor: [RAIZ, RAIZ_CLARA], r,
    });
  }
  for (let j = 0; j < 7; j++) {
    const tam = 0.06 + 0.07 * r();
    torrao(o, soma(prato.em(Math.floor(r() * pontas), 0.3 + 0.6 * r(), -1), [-tam * 0.3, 0, 0]), tam, r);
  }
  // A grama: pela borda de cima e pela face que era o chão, virada para onde ela crescia.
  const tufos: TufoTouceira[] = [];
  const nasce = (k: number, t: number, sai: number): void => {
    const p = prato.em(k, t, 1), rad = prato.radial(k);
    if (p[1] < 0.3) return;
    tufos.push({ p, n: unit([sai, rad[1] + 0.35, rad[2]]), tam: 0.75 + 0.4 * r() });
  };
  for (let k = 0; k < pontas; k++) {
    nasce(k, 0.97, 0.35 + 0.3 * r());
    nasce(k, 0.78, 0.9);
    if (k % 2) nasce(k, 0.55, 1.3);
  }
  const cartoes: CartaoTouceira[] = [];
  CARPETE_TOUCEIRA.forEach(([t, quantos, sai], anel) => {
    for (let i = 0; i < quantos; i++) {
      const k = Math.floor(((i + (anel % 2) / 2) * pontas) / quantos) % pontas, rad = prato.radial(k), p = prato.em(k, t, 1);
      // A de baixo encosta no capim do chão.
      if (p[1] < 0.12) continue;
      cartoes.push({ p, n: unit([sai, rad[1] * 0.6 + 0.35, rad[2] * 0.6]), tam: 0.5 + 0.2 * r(), alto: 0.75 + 0.45 * r() });
    }
  });
  return { tufos, cartoes };
}

/** A malha da cova (uma só, para todas as recentes). */
export const MALHA_COVA = 'Cova_0';
/** O meio da cova (no eixo do tronco, atrás da touceira), os meios-eixos até a crista e quanto a borda passa dela. */
export const COVA = { x: -0.62, a: 0.7, b: 0.9, borda: 1.32 } as const;

/** Altura da malha da cova a `t` da crista (1): o fundo rente ao chão, a crista de terra solta e a saia que entra nele. */
const PERFIL_COVA: readonly (readonly [number, number])[] = [[0, 0.03], [0.45, 0.035], [0.78, 0.06], [1, 0.15], [1.14, 0.09], [COVA.borda, -0.06]];

function cova(o: Oficina): void {
  const r = sorteio(0x7c1d37);
  const pontas = 18;
  const ang = Array.from({ length: pontas }, (_, k) => (k / pontas) * TAU);
  const torto = Array.from({ length: pontas }, () => 0.88 + 0.2 * r());
  const alto = Array.from({ length: pontas }, () => 0.7 + 0.5 * r());
  const cores = [TERRA_FUNDA, misturarHex(TERRA_FUNDA, TERRA, 0.25), misturarHex(TERRA_FUNDA, TERRA, 0.6), TERRA_CLARA, TERRA, TERRA];
  const em = (k: number, j: number): V3 => {
    const [t, y] = PERFIL_COVA[j];
    // Do lado da touceira não há crista: ali o prato saiu.
    const crista = j >= 3 && j <= 4 ? alto[k] * (0.45 + 0.55 * (0.5 - 0.5 * Math.cos(ang[k]))) : 1;
    return [Math.cos(ang[k]) * COVA.a * t * torto[k], y * crista, Math.sin(ang[k]) * COVA.b * t * torto[k]];
  };
  const tom = Array.from({ length: pontas * 6 }, () => r());
  aneis(o, pontas, 5, em, (k, j) => misturarHex(cores[j], j < 3 ? TERRA : TERRA_CLARA, 0.35 * tom[k * 6 + j]), [0, 1, 0]);
  for (let j = 0; j < 7; j++) {
    const k = Math.floor(r() * pontas), tam = 0.05 + 0.06 * r();
    const p = em(k, j % 2 ? 3 : 4);
    torrao(o, [p[0], p[1] + tam * 0.3, p[2]], tam, r);
  }
}

interface Touceira { malha: MalhaCaido; tufos: TufoTouceira[]; cartoes: CartaoTouceira[] }
let feita: Touceira | null = null;
function aTouceira(): Touceira {
  if (!feita) {
    const o = new Oficina();
    const grama = touceira(o);
    feita = { malha: o.malha(), ...grama };
  }
  return feita;
}
let covaFeita: MalhaCaido | null = null;
/** A malha da cova, com o meio dela na origem. */
export function malhaDaCova(): MalhaCaido {
  if (!covaFeita) {
    const o = new Oficina();
    cova(o);
    covaFeita = o.malha();
  }
  return covaFeita;
}
/** A grama da touceira, nas coordenadas da caída (escala 1). */
export const tufosDaTouceira = (): readonly TufoTouceira[] => aTouceira().tufos;
/** O carpete da touceira, nas mesmas coordenadas. */
export const cartoesDaTouceira = (): readonly CartaoTouceira[] => aTouceira().cartoes;
/** Triângulos da touceira (o tronco da espécie soma os dele). */
export const trisDaTouceira = (): number => aTouceira().malha.tri;

/** A malha inteira da recente (o tronco com a touceira): um desenho só, como a de antes. */
export function recenteInteira(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaDeitada): MalhaCaido {
  const t = deitarTronco(tronco, m), { malha } = aTouceira();
  return { v: t.v.concat(malha.v), c: t.c.concat(malha.c), n: t.n.concat(malha.n), tri: t.tri + malha.tri };
}

/**
 * Como a árvore deitada assenta na encosta: o giro que leva o plano da malha
 * ao plano do chão entre a touceira e a copa, `[ângulo, dx, dz]` (o rumo que
 * desce). Só o desenho; o eixo do contato segue deitado.
 */
export const ASSENTA_MAX = 0.4;
export function assentar(x: number, z: number, giro: number, escala: number, chao: (x: number, z: number) => number): [number, number, number] | null {
  const dx = Math.cos(giro), dz = -Math.sin(giro);
  const c = RECENTE.centroCopa * escala, l = 0.8 * escala;
  const cx = x + dx * c, cz = z + dz * c;
  const ao = (chao(cx, cz) - chao(x, z)) / c;
  const deLado = (px: number, pz: number): number => (chao(px - dz * l, pz + dx * l) - chao(px + dz * l, pz - dx * l)) / (2 * l);
  const lado = (deLado(x, z) + deLado(cx, cz)) / 2;
  const gx = dx * ao - dz * lado, gz = dz * ao + dx * lado;
  const g = Math.hypot(gx, gz);
  return g < 1e-4 ? null : [Math.min(ASSENTA_MAX, Math.atan(g)), -gx / g, -gz / g];
}

/** Um vetor da malha (escala 1) no mundo: a escala, o giro e o assento, como a matriz da instância. */
export function vetorNoMundo(p: V3, giro: number, escala: number, assenta: readonly number[] | null | undefined): V3 {
  const c = Math.cos(giro), s = Math.sin(giro);
  const x = (p[0] * c + p[2] * s) * escala, y = p[1] * escala, z = (-p[0] * s + p[2] * c) * escala;
  if (!assenta) return [x, y, z];
  const [a, dx, dz] = assenta, ca = Math.cos(a), sa = Math.sin(a);
  const desce = x * dx + z * dz;
  const anda = desce * ca + y * sa - desce;
  return [x + dx * anda, y * ca - desce * sa, z + dz * anda];
}

/** Onde a cova fica: o meio no chão e o giro que a deita no plano dele (`null` no plano). */
export interface CovaNoChao { x: number; y: number; z: number; assenta: [number, number, number] | null }

/** O quanto o chão pode fugir do plano da cova, e a distância mínima dela à água (u). */
const COVA_FOGE = 0.07;
const COVA_SECA = 0.15;
/**
 * A cova da caída de pé em (x, z), ou `null`: não abre onde o chão tem degrau
 * (barranco, cratera) nem com a borda na água. `bordaDaAgua`: > 0 dentro dela.
 */
export function covaDaCaida(
  x: number, z: number, giro: number, escala: number,
  chao: (x: number, z: number) => number, bordaDaAgua: (x: number, z: number) => number,
): CovaNoChao | null {
  const m = vetorNoMundo([COVA.x, 0, 0], giro, escala, null), cx = x + m[0], cz = z + m[2], y = chao(cx, cz), e = COVA.a * escala;
  const gx = (chao(cx + e, cz) - chao(cx - e, cz)) / (2 * e), gz = (chao(cx, cz + e) - chao(cx, cz - e)) / (2 * e);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU, p = vetorNoMundo([Math.cos(a) * COVA.a, 0, Math.sin(a) * COVA.b], giro, escala, null);
    if (Math.abs(chao(cx + p[0], cz + p[2]) - y - gx * p[0] - gz * p[2]) > COVA_FOGE) return null;
    if (bordaDaAgua(cx + p[0] * COVA.borda, cz + p[2] * COVA.borda) > -COVA_SECA) return null;
  }
  const g = Math.hypot(gx, gz);
  return { x: cx, y, z: cz, assenta: g < 1e-4 ? null : [Math.atan(g), -gx / g, -gz / g] };
}

/** Uma caída recente do mapa, como a grama precisa dela (`sim/flora_plano.recentesDaRegiao`). */
export interface RecenteNoChao {
  x: number; y: number; z: number; giro: number; escala: number;
  assenta: [number, number, number] | null;
  cova: CovaNoChao | null;
}

/** Um tufo da grama do jogo fora do semeio: o pé no mundo, o giro, o tombo e o tamanho. */
export interface TufoSolto { x: number; y: number; z: number; giro: number; tombo: number; tam: number }
/** Um cartão do carpete fora do semeio (`CartaoTouceira`). */
export interface CartaoSolto extends TufoSolto { alto: number }

/** Os pés da grama que cresce no torrão desta recente: saem com ela, quando alguém a empurra. */
export function pesDaTouceira({ x, y, z, giro, escala, assenta }: { x: number; y: number; z: number; giro: number; escala: readonly number[]; assenta?: readonly [number, number, number] | null }): { x: number; z: number }[] {
  const { tufos, cartoes } = gramaDasRecentes([{ x, y, z, giro, escala: escala[0], assenta: assenta ? [...assenta] : null, cova: null }]);
  return [...tufos, ...cartoes].map((t) => ({ x: t.x, z: t.z }));
}

/** R36: a grama em volta das recentes: onde a cova a tira (`folga` = meio cartão) e os tufos e cartões das touceiras. */
export function gramaDasRecentes(recentes: readonly RecenteNoChao[]): {
  tira: (x: number, z: number, folga: number) => boolean;
  tufos: TufoSolto[];
  cartoes: CartaoSolto[];
} {
  const covas = recentes.flatMap((r) =>
    (r.cova ? [{ x: r.cova.x, z: r.cova.z, c: Math.cos(r.giro), s: Math.sin(r.giro), e: r.escala }] : []));
  const noMundo = (r: RecenteNoChao, t: TufoTouceira): TufoSolto => {
    const p = vetorNoMundo(t.p, r.giro, r.escala, r.assenta), n = vetorNoMundo(t.n, r.giro, 1, r.assenta);
    return {
      x: r.x + p[0], y: r.y + p[1], z: r.z + p[2],
      giro: Math.atan2(n[0], n[2]), tombo: Math.acos(clamp(n[1], -1, 1)), tam: t.tam * r.escala,
    };
  };
  const tufos = recentes.flatMap((r) => tufosDaTouceira().map((t) => noMundo(r, t)));
  const cartoes = recentes.flatMap((r) => cartoesDaTouceira().map((t) => ({ ...noMundo(r, t), alto: t.alto * r.escala })));
  return {
    tira: (x, z, folga) => covas.some((v) => {
      const dx = x - v.x, dz = z - v.z;
      return Math.hypot((dx * v.c - dz * v.s) / (COVA.a * v.e + folga), (dx * v.s + dz * v.c) / (COVA.b * v.e + folga)) < 1.06;
    }),
    tufos,
    cartoes,
  };
}
