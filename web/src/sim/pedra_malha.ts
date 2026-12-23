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

/** Matacão: arredondado, muitas faces. Bloco: caixa quebrada, quinas vivas. Cascalho: punhado de pedras miúdas numa malha só. Passo: o matacão de topo chato, da travessia. MA4: a laje rente ao chão e as formações: o pináculo, o arco e a saliência da parede. MA4b: a soleira de onde a cachoeira cai e o ombro que a emoldura. */
export const PREFIXO_PEDRA = { matacao: 'Matacoes', bloco: 'Blocos', cascalho: 'Cascalhos', passo: 'Passos', laje: 'Lajes', saliencia: 'Saliencias', pinaculo: 'Pinaculos', arco: 'Arcos', soleira: 'Soleiras', ombro: 'Ombros' } as const;
export type FormaPedra = keyof typeof PREFIXO_PEDRA;
/** Versões de cada forma; das da MA4 há uma por rocha: 0, granito; 1, em camadas. */
export const VARIANTES_PEDRA = 3;
export const POR_ROCHA: ReadonlySet<FormaPedra> = new Set<FormaPedra>(['laje', 'saliencia', 'pinaculo', 'arco', 'soleira', 'ombro']);
/** Altura (u) do pináculo na escala 1. */
export const TOPO_PINACULO = 5;
/** O arco na escala 1: a distância (u) do centro a cada pé, o raio do pé e a altura do meio da curva. */
export const ARCO = { pe: 2.3, raio: 1.05, alto: 4.1 } as const;
/** A saliência na escala 1: meia largura, quanto sai da parede e quanto entra nela, e a grossura (u). */
export const SALIENCIA = { largo: 2.5, sai: 1.9, entra: 1.6, grosso: 1.25 } as const;
/** A laje na escala 1: meia largura e o quanto o topo passa do chão (u). */
export const LAJE = { largo: 0.85, topo: 0.07 } as const;
/** MA4b. A soleira da cachoeira na escala 1: meia largura (u); o topo dela é y 0, e +Z é rio abaixo. */
export const SOLEIRA = { largo: 0.85 } as const;
/** Altura (u) do topo na escala 1: do matacão e do ombro da cachoeira. */
export const TOPO_MATACAO = 1.08;
export const TOPO_OMBRO = 1.5;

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
interface Plano { n: V3; d: number }

