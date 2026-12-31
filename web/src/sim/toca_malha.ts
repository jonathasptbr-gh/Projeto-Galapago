/**
 * E6h, ENSAIO (só neste ramo): as três formas de toca, geradas aqui e somadas ao asset da flora, no material da
 * casca (o mesmo de tronco e pedra). Espaço local: piso em y = 0, a boca em z = 0 olhando para +z, o vão para trás.
 * O chão em volta quem molda é `mapa/recanto.comToca`.
 */
import { Oficina, raiz, tubo, type MalhaCaido } from './caidos_malha';
import { misturarHex } from './cor';
import { direcoes } from './pedra_malha';
import { poliedro } from './pedra_peca';
import { sorteio } from './rng';
import { pecaGasta, type Plano } from './rocha_gasta';
import { mul, soma, sub, unit, type V3 } from './v3';

export const FORMAS_DE_TOCA = ['raizes', 'laje', 'barranco'] as const;
export type FormaToca = (typeof FORMAS_DE_TOCA)[number];
export const malhaDaToca = (f: FormaToca): string => `Toca_${f}`;

const TERRA = '#5a4330', TERRA_CLARA = '#66503b', FUNDO = '#140d08', RELVA = '#4d5f2b';
const CASCA = '#8a745c', CASCA_FUNDA = '#54443a', PALHA = '#a89c74', PALHA_FUNDA = '#766947';
const PEDRA = '#9d968b', PEDRA_CLARA = '#b3aca0', PEDRA_FUNDA = '#6a645b', LIMO = '#7f9b65';

/** O vão por dentro (u): meia largura e altura na boca, e o fundo. */
const VAO = { meia: 0.8, alto: 0.98, fundo: 1.6 } as const;
/** O telhado de terra por fora: meia largura, a frente, a crista e o fim, e as alturas delas. */
const TELHADO = { meia: 1.62, frente: 0.16, atras: -3.1 } as const;

const noVao = (u: number, t: number): V3 => {
  const k = Math.sqrt(1 - (0.8 * t) ** 2);
  return [VAO.meia * k * Math.cos(u), VAO.alto * (0.35 + 0.65 * k) * Math.sin(u) ** 0.75, -VAO.fundo * t];
};
/** A altura do telhado ao longo dele (0 na frente, 1 atrás). */
const cumeeira = (t: number, f: FormaToca): number => (f === 'raizes' ? 1.22 : 1.26) + 0.2 * Math.sin(Math.PI * Math.min(1, 1.5 * t)) - 0.2 * Math.max(0, t - 0.55) / 0.45;
function noTelhado(u: number, t: number, f: FormaToca): V3 {
  const treme = 0.05 * Math.sin(5.3 * u + 7 * t) + 0.04 * Math.sin(11 * u - 5 * t), meia = TELHADO.meia * (1 + 0.12 * Math.sin(Math.PI * t));
  // A frente é redonda: o alto avança menos que os lados.
  const z = TELHADO.frente + (TELHADO.atras - TELHADO.frente) * t - 0.22 * (1 - t) * Math.sin(u) ** 2 + 0.6 * treme;
  return [(meia + treme) * Math.cos(u), (cumeeira(t, f) + treme) * Math.sin(u) ** 0.8, z];
}

/** Uma folha de pontos `[i][j]` em triângulos, com a normal da própria folha, amaciada. */
function folha(o: Oficina, p: V3[][], cor: (i: number, j: number, n: V3) => string, fora: (i: number, j: number) => V3): void {
  const I = p.length, J = p[0].length;
  const n = p.map((l, i) => l.map((_, j) => {
    const a = sub(p[Math.min(I - 1, i + 1)][j], p[Math.max(0, i - 1)][j]), b = sub(p[i][Math.min(J - 1, j + 1)], p[i][Math.max(0, j - 1)]);
    const c: V3 = unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]), f = fora(i, j);
    return c[0] * f[0] + c[1] * f[1] + c[2] * f[2] < 0 ? mul(c, -1) : c;
  }));
  for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) {
    const q: Array<[number, number]> = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]] as const) {
      const [A, B, C] = [q[a], q[b], q[c]];
      o.tri(p[A[0]][A[1]], p[B[0]][B[1]], p[C[0]][C[1]], [A, B, C].map(([s, k]) => cor(s, k, n[s][k])) as [string, string, string],
        [n[A[0]][A[1]], n[B[0]][B[1]], n[C[0]][C[1]]], fora(i, j));
    }
  }
}

