/**
 * PEÇAS DO BARRANCO (RT8b) — malhas geradas em código, puras e determinísticas
 * (sem `three`, sem `Math.random`), somadas ao asset da flora
 * (`flora_detalhada.comRaizes`): a raiz grossa que sai da parede e volta a
 * entrar, o bloco de terra encravado nela, o torrão caído no pé e o capim que pende da borda.
 *
 * Mesmo formato do asset (`v` em trios, `c` uma cor por vértice, frente
 * horária vista de fora, a convenção que `makeGeometry` inverte). Quem as põe
 * no mundo é `mapa/pecas_barranco`.
 */
import { misturarHex } from './cor';
import { direcoes, poliedro } from './pedra_malha';
import { smoothstep, sorteio } from './rng';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

export interface MalhaBarranco { v: number[]; c: string[]; n: number[]; tri: number }

export const PREFIXO_BARRANCO = { raiz: 'Raizes_grossas', bloco: 'Blocos_de_terra', torrao: 'Torroes', capim: 'Capins_da_borda' } as const;
export type PecaBarranco = keyof typeof PREFIXO_BARRANCO;
export const VARIANTES_BARRANCO = 3;

/** A raiz grossa na escala 1: quanto desce pela parede e quanto o meio dela sai (u). */
export const RAIZ_GROSSA = { desce: 1.5, sai: 0.62 } as const;

const COR_RAIZ = ['#3a2f25', '#75644f'] as const;
const COR_TERRA = ['#2a1e15', '#583f29'] as const;
const COR_CAPIM = ['#33501f', '#7d9a41'] as const;