/** O poliedro da interseção dos planos, em triângulos: cada face é um leque. */
function poliedro(planos: readonly Plano[], tri: (a: V3, b: V3, c: V3, n: V3) => void): void {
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
function direcoes(n: number, treme: number, r: () => number): V3[] {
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

/** As cores das duas rochas: a de cima e a do lado do granito, e as camadas da outra. */
const GRANITO = ['#c6beb4', '#978f88'] as const;
const CAMADAS = ['#a3937d', '#84786a', '#b5a78f', '#948470'] as const;

/** Uma peça convexa de formação: `planos` no espaço dela, levados por `leva`; `cor` é a do lado, e o topo clareia. */
function porPeca(out: MalhaPedra, planos: readonly Plano[], leva: (p: V3) => V3, cor: string): void {
  const meio = leva([0, 0, 0]);
  poliedro(planos, (a, b, d) => {
    const [pa, pb, pd] = [leva(a), leva(b), leva(d)], n = cruz(sub(pb, pa), sub(pd, pa)), l = Math.hypot(...n);
    if (l < 1e-6) return;
    const fora = ponto(n, sub(mul(soma(soma(pa, pb), pd), 1 / 3), meio)) > 0, y = ((fora ? 1 : -1) * n[1]) / l;
    out.v.push(...(fora ? [...pa, ...pd, ...pb] : [...pa, ...pb, ...pd]));
    const face = misturarHex(y > 0 ? misturarHex(cor, GRANITO[0], 0.75 * y) : misturarHex(cor, COR_BASE, -0.7 * y), '#7d756a', 0.3 * Math.abs(((n[0] / l) * 7.3 + (n[2] / l) * 3.1) % 1));
    for (let i = 0; i < 3; i++) out.c.push(face);
    out.tri++;
  });
}

/** Os planos de um pilar de `lados` faces, de `y` −1 a 1 e raio ~1, que afina para cima; `topo` faces quebram a ponta. */
function pilar(lados: number, afina: number, topo: number, r: () => number): Plano[] {
  const out: Plano[] = [{ n: [0, -1, 0], d: 1 }, { n: unit([(r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3]), d: 0.95 }];
  for (let i = 0; i < lados; i++) {
    const a = ((i + 0.6 * (r() - 0.5)) / lados) * Math.PI * 2;
    out.push({ n: unit([Math.cos(a), afina * (0.7 + 0.6 * r()), Math.sin(a)]), d: 0.8 + 0.2 * r() });
  }
  for (let i = 0; i < topo; i++) {
    const a = ((i + r()) / topo) * Math.PI * 2;
    out.push({ n: unit([Math.cos(a), 0.7 + 0.5 * r(), Math.sin(a)]), d: 0.85 + 0.15 * r() });
  }
  return out;
}

/** MA4: as formações. `camadas`: de rocha em camadas (placas empilhadas); se não, de granito (peças inteiras e arredondadas). */
function formacao(out: MalhaPedra, forma: FormaPedra, camadas: boolean, r: () => number): void {
  const peca = (planos: readonly Plano[], c: V3, e: V3, giro: number, cor: string): void => {
    const co = Math.cos(giro), s = Math.sin(giro);
    porPeca(out, planos, (p) => [c[0] + p[0] * e[0] * co - p[2] * e[2] * s, c[1] + p[1] * e[1], c[2] + p[0] * e[0] * s + p[2] * e[2] * co], cor);
  };
  const placa = (c: V3, e: V3, giro: number, k: number): void => peca(pilar(7, 0.12 * (r() - 0.5), 0, r), c, e, giro, CAMADAS[k % CAMADAS.length]);
  if (forma === 'laje') {
    for (let i = 0; i < (camadas ? 2 : 1); i++) {
      const l = LAJE.largo * (1 - 0.3 * i);
      peca(pilar(camadas ? 6 : 8, 0.25, 0, r), [i * 0.2, LAJE.topo - 0.16 + 0.05 * i, i * 0.15], [l, 0.17, l * (0.65 + 0.3 * r())], r() * 3, camadas ? CAMADAS[2 * i] : GRANITO[1]);
    }
  } else if (forma === 'pinaculo') {
    if (camadas) {
      // Placas empilhadas, cada uma um pouco fora da outra; a do topo é larga: o chapéu.
      let y = -0.2;
      for (let i = 0; i < 6; i++) {
        const t = i / 5, alto = (TOPO_PINACULO + 0.2) / 6, l = i === 5 ? 0.5 : 0.85 - 0.5 * t + 0.1 * r();
        placa([(r() - 0.5) * 0.25 * t, y + alto / 2, (r() - 0.5) * 0.25 * t], [l, alto * 0.54, l * (0.8 + 0.2 * r())], r() * 3, i);
        y += alto;
      }
    } else {
      // Um dedo alto e dois menores encostados.
      for (const [q, alto, l] of [[0, TOPO_PINACULO, 0.62], [0.42, 0.62 * TOPO_PINACULO, 0.42], [-0.4, 0.38 * TOPO_PINACULO, 0.45]] as const) {
        peca(pilar(8, 0.1, 4, r), [q, alto / 2 - 0.1, q * 0.6 * (r() - 0.2)], [l, alto / 2 / 0.95, l], r() * 3, GRANITO[1]);
      }
    }
  } else if (forma === 'soleira') {
    // Placas em degrau: cada uma mais baixa sai mais, rio abaixo. A quina da frente é quebrada e o topo, molhado, é escuro.
    const n = camadas ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const alto = 1.1 / n, fim = 0.1 + (0.5 * i) / n + 0.3 * r(), tras = -0.85 + 0.12 * i;
      const planos: Plano[] = [{ n: [0, 1, 0], d: 1 }, { n: [0, -1, 0], d: 1 }, { n: unit([1, 0, 0.3 * (r() - 0.5)]), d: 0.95 }, { n: unit([-1, 0, 0.3 * (r() - 0.5)]), d: 0.95 },
        { n: [0, 0, -1], d: 1 }, { n: unit([0.7 * (r() - 0.5), 0.15, 1]), d: 0.95 }, { n: unit([0.9, 0.1, 0.7 + 0.5 * r()]), d: 0.98 }, { n: unit([-0.9, 0.1, 0.7 + 0.5 * r()]), d: 0.98 }];
      peca(planos, [0.18 * (r() - 0.5), -alto * (i + 0.5), (fim + tras) / 2], [SOLEIRA.largo * (0.92 + 0.12 * r()), alto * 0.56, (fim - tras) / 2], 0.16 * (r() - 0.5),
        misturarHex(camadas ? CAMADAS[(i + 1) % 4] : GRANITO[1], COR_BASE, 0.4));
    }
  } else if (forma === 'ombro') {
    // Um contraforte em degraus: o corpo alto atrás e a rocha que desce, rio abaixo.
    if (camadas) {
      // Três colunas de bancos deitados, quebradas em caixa e de altura desigual: um pedaço de penhasco, não uma pilha.
      for (const [x, z, bancos, l] of [[-0.42, -0.34, [0.75, 0.5, 0.45], 0.62], [0.42, -0.12, [0.95, 0.45], 0.55], [-0.08, 0.5, [0.6, 0.4], 0.6]] as const) {
        let y = -0.4;
        for (let i = 0; i < bancos.length; i++) {
          const j = (q: number): number => q * (r() - 0.5), e = l * (1 - 0.1 * i) * (0.92 + 0.16 * r());
          const planos: Plano[] = [{ n: unit([j(0.16), 1, j(0.16)]), d: 0.95 }, { n: [0, -1, 0], d: 1 }, { n: unit([1, 0.06, j(0.5)]), d: 0.95 }, { n: unit([-1, 0.06, j(0.5)]), d: 0.95 },
            { n: unit([j(0.5), 0.06, 1]), d: 0.95 }, { n: unit([j(0.5), 0.06, -1]), d: 0.95 }, { n: unit([1, 0.2, 0.7 + j(0.6)]), d: 1.05 }, { n: unit([-1, 0.2, 0.8 + j(0.6)]), d: 1.1 }];
          peca(planos, [x + j(0.2), y + bancos[i] / 2, z + j(0.2)], [e, bancos[i] * 0.53, e * (0.85 + 0.25 * r())], j(0.5), CAMADAS[(i + bancos.length) % 4]);
          y += bancos[i];
        }
      }
    } else {
      for (const [x, z, alto, l] of [[-0.12, -0.3, 1.5, 0.66], [0.4, 0.1, 1.05, 0.52], [-0.3, 0.45, 0.62, 0.55]] as const) {
        peca(pilar(7, 0.22, 4, r), [x, (alto - 0.4) / 2, z], [l, (alto + 0.4) / 2, l * (0.85 + 0.2 * r())], r() * 3, GRANITO[1]);
      }
    }
  } else if (forma === 'arco') {
    const { pe, raio, alto } = ARCO;
    if (camadas) {
      for (const e of [1, -1]) for (let i = 0; i < 4; i++) placa([e * (pe - 0.12 * i), -0.5 + 1.05 * i, 0.1 * (r() - 0.5)], [raio * (1 - 0.06 * i), 0.58, raio * (0.9 - 0.05 * i)], r() * 3, i);
      placa([0, alto - 0.55, 0], [pe + 1.05, 0.5, 0.95], 0.03, 2);
      placa([0.5, alto + 0.2, 0], [pe * 0.75, 0.42, 0.75], -0.06, 1);
    } else {
      for (let i = 0; i <= 8; i++) {
        const t = (i / 8) * Math.PI, l = raio * (1 - 0.32 * Math.sin(t));
        const p: V3 = [pe * Math.cos(t), -0.3 + alto * Math.sin(t) ** 0.8, 0.12 * (r() - 0.5)];
        peca(direcoes(13, 0.4, r).map((n) => ({ n, d: 0.85 + 0.15 * r() })), p, [l * 1.08, l * 1.12, l * 0.95], r() * 3, GRANITO[1]);
      }
    }
  } else {
    // A saliência: +Z sai da parede. Três ou quatro blocos lado a lado, de grossura e comprimento desiguais, mais finos na ponta.
    const { largo, sai, entra, grosso } = SALIENCIA, n = camadas ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, meio = 1 - Math.abs(2 * t - 1), fim = sai * (0.55 + 0.45 * meio) * (0.85 + 0.15 * r()), l = (largo / n) * 1.25;
      const c: V3 = [(2 * t - 1) * largo, 0.12 * (r() - 0.5), (fim - entra) / 2], e: V3 = [l, (grosso / 2) * (0.75 + 0.35 * meio), (fim + entra) / 2];
      const planos: Plano[] = [{ n: [1, 0, 0], d: 0.92 }, { n: [-1, 0, 0], d: 0.92 }, { n: unit([0, 1, 0.12]), d: 0.9 }, { n: unit([0, -1, 0.55]), d: 0.8 }, { n: [0, 0, -1], d: 1 },
        { n: unit([0.5 * (r() - 0.5), 0.1, 1]), d: 0.92 }, { n: unit([0.8, 0.2, 1]), d: 1.02 }, { n: unit([-0.8, 0.2, 1]), d: 1.02 }];
      if (camadas) {
        peca(planos, [c[0], c[1] + e[1] * 0.5, c[2]], [e[0], e[1] * 0.5, e[2]], 0.05 * (r() - 0.5), CAMADAS[i % 4]);
        peca(planos, [c[0], c[1] - e[1] * 0.45, c[2] - 0.25], [e[0], e[1] * 0.5, e[2] * 0.85], 0.05 * (r() - 0.5), CAMADAS[(i + 1) % 4]);
      } else peca(planos, c, e, 0.12 * (r() - 0.5), GRANITO[1]);
    }
  }
}

export function malhaPedra(forma: FormaPedra, variante: number): MalhaPedra {
  const r = sorteio(0x9e11 + variante * 7919 + forma.length * 104729);
  const out: MalhaPedra = { v: [], c: [], tri: 0 };
  // A meia largura é a das `Rochas_*` (0,85 u na escala 1): o corpo que ela barra é o mesmo.
  if (forma === 'matacao' || forma === 'passo') porPedra(out, forma, 20, [0, 0.42, 0], 0.88, 0.85, r);
  else if (forma === 'bloco') porPedra(out, forma, 0, [0, 0.42, 0], 1.02, 0.95, r);
  else if (POR_ROCHA.has(forma)) formacao(out, forma, variante === 1, r);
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
    for (let i = 0; i < (POR_ROCHA.has(forma) ? 2 : VARIANTES_PEDRA); i++) out[`${PREFIXO_PEDRA[forma]}_${i}`] = malhaPedra(forma, i);
  }
  return out;
}
