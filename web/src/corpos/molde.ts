/**
 * O MOLDE de um corpo de formas simples: as cascas, as bolas, as mechas e os tufos que os animais montam, já presas às juntas. Só
 * junta números; a malha do three nasce em `corpo_animal.ts`.
 *
 * Unidades: metros. O focinho aponta para +z, y para cima, +x é a esquerda do animal, e os pés pousam em y = 0.
 */
import { viradoParaFora } from '../bichos_forma';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from '../sim/v3';

/** Os tons que um corpo usa; a cor de cada um é da pele (`dados/corpos.json`). */
export const TONS = ['corpo', 'dorso', 'ventre', 'manta', 'mancha', 'ponta', 'pele', 'focinho', 'olho', 'brilho', 'casco', 'boca'] as const;
export type Tom = (typeof TONS)[number];

/** A quem o vértice se prende: uma junta, ou duas e quanto vai para a segunda (0 a 1). */
export type Preso = string | readonly [string, string, number];

export interface Molde {
  readonly pos: number[];
  readonly tom: Tom[];
  readonly preso: Preso[];
  /** A normal escolhida do vértice; `null` fica com a da face. */
  readonly normal: (V3 | null)[];
}

export const novoMolde = (): Molde => ({ pos: [], tom: [], preso: [], normal: [] });

/** Um anel da casca: o centro, a meia-largura, quanto sobe e quanto desce dele (sem `baixo`, o mesmo), e a junta. */
export interface Anel {
  readonly c: V3;
  readonly w: number;
  readonly cima: number;
  readonly baixo?: number;
  /** Abaixo de 1, o anel é mais cheio que a elipse: o lado sobe a prumo e a quina some. */
  readonly cheio?: number;
  readonly j: Preso;
}

/** O tom de um ponto da casca: `alto` vai de −1 (embaixo) a 1 (em cima); `k` é o anel. */
export type TomDaCasca = Tom | ((alto: number, k: number) => Tom);

interface Vertice { readonly p: V3; readonly j: Preso; readonly t: Tom; readonly n?: V3 }

function tri(m: Molde, a: Vertice, b: Vertice, c: Vertice, dentro: V3): void {
  for (const v of viradoParaFora(a.p, b.p, c.p, dentro) ? [a, b, c] : [a, c, b]) {
    m.pos.push(v.p[0], v.p[1], v.p[2]);
    m.tom.push(v.t);
    m.preso.push(v.j);
    m.normal.push(v.n ?? null);
  }
}

const LADO: V3 = [1, 0, 0];

/** Para onde fica o alto e o lado do anel `k`. */
function eixosDoAnel(aneis: readonly Anel[], k: number, lado: V3): { cima: V3; larg: V3 } {
  const t = unit(sub(aneis[Math.min(aneis.length - 1, k + 1)].c, aneis[Math.max(0, k - 1)].c));
  let cima = unit(cruz(t, lado));
  // O alto do anel é o alto do mundo, vá a casca para onde for; na perna, que desce a prumo, é a frente.
  if (Math.abs(cima[1]) > Math.abs(cima[2]) ? cima[1] < 0 : cima[2] < 0) cima = [-cima[0], -cima[1], -cima[2]];
  return { cima, larg: unit(cruz(cima, t)) };
}

/** A casca em `k` (o anel, com fração): os dois anéis em volta, o meio, os eixos, a meia-largura, a meia-altura (a de baixo, com `sobe` negativo) e a distância entre os dois. */
export function noAnel(aneis: readonly Anel[], k: number, sobe = 1): { a: Anel; b: Anel; t: number; c: V3; larg: V3; cima: V3; w: number; h: number; longe: number } {
  const i = Math.max(0, Math.min(aneis.length - 2, Math.floor(k))), t = k - i, a = aneis[i], b = aneis[i + 1], A = eixosDoAnel(aneis, i, LADO), B = eixosDoAnel(aneis, i + 1, LADO);
  const entre = (p: V3, q: V3): V3 => soma(mul(p, 1 - t), mul(q, t)), alto = (o: Anel): number => (sobe >= 0 ? o.cima : o.baixo ?? o.cima), d = sub(b.c, a.c);
  return { a, b, t, c: entre(a.c, b.c), larg: unit(entre(A.larg, B.larg)), cima: unit(entre(A.cima, B.cima)), w: a.w * (1 - t) + b.w * t, h: alto(a) * (1 - t) + alto(b) * t, longe: Math.sqrt(ponto(d, d)) };
}