/** Põe um triângulo virado para `fora`, com a normal e a cor de cada ponto. */
function tri(out: MalhaBarranco, pts: readonly [V3, V3, V3], ns: readonly [V3, V3, V3], cs: readonly [string, string, string], fora: V3): void {
  const t = cruz(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
  if (Math.hypot(...t) < 1e-9) return;
  for (const q of ponto(t, fora) > 0 ? [0, 2, 1] : [0, 1, 2]) {
    out.v.push(...pts[q]);
    out.n.push(...ns[q]);
    out.c.push(cs[q]);
  }
  out.tri++;
}

/** Um galho de raiz pelos `centros`, de `grossa` a `fina` (u), com `lados` faces e nós. */
function tubo(out: MalhaBarranco, centros: readonly V3[], grossa: number, fina: number, lados: number, r: () => number): void {
  const fim = centros.length - 1, nos = centros.map(() => 0.85 + 0.3 * r());
  const anel = centros.map((c, i): V3[] => {
    const rumo = unit(sub(centros[Math.min(fim, i + 1)], centros[Math.max(0, i - 1)]));
    const a = unit(cruz(rumo, Math.abs(rumo[0]) > 0.8 ? [0, 0, 1] : [1, 0, 0])), b = cruz(rumo, a), raio = (grossa + (fina - grossa) * (i / fim)) * nos[i];
    return Array.from({ length: lados }, (_, k): V3 => {
      const g = (k / lados) * Math.PI * 2;
      return soma(c, soma(mul(a, Math.cos(g) * raio), mul(b, Math.sin(g) * raio)));
    });
  });
  for (let i = 0; i < fim; i++) for (let k = 0; k < lados; k++) {
    const l = (k + 1) % lados, p = [anel[i][k], anel[i + 1][k], anel[i + 1][l], anel[i][l]], c = [centros[i], centros[i + 1], centros[i + 1], centros[i]];
    const ns = p.map((q, j) => unit(sub(q, c[j]))), fora = unit(soma(ns[0], ns[2]));
    // Mais clara em cima, onde a chuva lava, e em fibras ao longo dela.
    const cs = ns.map((n) => misturarHex(COR_RAIZ[0], COR_RAIZ[1], 0.25 + 0.4 * smoothstep(-0.6, 0.9, n[1] + 0.5 * n[2]) + 0.3 * ((k * 0.37 + i * 0.13) % 1)));
    tri(out, [p[0], p[1], p[2]], [ns[0], ns[1], ns[2]], [cs[0], cs[1], cs[2]], fora);
    tri(out, [p[0], p[2], p[3]], [ns[0], ns[2], ns[3]], [cs[0], cs[2], cs[3]], fora);
  }
}

/**
 * A raiz grossa, no espaço da parede: a face é o plano z = 0, com +Z para fora
 * e −Y parede abaixo. Nasce enterrada, sai num arco e volta a entrar; dela
 * partem duas ou três mais finas, que também entram na terra.
 */
function raizGrossa(out: MalhaBarranco, r: () => number): void {
  const { desce, sai } = RAIZ_GROSSA, lado = r() < 0.5 ? -1 : 1, larga = lado * (0.45 + 0.65 * r()), volta = 0.16 + 0.12 * r();
  const linha = (t: number): V3 => [larga * t + 0.09 * Math.sin(t * 9 + larga * 5), 0.12 - desce * t + 0.05 * Math.sin(t * 7), sai * Math.sin(Math.PI * Math.min(1, t * (1 + volta))) ** 0.8 * (1 - 0.35 * t) - 0.16 * smoothstep(0.7, 1, t) - 0.12 * (1 - smoothstep(0, 0.12, t))];
  tubo(out, Array.from({ length: 9 }, (_, i) => linha(i / 8)), 0.085 + 0.025 * r(), 0.04, 5, r);
  for (let k = 0, n = 2 + Math.floor(r() * 2); k < n; k++) {
    const t = 0.22 + 0.2 * k + 0.1 * r(), p = linha(t), para = (k % 2 ? 1 : -1) * lado * (0.3 + 0.4 * r()), cai = 0.45 + 0.4 * r();
    tubo(out, Array.from({ length: 5 }, (_, i): V3 => {
      const u = i / 4;
      return [p[0] + para * u, p[1] - cai * u * u - 0.12 * u, p[2] * (1 - u * u) + 0.1 * Math.sin(u * 3) - 0.14 * u * u];
    }), 0.04, 0.014, 4, r);
  }
}

/** Um caroço de terra de faces tortas em `centro`, com as meias medidas `meia`; some o que fica `dentro` da terra. */
function caroco(out: MalhaBarranco, centro: V3, meia: V3, faces: number, mole: number, r: () => number, dentro: (p: V3) => boolean): void {
  poliedro(direcoes(faces, 0.7, r).map((n) => ({ n, d: 0.72 + 0.28 * r() })), (a, b, d, n) => {
    const leva = (p: V3): V3 => [centro[0] + p[0] * meia[0], centro[1] + p[1] * meia[1], centro[2] + p[2] * meia[2]], pts: [V3, V3, V3] = [leva(a), leva(b), leva(d)];
    if (pts.every(dentro)) return;
    const vira = (q: V3): V3 => unit([q[0] / meia[0], q[1] / meia[1], q[2] / meia[2]]), face = vira(n);
    // Parte da face, parte da esfera: terra é mais mole que pedra.
    const ns = [a, b, d].map((p) => unit(soma(mul(face, 1 - mole), mul(vira(unit(p)), mole)))) as [V3, V3, V3];
    // O topo claro, a barriga de baixo escura: na sombra do morro é o tom que mostra o volume.
    const tom = 0.06 + 0.66 * smoothstep(-0.7, 0.9, face[1]) + 0.28 * Math.abs((n[0] * 7.3 + n[2] * 3.1) % 1), cor = misturarHex(COR_TERRA[0], COR_TERRA[1], tom);
    tri(out, pts, ns, [cor, cor, cor], face);
  });
}

/** O torrão: o pé dele sob o chão. Meia largura ~1. */
function torrao(out: MalhaBarranco, r: () => number): void {
  const alto = 0.62 + 0.2 * r();
  caroco(out, [0, 0.25, 0], [1, alto, 0.75 + 0.2 * alto], 15, 0.5, r, (p) => p[1] < -0.2);
}

/**
 * O bloco encravado, de pé no mundo, com +Z para fora da parede: um grande, que
 * sobressai, e dois ou três menores que se soltam dele. Meia largura ~1.
 */
function blocoDeTerra(out: MalhaBarranco, r: () => number): void {
  const dentro = (p: V3): boolean => p[2] < -0.45, lado = r() < 0.5 ? -1 : 1;
  caroco(out, [0, 0, 0], [0.85 + 0.15 * r(), 0.55 + 0.12 * r(), 0.62], 20, 0.5, r, dentro);
  caroco(out, [lado * (0.75 + 0.15 * r()), -0.2 - 0.2 * r(), -0.06], [0.45, 0.4, 0.45], 12, 0.5, r, dentro);
  caroco(out, [-lado * (0.55 + 0.3 * r()), 0.32 + 0.12 * r(), -0.16], [0.4, 0.28, 0.42], 11, 0.5, r, dentro);
  if (r() < 0.7) caroco(out, [lado * 0.1, -0.68, 0.02], [0.32, 0.24, 0.34], 10, 0.5, r, dentro);
}

/** O capim da borda: um torrão fino de terra, com as folhas que passam da beira (+Z) e pendem. */
function capimDaBorda(out: MalhaBarranco, r: () => number): void {
  for (let i = 0; i < 15; i++) {
    const x = (i / 14 - 0.5) * 0.95 + 0.06 * (r() - 0.5), sai = 0.22 + 0.22 * r(), cai = 0.25 + 0.5 * r(), largo = 0.035 + 0.02 * r(), torce = 0.3 * (r() - 0.5);
    const eixo = (t: number): V3 => [x + torce * t, 0.04 + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t) - cai * t * t, -0.18 + (sai + 0.18) * Math.min(1, 1.7 * t - 0.72 * t * t)];
    const cor = (t: number): string => misturarHex(COR_CAPIM[0], COR_CAPIM[1], 0.1 + 0.75 * t);
    for (let k = 0; k < 3; k++) {
      const a = k / 3, b = (k + 1) / 3, p = eixo(a), q = eixo(b), wa = largo * (1 - a * a), wb = largo * (1 - b * b), n = unit([0, 0.75, 0.65]);
      const pa: V3 = [p[0] - wa, p[1], p[2]], pb: V3 = [p[0] + wa, p[1], p[2]], qa: V3 = [q[0] - wb, q[1], q[2]], qb: V3 = [q[0] + wb, q[1], q[2]];
      tri(out, [pa, pb, qb], [n, n, n], [cor(a), cor(a), cor(b)], n);
      tri(out, [pa, qb, qa], [n, n, n], [cor(a), cor(b), cor(b)], n);
    }
  }
}

const FAZ: Record<PecaBarranco, (out: MalhaBarranco, r: () => number) => void> = { raiz: raizGrossa, bloco: blocoDeTerra, torrao, capim: capimDaBorda };

export function malhaDoBarranco(peca: PecaBarranco, variante: number): MalhaBarranco {
  const out: MalhaBarranco = { v: [], c: [], n: [], tri: 0 };
  FAZ[peca](out, sorteio(0x7b8b + variante * 7919 + PREFIXO_BARRANCO[peca].length * 131));
  return out;
}

/** As malhas com os nomes do asset (`Torroes_0`..). */
export function malhasDoBarranco(): Record<string, MalhaBarranco> {
  const out: Record<string, MalhaBarranco> = {};
  for (const peca of Object.keys(PREFIXO_BARRANCO) as PecaBarranco[]) for (let i = 0; i < VARIANTES_BARRANCO; i++) out[`${PREFIXO_BARRANCO[peca]}_${i}`] = malhaDoBarranco(peca, i);
  return out;
}