/** O vão escuro e a cama de palha, iguais nas três. */
function vaoECama(o: Oficina, r: () => number): void {
  const N = 12, M = 5, p: V3[][] = [];
  for (let s = 0; s <= M; s++) p.push(Array.from({ length: N + 1 }, (_, k) => noVao((Math.PI * k) / N, s / M)));
  folha(o, p, (s, k) => misturarHex(k % 3 ? TERRA : TERRA_CLARA, FUNDO, Math.min(1, 0.25 + 1.15 * (s / M))), (s, k) => unit(sub([0, 0.35, p[s][k][2]], p[s][k])));
  const meio: V3 = [0, 0.3, -VAO.fundo];
  for (let k = 0; k <= N; k++) o.tri(p[M][k], p[M][(k + 1) % (N + 1)], meio, [FUNDO, FUNDO, FUNDO], [[0, 0, 1], [0, 0, 1], [0, 0, 1]], [0, 0, 1]);
  // O piso, de terra, até um passo fora da boca.
  const piso: V3[][] = [];
  for (let s = 0; s <= 5; s++) piso.push([-1, -0.5, 0, 0.5, 1].map((x) => [x * (s === 0 ? 0.55 : 0.84), 0.035 - (s === 0 ? 0.07 : 0), 0.6 - 0.48 * s] as V3));
  folha(o, piso, (s) => misturarHex(TERRA_CLARA, FUNDO, Math.max(0, (s - 2) / 3.4)), () => [0, 1, 0]);
  // A cama: um ninho raso de capim seco, com a beira alta e a palha solta.
  const c: V3 = [0, 0.05, -0.6], cama: V3[][] = [];
  const perfil = [[0.02, 0.03], [0.45, 0.04], [0.72, 0.1], [0.9, 0.12], [1.08, 0.02]] as const;
  for (const [d, y] of perfil) cama.push(Array.from({ length: 25 }, (_, k) => {
    const a = (k / 24) * 2 * Math.PI, e = d * (1 + 0.05 * Math.sin(5 * a + 9 * d));
    return [c[0] + 0.72 * e * Math.cos(a), c[1] + y * (1 + 0.25 * Math.sin(3 * a + 1) + 0.2 * Math.sin(11 * a + 5 * d)), c[2] + 0.68 * e * Math.sin(a)] as V3;
  }));
  const naLuz = (z: number, cor: string): string => misturarHex(cor, FUNDO, Math.min(0.75, Math.max(0, -z - 0.25)));
  folha(o, cama, (i, k) => naLuz(cama[i][k][2], misturarHex(PALHA_FUNDA, k % 3 === i % 3 ? TERRA : PALHA, 0.15 + 0.5 * Math.abs(Math.sin(12.9 * k + 7.3 * i)))), () => [0, 1, 0]);
  for (let k = 0; k < 210; k++) {
    const a = r() * 2 * Math.PI, d = k % 3 ? 0.62 + 0.62 * r() : 0.6 * r(), t = a + Math.PI / 2 + (r() - 0.5) * 1.3, l = 0.12 + 0.15 * r();
    const q: V3 = [c[0] + 0.72 * d * Math.cos(a), d < 0.6 ? 0.11 + 0.03 * r() : 0.2 - 0.36 * Math.abs(d - 0.85), c[2] + 0.68 * d * Math.sin(a)], v: V3 = [Math.cos(t) * l, 0.02 + 0.07 * r(), Math.sin(t) * l], w: V3 = [-Math.sin(t) * 0.017, 0, Math.cos(t) * 0.017];
    const cor = naLuz(q[2], r() < 0.45 ? PALHA : r() < 0.6 ? PALHA_FUNDA : '#cfc49a');
    o.tri(sub(sub(q, v), w), soma(sub(q, v), w), soma(q, v), [cor, cor, cor], [[0, 1, 0], [0, 1, 0], [0, 1, 0]], [0, 1, 0]);
  }
}

