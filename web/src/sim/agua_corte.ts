/**
 * O OBJETO CORTADO PELA ÁGUA — lógica pura: onde a superfície de agora corta a
 * pedra e o tronco caído. A espuma, o contorno, o V e a ondulação nascem só
 * desse corte (`sim/agua_fluidez.obstaculosNoCorte`).
 *
 * As medidas são as das malhas (`tests/b92_tronco_submerso` as confere): a
 * altura e a pegada de cada pedra, e o eixo e o raio do tronco ao longo dele.
 * O tronco afina, entorta e se inclina, e o rio desce: o corte é ponto a ponto.
 */
import type { V3 } from './v3';
import { ANTIGAS, fusteDaAntiga } from './arvore_antiga';
import { formaDaCaida, troncoDaCaida, vetorNoMundo } from './arvore_deitada';
import { fervuraSubmersa, secaoPedra, type Capsula, type SecaoNaAgua } from './agua_esteira';
import { clamp01 } from './rng';

/** Uma forma de pedra na escala 1: meio comprimento e raio da pegada, altura do topo, `quina` (2 = elipsoide; mais = topo chato) e quanto a malha desce abaixo da base. */
export interface FormaDaPedra { meia: number; r: number; alto: number; quina: number; fundo: number }
export const FORMA_PEDRA: Readonly<Record<string, FormaDaPedra>> = {
  Rochas: { meia: 0.25, r: 0.6, alto: 0.78, quina: 2, fundo: 0.07 },
  Matacoes: { meia: 0.02, r: 0.78, alto: 1.15, quina: 2.4, fundo: 0.36 },
  Blocos: { meia: 0.08, r: 0.82, alto: 1.29, quina: 3, fundo: 0.42 },
  Passos: { meia: 0, r: 0.76, alto: 0.79, quina: 8, fundo: 0.34 },
  Rochedos: { meia: 0.05, r: 0.8, alto: 1.07, quina: 2.2, fundo: 0.6 },
  Ombros: { meia: 0.05, r: 0.88, alto: 1.4, quina: 2.4, fundo: 0.57 },
};
export const formaDaPedra = (malha: string | undefined): FormaDaPedra =>
  FORMA_PEDRA[(malha ?? '').replace(/_\d+$/, '')] ?? FORMA_PEDRA.Rochas;

/** Um ponto do eixo do fuste: `[x, y, z, raio]`. */
type PontoDoFuste = readonly [number, number, number, number];
/** O fuste de cada tronco caído de desenho próprio na escala 1, sem os galhos: um pedaço, ou os dois do tronco partido. */
export const PERFIL_TRONCO: Readonly<Record<string, readonly (readonly PontoDoFuste[])[]>> = {
  Troncos_caidos: [[[0, 0.25, 0, 0.26], [1.4, 0.25, 0.05, 0.25], [3.7, 0.27, 0.13, 0.22]]],
  Troncos_caidos_1: [[[0, 0.15, 0, 0.15], [2.6, 0.13, 0.02, 0.11], [5.2, 0.08, 0.01, 0.07]]],
  Troncos_caidos_2: [[[0, 0.17, 0, 0.18], [2.15, 0.16, 0.03, 0.14], [4.3, 0.1, 0.01, 0.1]]],
  Troncos_caidos_3: [[[0, 0.17, 0, 0.17], [2.1, 0.16, 0.01, 0.16]], [[2.3, 0.14, 0.2, 0.14], [3, 0.14, 0.36, 0.12], [4, 0.1, 0.52, 0.1]]],
  Troncos_caidos_recente_0: [[[0, 0.57, 0.01, 0.19], [2.7, 0.42, 0.08, 0.13], [5.4, 0.17, 0.08, 0.04]]],
};
/** O fuste das caídas feitas da árvore da espécie: cada uma entorta para um lado, e o eixo vai reto pelo meio. */
const FUSTE_DA_ESPECIE: Readonly<Record<string, readonly (readonly PontoDoFuste[])[]>> = {
  ...Object.fromEntries(Object.keys(ANTIGAS).map((f) => [f, fusteDaAntiga(f)])),
  Troncos_caidos_recente_0: PERFIL_TRONCO.Troncos_caidos_recente_0.map((p) => p.map(([x, y, , r]) => [x, y, 0, r] as const)),
};
/** Os pedaços do fuste da malha. */
export function pedacosDoTronco(malha = ''): readonly (readonly PontoDoFuste[])[] {
  const forma = formaDaCaida(malha);
  return (troncoDaCaida(malha) && FUSTE_DA_ESPECIE[forma]) || PERFIL_TRONCO[forma] || PERFIL_TRONCO.Troncos_caidos;
}

/** Um ponto do eixo do tronco no mundo e o nível da água ali. */
export interface EstacaoTronco { x: number; y: number; z: number; r: number; nivel: number }

/** Quanto a água desenhada no ponto está acima do nível de sempre (a cheia, a casca de lama). */
export type SubidaDaAgua = (x: number, z: number) => number;

/** O que basta para cortar o objeto de novo quando o nível muda. */
export type CorteNaAgua =
  | { pe: Capsula; y: number; alto: number; quina: number; nivel: number; fundo: number }
  | { tronco: EstacaoTronco[] };

/**
 * A parte de fora da pedra ou do tronco (a `forca` da seção, √ da fração da
 * altura fora d'água) abaixo da qual ele não marca a água, e a que marca por
 * inteiro: até ~12 % de fora, nada; de ~36 % em diante, tudo.
 */
export const LIMIAR_AFUNDADO: readonly [number, number] = [0.35, 0.6];

