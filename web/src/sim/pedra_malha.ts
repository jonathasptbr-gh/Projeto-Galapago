/**
 * PEDRAS DA MONTANHA (MA1) — malhas geradas em código, puras e determinísticas
 * (sem `three`, sem `Math.random`), somadas ao asset da flora só com a MONTANHA
 * ligada (`flora_detalhada.comRaizes`).
 *
 * Cada pedra é um poliedro convexo: a interseção de semiespaços sorteados. As
 * faces são planas e as quinas, vivas: é o que dá luz e sombra na câmera de
 * cima. Mesmo formato do asset (`v` em trios, `c` uma cor por vértice, frente
 * horária vista de fora, a convenção que `makeGeometry` inverte).
 */
import { misturarHex } from './cor';
import { smoothstep, sorteio } from './rng';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

export interface MalhaPedra { v: number[]; c: string[]; tri: number }

/** Matacão: arredondado, muitas faces. Bloco: caixa quebrada, quinas vivas. Cascalho: punhado de pedras miúdas numa malha só. Passo: o matacão de topo chato, da travessia. */
export const PREFIXO_PEDRA = { matacao: 'Matacoes', bloco: 'Blocos', cascalho: 'Cascalhos', passo: 'Passos' } as const;
export type FormaPedra = keyof typeof PREFIXO_PEDRA;
/** Versões de cada forma. */
export const VARIANTES_PEDRA = 3;

const COR_TOPO = '#b9b5aa';
const COR_LADO = '#8f8b84';
const COR_BASE = '#5f5c5a';
/** O pé da pedra puxa para a terra em volta, do chão até esta altura (em meias larguras): sem isso ela parece pousada. */
const COR_PE = '#5a4a37';
const ALTO_PE = 1.1;

/** O passo: a altura do corte do topo acima do centro (em raios) e a do topo na malha (u, na escala 1). */
const CORTE_PASSO = 0.5;
export const TOPO_PASSO = 0.42 + CORTE_PASSO * 0.88 * 0.85;

/** Um semiespaço: `n · p ≤ d`. */
export interface Plano { n: V3; d: number }