/** A casca que passa pelos anéis, fechada nas pontas. Com `bico`, a última fecha nesse ponto. `lado` é a direção da largura: x no tronco e na perna, z na asa. */
export function casca(m: Molde, aneis: readonly Anel[], lados: number, tom: TomDaCasca, bico?: V3, lado = LADO): void {
  const n = aneis.length, tomEm = typeof tom === 'string' ? (): Tom => tom : tom;
  const voltas = aneis.map((a, k) => {
    const { cima, larg } = eixosDoAnel(aneis, k, lado);
    return Array.from({ length: lados }, (_, i): Vertice => {
      const ang = ((i + 0.5) / lados) * Math.PI * 2, s = Math.sin(ang), x = Math.cos(ang), e = a.cheio ?? 1, enche = (v: number): number => (e === 1 ? v : Math.sign(v) * Math.abs(v) ** e), w = enche(x) * a.w, h = enche(s) * (s > 0 ? a.cima : a.baixo ?? a.cima);
      const p: V3 = [a.c[0] + larg[0] * w + cima[0] * h, a.c[1] + larg[1] * w + cima[1] * h, a.c[2] + larg[2] * w + cima[2] * h];
      return { p, j: a.j, t: tomEm(s, k) };
    });
  });
  for (let k = 0; k + 1 < n; k++) {
    const A = voltas[k], B = voltas[k + 1], meio: V3 = [(aneis[k].c[0] + aneis[k + 1].c[0]) / 2, (aneis[k].c[1] + aneis[k + 1].c[1]) / 2, (aneis[k].c[2] + aneis[k + 1].c[2]) / 2];
    for (let i = 0; i < lados; i++) {
      const i2 = (i + 1) % lados;
      tri(m, A[i], B[i], B[i2], meio);
      tri(m, A[i], B[i2], A[i2], meio);
    }
  }
  const tampa = (volta: Vertice[], a: Anel, dentro: V3, em: V3): void => {
    const centro: Vertice = { p: em, j: a.j, t: tomEm(0, a === aneis[0] ? 0 : n - 1) };
    for (let i = 0; i < lados; i++) tri(m, volta[i], volta[(i + 1) % lados], centro, dentro);
  };
  tampa(voltas[0], aneis[0], aneis[1].c, aneis[0].c);
  tampa(voltas[n - 1], aneis[n - 1], aneis[n - 2].c, bico ?? aneis[n - 1].c);
}

/** Uma bola achatada: `r` são os raios em x, y e z. */
export function bola(m: Molde, c: V3, r: V3, lados: number, andares: number, j: Preso | ((p: V3) => Preso), t: Tom): void {
  const ponto = (a: number, i: number): Vertice => {
    const v = (a / andares) * Math.PI, h = ((i + (a % 2) / 2) / lados) * Math.PI * 2;
    const u: V3 = [Math.sin(v) * Math.sin(h), Math.cos(v), Math.sin(v) * Math.cos(h)];
    const p: V3 = [c[0] + u[0] * r[0], c[1] + u[1] * r[1], c[2] + u[2] * r[2]];
    return { p, j: typeof j === 'function' ? j(u) : j, t };
  };
  for (let a = 0; a < andares; a++) for (let i = 0; i < lados; i++) {
    // Os andares se desencontram meia face: a faceta é um triângulo, e não uma placa.
    const A = ponto(a, i), A2 = ponto(a, i + 1), B = ponto(a + 1, i), B2 = ponto(a + 1, i + 1);
    if (a % 2 === 0) {
      if (a + 1 < andares) tri(m, B, B2, A2, c);
      if (a > 0) tri(m, A, A2, B, c);
    } else {
      if (a + 1 < andares) tri(m, A, B, B2, c);
      tri(m, A, A2, B2, c);
    }
  }
}

