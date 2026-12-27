import type { ContornosT3, MalhaT3 } from './copa_t3_view';

/*
 * O que se lê de uma malha T3 cartão a cartão: a ordem em que são desenhados e, para a copa da
 * sombra (`copa_sombra_simples`), a célula do atlas, o teste de ramo inteiro e a cópia de um vértice.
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

/** O que a ordem dos cartões precisa: a copa em pé, a da sombra e a deitada (sem pêndulo) têm. */
type MalhaEmCartoes = Omit<MalhaT3, 'tri'>;

/** Os vértices do cartão que começa em `t`: 6 se os dois triângulos têm a diagonal em comum (billboard, painel de cortina), senão 3. */
function verticesDoCartao(v: readonly number[], t: number): 3 | 6 {
  for (let k = 0; k < 3; k++) {
    if (v[(t + 3) * 3 + k] !== v[t * 3 + k] || v[(t + 4) * 3 + k] !== v[(t + 2) * 3 + k]) return 3;
  }
  return 6;
}

/**
 * A mesma copa com os cartões do mais alto para o mais baixo (DS53). A câmera e o sol olham de cima: o
 * cartão que cobre grava a profundidade antes, e a placa que rejeita o pixel escondido não trabalha o de
 * baixo. Vai o cartão inteiro: triângulo por triângulo, os painéis da cortina do salgueiro se separam.
 * Depois de `simplificarCopaDaSombra`, que escolhe os ramos pela ordem do arquivo.
 */
export function doTopoParaABase<M extends MalhaEmCartoes>(m: M): M {
  const nv = m.c.length, inicio: number[] = [], altura: number[] = [];
  for (let t = 0; t < nv; ) {
    const n = verticesDoCartao(m.v, t);
    let y = 0;
    for (let i = t; i < t + n; i++) y += m.v[i * 3 + 1];
    inicio.push(t);
    altura.push(y / n);
    t += n;
  }
  const ordem = inicio.map((_, k) => k).sort((a, b) => altura[b] - altura[a]);
  inicio.push(nv);
  const por = <T>(a: readonly T[], k: number): T[] => {
    const out = new Array<T>(a.length);
    let o = 0;
    for (const c of ordem) for (let i = inicio[c] * k; i < inicio[c + 1] * k; i++) out[o++] = a[i];
    return out;
  };
  return { ...m, v: por(m.v, 3), n: por(m.n, 3), c: por(m.c, 1), uv: por(m.uv, 2), b: por(m.b, 4), ...(m.p ? { p: por(m.p, 3) } : {}) };
}

/** O índice (`null`: `n` vértices na ordem) com os triângulos do último ao primeiro: a copa da base para o topo, para quem a olha de baixo. */
export function doAvesso(indice: Uint16Array | Uint32Array | null, n: number): Uint16Array | Uint32Array {
  const total = indice?.length ?? n, out = n < 65536 ? new Uint16Array(total) : new Uint32Array(total);
  for (let i = 0; i < total; i++) {
    const de = total - 3 - i + 2 * (i % 3);
    out[i] = indice ? indice[de] : de;
  }
  return out;
}