/** O poliedro da interseção dos planos, em triângulos: cada face é um leque. */
export function poliedro(planos: readonly Plano[], tri: (a: V3, b: V3, c: V3, n: V3) => void): void {
  for (let i = 0; i < planos.length; i++) {
    const { n, d } = planos[i];
    // Um quadrado grande no plano da face, cortado por todos os outros.
    const u = unit(cruz(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cruz(n, u);
    const o = mul(n, d);
    let face: V3[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => soma(o, soma(mul(u, a * 9), mul(w, b * 9))));
    for (let k = 0; k < planos.length && face.length; k++) {
      if (k === i) continue;
      const q = planos[k], fora = face.map((p) => ponto(q.n, p) - q.d);
      const nova: V3[] = [];
      for (let j = 0; j < face.length; j++) {
        const l = (j + 1) % face.length;
        if (fora[j] <= 0) nova.push(face[j]);
        if (fora[j] > 0 !== fora[l] > 0) nova.push(soma(face[j], mul(sub(face[l], face[j]), fora[j] / (fora[j] - fora[l]))));
      }
      face = nova;
    }
    for (let j = 1; j + 1 < face.length; j++) tri(face[0], face[j], face[j + 1], n);
  }
}

/** Direções espalhadas por igual na esfera (espiral áurea), com um tremor. */
export function direcoes(n: number, treme: number, r: () => number): V3[] {
  return Array.from({ length: n }, (_, i): V3 => {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.399963, l = Math.sqrt(1 - y * y);
    return unit([Math.cos(a) * l + (r() - 0.5) * treme, y + (r() - 0.5) * treme, Math.sin(a) * l + (r() - 0.5) * treme]);
  });
}

function planosDe(forma: FormaPedra, r: () => number, faces: number): Plano[] {
  if (forma !== 'bloco') {
    const redonda: Plano[] = direcoes(faces, 0.5, r).map((n) => ({ n, d: 0.76 + 0.24 * r() }));
    return forma === 'passo' ? [...redonda, { n: [0, 1, 0], d: CORTE_PASSO }] : redonda;
  }
  // A caixa torta e quatro ou cinco quinas partidas.
  const eixos: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const out: Plano[] = eixos.map((n) => ({
    n: unit([n[0] + (r() - 0.5) * 0.36, n[1] + (r() - 0.5) * 0.36, n[2] + (r() - 0.5) * 0.36]), d: 0.62 + 0.2 * r(),
  }));
  for (let i = 0; i < 5; i++) {
    const s = (): number => (r() < 0.5 ? -1 : 1) * (0.35 + 0.65 * r());
    out.push({ n: unit([s(), i < 3 ? Math.abs(s()) : s(), s()]), d: 0.72 + 0.18 * r() });
  }
  return out;
}

/** Põe na malha uma pedra em `centro`, com meia largura `raio` e altura `alto` × ela. */
function porPedra(out: MalhaPedra, forma: FormaPedra, faces: number, centro: V3, raio: number, alto: number, r: () => number): void {
  const giro = r() * Math.PI * 2, c = Math.cos(giro) * raio, s = Math.sin(giro) * raio, fino = 0.75 + 0.25 * r();
  const leva = (p: V3): V3 => [centro[0] + p[0] * c - p[2] * fino * s, centro[1] + p[1] * raio * alto, centro[2] + p[0] * s + p[2] * fino * c];
  poliedro(planosDe(forma, r, faces), (a, b, d, n) => {
    const [pa, pb, pd] = [leva(a), leva(b), leva(d)];
    // Cada face com o seu tom: o topo claro, o lado médio, embaixo escuro.
    const cor = misturarHex(n[1] > 0 ? misturarHex(COR_LADO, COR_TOPO, n[1]) : misturarHex(COR_LADO, COR_BASE, -n[1]), '#7d756a', 0.35 * Math.abs((n[0] * 7.3 + n[2] * 3.1) % 1));
    const fora = sub(mul(soma(soma(pa, pb), pd), 1 / 3), centro);
    out.v.push(...(ponto(cruz(sub(pb, pa), sub(pd, pa)), fora) > 0 ? [...pa, ...pd, ...pb] : [...pa, ...pb, ...pd]));
    const t = out.v.length - 9;
    for (let i = 0; i < 3; i++) out.c.push(misturarHex(COR_PE, cor, 0.25 + 0.75 * smoothstep(0, ALTO_PE, out.v[t + i * 3 + 1] / raio)));
    out.tri++;
  });
}

export function malhaPedra(forma: FormaPedra, variante: number): MalhaPedra {
  const r = sorteio(0x9e11 + variante * 7919 + forma.length * 104729);
  const out: MalhaPedra = { v: [], c: [], tri: 0 };
  // A meia largura é a das `Rochas_*` (0,85 u na escala 1): o corpo que ela barra é o mesmo.
  if (forma === 'matacao' || forma === 'passo') porPedra(out, forma, 20, [0, 0.42, 0], 0.88, 0.85, r);
  else if (forma === 'bloco') porPedra(out, forma, 0, [0, 0.42, 0], 1.02, 0.95, r);
  else {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r(), d = i ? 0.25 + 0.6 * r() : 0.05, raio = 0.09 + 0.16 * r() ** 2;
      porPedra(out, forma, 8, [Math.cos(a) * d, raio * 0.3, Math.sin(a) * d], raio, 0.8, r);
    }
  }
  return out;
}

/** As malhas com os nomes do asset (`Matacoes_0`..). */
export function malhasDePedra(): Record<string, MalhaPedra> {
  const out: Record<string, MalhaPedra> = {};
  for (const forma of Object.keys(PREFIXO_PEDRA) as FormaPedra[]) {
    for (let i = 0; i < VARIANTES_PEDRA; i++) out[`${PREFIXO_PEDRA[forma]}_${i}`] = malhaPedra(forma, i);
  }
  return out;
}