/** A terra por cima e a cara dela em volta da boca. */
function telhado(o: Oficina, f: FormaToca): void {
  const N = 16, M = 7, p: V3[][] = [];
  for (let s = 0; s <= M; s++) p.push(Array.from({ length: N + 1 }, (_, k) => noTelhado((Math.PI * k) / N, s / M, f)));
  folha(o, p, (_, k, n) => (n[1] > 0.45 ? RELVA : k % 2 ? TERRA : TERRA_CLARA), (s, k) => unit([p[s][k][0], p[s][k][1] + 0.2, 0]));
  const cara: V3[][] = [];
  for (let s = 0; s <= 3; s++) cara.push(Array.from({ length: N + 1 }, (_, k) => {
    const u = (Math.PI * k) / N, a = noTelhado(u, 0, f), b = noVao(u, 0), t = s / 3, m = soma(mul(a, 1 - t), mul(b, t));
    return [m[0], m[1], m[2] + 0.13 * Math.sin(Math.PI * t) + (s === 1 || s === 2 ? 0.03 * Math.sin(9 * u + 2 * s) : 0)] as V3;
  }));
  folha(o, cara, (s, k) => (s === 0 ? misturarHex(RELVA, TERRA, 0.5) : s === 3 ? misturarHex(TERRA, FUNDO, 0.35) : (s + k) % 2 ? TERRA : TERRA_CLARA), () => [0, 0.1, 1]);
}

/** Uma peça de pedra de quina gasta, cortada por planos como a do jogo (`pedra_malha`), com limo no alto. */
function peca(o: Oficina, planos: readonly Plano[], leva: (p: V3) => V3, limo: number, r: () => number): void {
  const c = leva([0, 0, 0]), gasta = pecaGasta(planos, 0.05, () => true), tons = gasta.planos.map(() => r());
  poliedro(gasta.planos, (a, b, d, _, i) => {
    const [A, B, D] = [leva(a), leva(b), leva(d)], u = sub(B, A), v = sub(D, A);
    let n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    if (n[0] * (A[0] - c[0]) + n[1] * (A[1] - c[1]) + n[2] * (A[2] - c[2]) < 0) n = mul(n, -1);
    const cor = n[1] > 0.75 && tons[i] < limo ? misturarHex(LIMO, PEDRA, 0.35) : misturarHex(PEDRA_FUNDA, tons[i] < 0.5 ? PEDRA : PEDRA_CLARA, 0.3 + 0.7 * Math.max(0, 0.45 + 0.55 * n[1]));
    o.tri(A, B, D, [cor, cor, cor], [n, n, n], n);
  }, gasta.faces);
}

/** Um bloco torto, meio enterrado. */
function pedra(o: Oficina, c: V3, tam: V3, r: () => number, giro = 0, limo = 0.4): void {
  const s = Math.sin(giro), k = Math.cos(giro);
  peca(o, direcoes(10, 0.55, r).map((n) => ({ n, d: 0.76 + 0.24 * r() })), (p) => [c[0] + p[0] * tam[0] * k + p[2] * tam[2] * s, c[1] + p[1] * tam[1], c[2] - p[0] * tam[0] * s + p[2] * tam[2] * k], limo, r);
}