/** Pontos do eixo do tronco em que o corte é conferido. */
const ESTACOES = 25;

/** O eixo do pedaço `p` do tronco no mundo, em `ESTACOES` pontos; `inclina` é a do desenho (`ItemFlora.inclina` ou `assenta`). */
export function eixoDoTronco(
  p: readonly PontoDoFuste[],
  it: { giro?: number; x: number; y: number; z: number; escala: readonly number[] },
  inclina: readonly number[] | null | undefined,
): Omit<EstacaoTronco, 'nivel'>[] {
  const s = Math.abs(it.escala[0] ?? 1), x0 = p[0][0], x1 = p[p.length - 1][0];
  return Array.from({ length: ESTACOES }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / (ESTACOES - 1);
    const k = p.length > 2 && x > p[1][0] ? 1 : 0, f = (x - p[k][0]) / (p[k + 1][0] - p[k][0]);
    const em = (c: number): number => p[k][c] + (p[k + 1][c] - p[k][c]) * f;
    const m = vetorNoMundo([x, em(1), em(2)] as V3, it.giro ?? 0, s, inclina);
    return { x: it.x + m[0], y: it.y + m[1], z: it.z + m[2], r: em(3) * s };
  });
}

/**
 * O tronco cortado pela água: o trecho mais longo em que a superfície passa
 * entre o fundo e o topo dele. A cápsula afina com o corte (`rb`) e a marca de
 * cada ponta (`ma`, `mb`) cai com o que sobra de fora ali: onde o tronco
 * afunda, a espuma se fecha e some. Todo acima da água (ponte): `null`. Todo
 * abaixo: só a fervura.
 */
export function secaoTronco(eixo: readonly EstacaoTronco[], sobe?: SubidaDaAgua): SecaoNaAgua | null {
  const alto = eixo.map((e) => e.y - e.nivel - (sobe ? sobe(e.x, e.z) : 0));
  let de = -1, ate = -1;
  for (let i = 0; i < eixo.length; i++) {
    if (Math.abs(alto[i]) >= eixo[i].r) continue;
    const i0 = i;
    while (i + 1 < eixo.length && Math.abs(alto[i + 1]) < eixo[i + 1].r) i++;
    if (de < 0 || i - i0 > ate - de) { de = i0; ate = i; }
  }
  if (de < 0) {
    const topo = Math.max(...eixo.map((e, i) => alto[i] + e.r));
    if (topo > 0) return null;
    const r = eixo[0].r, a = eixo[0], b = eixo[eixo.length - 1];
    const fervura = fervuraSubmersa(-topo, 2 * r);
    return fervura > 0.01 ? { cap: { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: r * 0.8 }, forca: 0, fervura } : null;
  }
  /** Quanto do passo entre a última estação cortada `i` e a de fora `j` ainda é corte. */
  const sobra = (i: number, j: number): number => {
    if (j < 0 || j >= eixo.length) return 0;
    const lado = alto[j] > 0 ? 1 : -1;
    const a = eixo[i].r - lado * alto[i], b = eixo[j].r - lado * alto[j];
    return a / (a - b);
  };
  const s0 = de - sobra(de, de - 1), s1 = ate + sobra(ate, ate + 1);
  const em = (s: number): { x: number; z: number; w: number; fora: number } => {
    const i = Math.min(eixo.length - 2, Math.max(0, Math.floor(s))), f = s - i, a = eixo[i], b = eixo[i + 1];
    const r = a.r + (b.r - a.r) * f, h = alto[i] + (alto[i + 1] - alto[i]) * f;
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, w: Math.sqrt(Math.max(0, r * r - h * h)), fora: Math.sqrt(clamp01((h + r) / r)) };
  };
  /** A média do terço de cada ponta: a cápsula reta que melhor segue o corte. */
  const terco = (a: number, b: number): { w: number; fora: number } => {
    let w = 0, fora = 0;
    for (let k = 0; k < 5; k++) { const p = em(a + ((b - a) * (k + 0.5)) / 15); w += p.w / 5; fora += p.fora / 5; }
    return { w: Math.max(0.03, w), fora };
  };
  const A = terco(s0, s1), B = terco(s1, s0), a = em(s0), b = em(s1);
  const forca = Math.max(A.fora, B.fora, em((s0 + s1) / 2).fora, 0.02);
  // As pontas recuam um raio: a tampa da cápsula fecha nelas.
  const L = Math.hypot(b.x - a.x, b.z - a.z), ka = L > 0 ? Math.min(0.5, A.w / L) : 0, kb = L > 0 ? Math.min(0.5, B.w / L) : 0;
  return {
    cap: {
      ax: a.x + (b.x - a.x) * ka, az: a.z + (b.z - a.z) * ka, bx: b.x + (a.x - b.x) * kb, bz: b.z + (a.z - b.z) * kb,
      r: A.w, rb: B.w, ma: A.fora / forca, mb: B.fora / forca,
    },
    forca, fervura: 0,
  };
}

/** O corte no nível de sempre, ou no da água desenhada (`sobe`). */
export function cortar(c: CorteNaAgua, sobe?: SubidaDaAgua): SecaoNaAgua | null {
  if ('tronco' in c) return secaoTronco(c.tronco, sobe);
  const { pe } = c, nivel = c.nivel + (sobe ? sobe((pe.ax + pe.bx) / 2, (pe.az + pe.bz) / 2) : 0);
  // A pedra do barranco, com o fundo acima da água, não a toca.
  return nivel < c.y - c.fundo ? null : secaoPedra(pe, c.y, c.alto, nivel, c.quina);
}
