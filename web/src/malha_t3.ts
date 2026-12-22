import type { ContornosT3, MalhaT3 } from './copa_t3_view';

/*
 * O que a copa da tela (`copa_t3_view.ajustarCartoesT3`) e a da sombra
 * (`copa_sombra_simples`) leem de uma malha T3: a célula do atlas de cada
 * cartão, o teste de ramo inteiro e a cópia de um vértice.
 */

/** A grade do atlas (o que importa dos contornos para achar a célula de um uv). */
export type GradeT3 = Pick<ContornosT3, 'colunas' | 'linhas' | 'recuo'>;

/** A célula do atlas pelo uv médio dos `n` vértices a partir de `t`, e o ponto (x, y) de cada um nela. */
export function naCelula(m: MalhaT3, t: number, n: number, g: GradeT3): { cel: number; cx: number; cy: number; pts: number[][] } {
  const escala = 1 - 2 * g.recuo;
  let su = 0;
  let sv = 0;
  for (let i = t; i < t + n; i++) { su += m.uv[i * 2]; sv += m.uv[i * 2 + 1]; }
  const cx = Math.floor((su / n) * g.colunas);
  const cy = Math.floor((sv / n) * g.linhas);
  const pts: number[][] = [];
  for (let i = t; i < t + n; i++) {
    pts.push([(m.uv[i * 2] * g.colunas - cx - g.recuo) / escala, (m.uv[i * 2 + 1] * g.linhas - cy - g.recuo) / escala]);
  }
  return { cel: cy * g.colunas + cx, cx, cy, pts };
}

/** Os cantos do cartão inteiro na célula do ramo: a base (0, 1)–(1, 1) e o ápice (0,5, 0). */
const CANTOS_RAMO = [[0, 1], [1, 1], [0.5, 0]];

/**
 * O canto exato de cada vértice de um triângulo (pontos na célula) que é um
 * cartão de ramo inteiro; `null` se não é. O uv do asset tem 3 casas (~0,008
 * da célula): cada ponto vai ao canto a menos de 0,02.
 */
export function cantosDoRamo(pts: readonly number[][]): number[][] | null {
  const exato = pts.map((q) => CANTOS_RAMO.find(([x, y]) => Math.abs(q[0] - x) < 0.02 && Math.abs(q[1] - y) < 0.02));
  return exato.every((q) => q !== undefined) && new Set(exato).size === 3 ? exato : null;
}

/** Põe em `out` o vértice `i` de `m` (com o pêndulo em `pOut`), na posição dele ou na dada. */
export function copiarVertice(
  out: MalhaT3, pOut: number[], m: MalhaT3, i: number,
  x = m.v[i * 3], y = m.v[i * 3 + 1], z = m.v[i * 3 + 2],
): void {
  out.v.push(x, y, z);
  out.n.push(m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]);
  out.c.push(m.c[i]);
  out.uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
  out.b.push(m.b[i * 4], m.b[i * 4 + 1], m.b[i * 4 + 2], m.b[i * 4 + 3]);
  if (m.p) pOut.push(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]);
}