/** A laje: uma placa torta que sai do morrinho, erguida na frente e enterrada atrás. */
function laje(o: Oficina, r: () => number): void {
  const planos: Plano[] = [{ n: unit([0.05, -1, 0]), d: 0.95 }, { n: unit([0.1, 1, 0.06]), d: 0.92 }, { n: unit([-0.25, 1, -0.2]), d: 0.98 }];
  for (const [a, d] of [[0.15, 0.98], [0.95, 0.9], [1.7, 0.8], [2.35, 0.93], [3.2, 1], [4.1, 0.9], [5.3, 0.95]] as const) planos.push({ n: unit([Math.cos(a), 0.12 + 0.2 * r(), Math.sin(a)]), d });
  const sobe = 0.12;
  peca(o, planos, (p) => {
    const z = 1.9 * p[2];
    return [0.06 + 1.85 * p[0], 0.98 + 0.21 * p[1] + sobe * z, -1.2 + z];
  }, 0.45, r);
}

const bezier = (p: readonly V3[], t: number): V3 => {
  let q = [...p];
  while (q.length > 1) q = q.slice(1).map((b, i) => soma(mul(q[i], 1 - t), mul(b, t)));
  return q[0];
};
function raizGrossa(o: Oficina, p: readonly V3[], r0: number, r1: number, fase: number): void {
  const n = 11, centros: V3[] = [], raios: number[] = [];
  for (let s = 0; s <= n; s++) {
    const t = s / n, c = bezier(p, t);
    centros.push([c[0] + 0.05 * Math.sin(fase + 6 * t), c[1] + 0.04 * Math.sin(2 * fase + 7 * t), c[2]]);
    raios.push((r0 + (r1 - r0) * t ** 0.8) * (1 + 0.1 * Math.sin(fase * 3 + 9 * t)));
  }
  tubo(o, { centros, raios, lados: 8, cor: (s, k) => misturarHex(k % 2 ? CASCA : CASCA_FUNDA, k === 0 && (s + Math.round(fase)) % 4 === 0 ? LIMO : CASCA, 0.35), sulcos: [1, 0.88, 1.05, 0.9, 1, 0.86, 1.04, 0.92] });
}

/** Uma raiz que segue a relva: os pontos são (ângulo, ao longo) do telhado, meio enterrada nela. */
function raizNoTelhado(o: Oficina, q: ReadonlyArray<readonly [number, number]>, r0: number, r1: number, fase: number): void {
  raizGrossa(o, q.map(([u, t]) => {
    const p = noTelhado(Math.min(Math.PI - 0.02, Math.max(0.02, u)), Math.max(0, t), 'raizes'), baixo = Math.max(0, -u, u - Math.PI);
    return [p[0] * (1 + 1.4 * baixo), p[1] + (baixo > 0 ? -0.22 : 0.13), p[2] - 5 * Math.min(0, t) + 1.2 * baixo] as V3;
  }), r0, r1, fase);
}