/** Uma mecha de pelo ou pena curta: lasca de três faces, de `base` até `ate`, com `larg` de largura na raiz. */
export function mecha(m: Molde, base: V3, ate: V3, larg: number, fora: V3, j: Preso, tom: Tom, ponta: Tom = tom): void {
  const eixo = unit(sub(ate, base)), lado = unit(cruz(eixo, fora)), alto = unit(cruz(lado, eixo));
  const v = (l: number, h: number): Vertice => ({ p: soma(base, [lado[0] * l + alto[0] * h, lado[1] * l + alto[1] * h, lado[2] * l + alto[2] * h]), j, t: tom });
  const a = v(-larg / 2, 0), b = v(larg / 2, 0), c = v(0, larg * 0.32), p: Vertice = { p: ate, j, t: ponta };
  const dentro: V3 = [(a.p[0] + b.p[0] + c.p[0] + ate[0]) / 4, (a.p[1] + b.p[1] + c.p[1] + ate[1]) / 4, (a.p[2] + b.p[2] + c.p[2] + ate[2]) / 4];
  tri(m, a, c, p, dentro);
  tri(m, b, c, p, dentro);
  tri(m, a, b, p, dentro);
}

/**
 * Um tufo de pelo fino: lâmina de duas águas, deitada de `base` até `ate`. Recebe luz como a superfície sob ela
 * (`fora`), e muitos deles leem como pelagem macia, e não como espinhos. `dentro` é o meio do corpo.
 */
export function tufo(m: Molde, base: V3, ate: V3, larg: number, fora: V3, dentro: V3, jBase: Preso, jAte: Preso, tom: Tom, ponta: Tom): void {
  const lado = unit(cruz(sub(ate, base), fora)), de = (l: number, h: number): V3 => [0, 1, 2].map((e) => base[e] + lado[e] * l + fora[e] * h) as V3;
  const luz = (l: number): V3 => unit([0, 1, 2].map((e) => fora[e] + lado[e] * l) as V3);
  for (const s of [-1, 1]) tri(m, { p: de((s * larg) / 2, 0), j: jBase, t: tom, n: luz(s * 0.3) }, { p: de(0, larg * 0.16), j: jBase, t: tom, n: luz(s * 0.1) }, { p: ate, j: jAte, t: ponta, n: luz(s * 0.2) }, dentro);
}

/** O contorno de uma pena: a que parte do comprimento, e que parte da largura. Cheia até perto do fim, com a ponta redonda. */
const CONTORNO = [[0, 0.5], [0.28, 1], [0.8, 0.94], [0.94, 0.56]] as const;

/** Uma pena: lâmina fina da raiz `de` à ponta `ate`. A luz dobra de leve de uma beira à outra, e as vizinhas leem como penas, não como placa. `soCima` deixa sem avesso a que tem outra por baixo. */
export function pena(m: Molde, de: V3, ate: V3, larg: number, fora: V3, j: Preso, tom: Tom, ponta: Tom, soCima = false): void {
  const eixo = sub(ate, de), lado = unit(cruz(eixo, fora)), em = (t: number, l: number, h: number): V3 => soma(soma(de, mul(eixo, t)), soma(mul(lado, l), mul(fora, h)));
  for (const s of soCima ? [1] : [1, -1]) {
    const luz = (l: number): V3 => unit(soma(mul(fora, s), mul(lado, l * 0.35)));
    const beira = CONTORNO.map(([t, w], k) => [-1, 1].map((l): Vertice => ({ p: em(t, (l * w * larg) / 2, s * 0.0015), j, t: k > 2 ? ponta : tom, n: luz(l) })));
    const fim: Vertice = { p: ate, j, t: ponta, n: luz(0) }, dentro = em(0.5, 0, -s);
    for (let k = 0; k + 1 < beira.length; k++) {
      tri(m, beira[k][0], beira[k][1], beira[k + 1][1], dentro);
      tri(m, beira[k][0], beira[k + 1][1], beira[k + 1][0], dentro);
    }
    tri(m, beira[beira.length - 1][0], beira[beira.length - 1][1], fim, dentro);
  }
}

/** O mesmo pedaço dos dois lados: `f` recebe +1 (esquerda) e −1 (direita), e o sufixo da junta. */
export function dosDoisLados(f: (s: 1 | -1, sufixo: 'E' | 'D') => void): void {
  f(1, 'E');
  f(-1, 'D');
}