export function criarToca(f: FormaToca): MalhaCaido {
  const o = new Oficina(), r = sorteio(0x70ca + f.length * 7919);
  vaoECama(o, r);
  if (f !== 'laje') telhado(o, f);
  if (f === 'barranco') {
    // A franja de raiz fina que pende da relva e as pedras que calçam a boca.
    for (let k = 0; k < 13; k++) {
      const u = 0.5 + (Math.PI - 1) * ((k + 0.7 * r()) / 13), a = noTelhado(u, 0, f), b = noVao(u, 0), q = 0.25 + 0.5 * r();
      raiz(o, [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, 0.2], [(r() - 0.5) * 0.5, -1, 0.3], 0.22 + 0.36 * r(), 0.022, 0.007, { segs: 4, lados: 4, queda: 0.1, ponta: 'fina', cor: ['#6e5238', '#9a7b58'], r });
    }
    pedra(o, [-1.06, 0.14, 0.24], [0.33, 0.27, 0.28], r, 0.4);
    pedra(o, [1.1, 0.18, 0.2], [0.3, 0.34, 0.3], r, -0.5);
    pedra(o, [1.42, 0.06, 0.5], [0.2, 0.16, 0.18], r, 0.2);
  } else if (f === 'laje') {
    laje(o, r);
    // Os blocos em que ela se apoia, meio engolidos pelo morrinho, e as pedras soltas da frente.
    pedra(o, [-1.2, 0.38, -0.12], [0.5, 0.72, 0.55], r, 0.3);
    pedra(o, [1.22, 0.36, -0.2], [0.52, 0.76, 0.6], r, -0.4);
    pedra(o, [-1.25, 0.4, -1.2], [0.5, 0.62, 0.7], r, 0.1);
    pedra(o, [1.3, 0.4, -1.3], [0.52, 0.62, 0.7], r, -0.1);
    pedra(o, [-1.75, 0.12, 0.42], [0.34, 0.3, 0.32], r, 0.9);
    pedra(o, [1.75, 0.05, 0.5], [0.24, 0.22, 0.26], r, 0.2);
    pedra(o, [1.35, 0.02, 0.8], [0.15, 0.12, 0.15], r, 0.7);
  } else {
    // Duas raízes mestras descem o morrinho e emolduram a boca; as outras abraçam os lados e somem no chão.
    raizNoTelhado(o, [[1.75, 0.95], [1.95, 0.6], [2.25, 0.25], [2.5, 0], [2.95, -0.03], [3.25, -0.06]], 0.36, 0.15, 1);
    raizNoTelhado(o, [[1.35, 0.95], [1.2, 0.55], [0.85, 0.2], [0.6, 0], [0.15, -0.03], [-0.12, -0.07]], 0.37, 0.14, 2.2);
    raizNoTelhado(o, [[1.6, 0.95], [1.62, 0.5], [1.5, 0.15], [1.2, -0.01], [0.75, -0.05], [0.3, -0.05]], 0.2, 0.05, 3.4);
    raizNoTelhado(o, [[1.9, 0.98], [2.4, 0.8], [2.8, 0.55], [3.3, 0.35]], 0.3, 0.1, 4.1);
    raizNoTelhado(o, [[1.2, 0.98], [0.75, 0.82], [0.35, 0.6], [-0.15, 0.4]], 0.3, 0.1, 5.3);
    raizNoTelhado(o, [[1.7, 0.9], [2.1, 0.55], [2.5, 0.3], [2.8, 0.12], [3.25, 0.1]], 0.15, 0.05, 6.4);
    for (let k = 0; k < 7; k++) {
      const u = 0.7 + (Math.PI - 1.4) * ((k + r()) / 7), b = noVao(u, 0);
      raiz(o, [b[0] * 1.08, b[1] + 0.1, 0.16], [(r() - 0.5) * 0.6, -1, 0.25], 0.2 + 0.25 * r(), 0.02, 0.006, { segs: 4, lados: 4, queda: 0.1, ponta: 'fina', cor: [CASCA, '#9a7b58'], r });
    }
  }
  return o.malha();
}

export const malhasDeToca = (): Record<string, MalhaCaido> => Object.fromEntries(FORMAS_DE_TOCA.map((f) => [malhaDaToca(f), criarToca(f)]));

export interface PontoDoTelhado { p: V3; n: V3; tam: number; cartao: boolean; alto: number }
const prontos = new Map<FormaToca, PontoDoTelhado[]>();
/** Onde a grama do lugar cresce em cima da toca. Na laje, só na beira de trás. */
export function telhadoDaToca(f: FormaToca): readonly PontoDoTelhado[] {
  let out = prontos.get(f);
  if (out) return out;
  out = [];
  const r = sorteio(0x9e1a);
  const I = 15, J = 15;
  for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
    const t = Math.min(1, (i + 0.8 * r()) / (I - 1)), u = 0.3 + (Math.PI - 0.6) * ((j + r()) / J);
    if (f === 'laje' && t < 0.72) continue;
    const e = 0.03, p = noTelhado(u, t, f), a = sub(noTelhado(u + e, t, f), p), b = sub(noTelhado(u, t + e, f), p);
    let n = unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
    if (n[1] < 0) n = mul(n, -1);
    out.push({ p: soma(p, mul(n, -0.03)), n, tam: 0.75 + 0.35 * r(), cartao: (i + j) % 3 !== 0, alto: 0.7 + 0.3 * r() });
  }
  prontos.set(f, out);
  return out;
}
