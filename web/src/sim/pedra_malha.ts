/**
 * PEDRAS DA MONTANHA (MA1) — malhas geradas em código, puras e determinísticas
 * (sem `three`, sem `Math.random`), somadas ao asset da flora
 * (`flora_detalhada.comRaizes`).
 *
 * A pedra pequena é um poliedro convexo: a interseção de semiespaços
 * sorteados, de faces planas e quinas vivas. A grande é feita de várias peças
 * de aresta gasta (`rocha_gasta`), com degraus e fendas entre elas, e a cor
 * dela é só um tom: a rocha em si é a do paredão (`rocha_montanha_view`).
 * Mesmo formato do asset (`v` em trios, `c` uma cor por vértice, frente
 * horária vista de fora, a convenção que `makeGeometry` inverte).
 */
import { misturarHex } from './cor';
import { clamp01, smoothstep, sorteio } from './rng';
import { chanfrar, facesDoPoliedro, normalGasta, type Plano } from './rocha_gasta';
import { PAREDOES_NOVOS } from './mapa/relevo_opcao';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

export interface MalhaPedra { v: number[]; c: string[]; tri: number; n?: number[] }

/** Matacão: arredondado, muitas faces. Bloco: caixa quebrada, quinas vivas. Cascalho: punhado de pedras miúdas numa malha só. Passo: o matacão de topo chato, da travessia. MA4: a laje rente ao chão e as formações: o pináculo, o arco e a saliência da parede. MA4c: a rocha grande: o rochedo (bloco exposto, com apoio) e o afloramento (a própria parede que sobressai, quase todo enterrado). MA4b: a soleira de onde a cachoeira cai e o ombro que a emoldura. LC2: o lombo, a camada de rocha que aflora no chão da serra, e a torre, a pilha de lajes gastas do castelo de pedra. */
export const PREFIXO_PEDRA = { matacao: 'Matacoes', bloco: 'Blocos', cascalho: 'Cascalhos', passo: 'Passos', quebrada: 'Quebradas', lavada: 'Lavadas', calhau: 'Calhaus', laje: 'Lajes', saliencia: 'Saliencias', pinaculo: 'Pinaculos', arco: 'Arcos', rochedo: 'Rochedos', afloramento: 'Afloramentos', soleira: 'Soleiras', ombro: 'Ombros', lombo: 'Lombos', torre: 'Torres' } as const;
export type FormaPedra = keyof typeof PREFIXO_PEDRA;
/** Versões de cada forma; das grandes há uma (`POR_ROCHA`) ou mais por rocha: as pares, granito; as ímpares, em camadas. */
export const VARIANTES_PEDRA = 3;
export const POR_ROCHA: ReadonlyMap<FormaPedra, number> = new Map<FormaPedra, number>([['laje', 1], ['saliencia', 1], ['pinaculo', 1], ['arco', 1], ['rochedo', 2], ['afloramento', 2], ['soleira', 1], ['ombro', 1], ['lombo', 2], ['torre', 2],
  ['passo', 4], ['quebrada', 4], ['lavada', 4], ['calhau', 4]]);
/** PT1b: as pedras da água, que existem também sem a montanha: a quebrada (água calma e margem), a lavada (corrente forte, de quina comida) e o calhau. Na escala 1, o topo e a meia largura (u). */
export const DA_AGUA = ['quebrada', 'lavada', 'calhau'] as const;
export const TOPO_DAGUA = 1;
const LARGO_DAGUA = 0.95;
/**
 * A tinta da pedra da água, que `rocha_montanha_view` lê: o tipo de rocha da malha (2 granito, 3 em camadas; 1, o
 * da divisa no lugar), o nível da água (u) e 1,25 a 2 com o limo (0 a 1); 1 na que a água não toca.
 */
export const tintaDaPedraDaAgua = (rocha: 0 | 1 | undefined, molhada?: { nivel: number; limo: number }): [number, number, number] =>
  [rocha === undefined ? 1 : 2 + rocha, molhada?.nivel ?? 0, molhada ? 1.25 + 0.75 * molhada.limo : 1];
/** Altura (u) do pináculo na escala 1. */
export const TOPO_PINACULO = 5;
/** O arco na escala 1: a distância (u) do centro a cada pé, o raio do pé e a altura do meio da curva. */
export const ARCO = { pe: 2.3, raio: 1.05, alto: 4.1 } as const;
/** A saliência na escala 1: meia largura, quanto sai da parede e quanto entra nela, e a grossura (u). */
export const SALIENCIA = { largo: 2.5, sai: 1.6, entra: 2, grosso: 1.25 } as const;
/** O afloramento na escala 1: a tangente da parede em que ele é modelado, a meia largura e o meio comprimento (u), e quanto entra. */
export const AFLORAMENTO = { tangente: 1.75, largo: 1.05, alto: 0.95, entra: 0.75 } as const;
/** A laje na escala 1: meia largura e o quanto o topo passa do chão (u). */
export const LAJE = { largo: 0.85, topo: 0.07 } as const;
/** LC2: o lombo na escala 1: meio comprimento (X), meia largura (Z; +Z é a frente quebrada), o quanto entra no chão e o topo (u). */
export const LOMBO = { meia: 1.25, funda: 0.62, base: 0.5, topo: 0.46 } as const;
/** LC2: a torre na escala 1: meia largura, o quanto entra no chão e o topo (u). */
export const TORRE = { largo: 0.95, base: 0.6, topo: 1.3 } as const;
/** MA4b. A soleira da cachoeira na escala 1: meia largura (u); o topo dela é y 0, e +Z é rio abaixo. */
export const SOLEIRA = { largo: 0.85 } as const;
/** Altura (u) do topo na escala 1: do ombro da cachoeira. */
export const TOPO_OMBRO = 1.5;

const COR_TOPO = '#b9b5aa';
const COR_LADO = '#8f8b84';
const COR_BASE = '#5f5c5a';
/** O pé da pedra puxa para a terra em volta, do chão até esta altura (em meias larguras): sem isso ela parece pousada. */
const COR_PE = '#5a4a37';
const ALTO_PE = 1.1;

/** O topo chato do passo na malha (u, na escala 1). */
export const TOPO_PASSO = 0.8;

/** O poliedro da interseção dos planos, em triângulos: cada face é um leque. */
export function poliedro(planos: readonly Plano[], tri: (a: V3, b: V3, c: V3, n: V3, i: number) => void): void {
  facesDoPoliedro(planos).forEach((face, i) => {
    for (let j = 1; j + 1 < face.length; j++) tri(face[0], face[j], face[j + 1], planos[i].n, i);
  });
}

/** Direções espalhadas por igual na esfera (espiral áurea), com um tremor. */
export function direcoes(n: number, treme: number, r: () => number): V3[] {
  return Array.from({ length: n }, (_, i): V3 => {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.399963, l = Math.sqrt(1 - y * y);
    return unit([Math.cos(a) * l + (r() - 0.5) * treme, y + (r() - 0.5) * treme, Math.sin(a) * l + (r() - 0.5) * treme]);
  });
}

function planosDe(forma: FormaPedra, r: () => number, faces: number): Plano[] {
  if (forma !== 'bloco') return direcoes(faces, 0.5, r).map((n) => ({ n, d: 0.76 + 0.24 * r() }));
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

/** O tom de cada camada da rocha em camadas e o do granito: multiplica a cor do paredão (1, a mesma). */
const GRANITO = 1;
const CAMADAS = [1, 0.86, 1.1, 0.93] as const;
/** O tom da soleira e das pedras da queda, sempre molhadas. */
export const MOLHADA = 0.72;
/** O cinza linear que vale tom 1 na cor do vértice (sobra folga para clarear). */
export const TOM_MEDIO = 0.5;
/** A aresta gasta: a largura (u) dela em cada rocha e quanto clareia, virada para cima, ou escurece, para baixo. */
const GASTO = [0.045, 0.03] as const;
const CLAREIA = 0.28;
const ESCURECE = 0.4;

function cinza(tom: number): string {
  const l = clamp01(tom * TOM_MEDIO), s = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  const h = Math.round(s * 255).toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

/** O que nunca se vê: a aresta que aponta para baixo do rochedo ou para dentro da parede, e a face que fica toda `enterrada`. */
interface Escondida { aresta: (n: V3) => boolean; enterrada: (p: V3) => boolean }
const NADA_ESCONDIDO: Escondida = { aresta: () => false, enterrada: () => false };
/** A altura, na malha, abaixo da qual o rochedo não tem face: ali é sempre chão. */
export const FUNDO_DO_ROCHEDO = 0.3;
const NO_ROCHEDO: Escondida = { aresta: (n) => n[1] < -0.3, enterrada: (p) => p[1] < -FUNDO_DO_ROCHEDO };
/** Embaixo da pedra da água só se vê a face, e de relance. */
const NO_LEITO: Escondida = { aresta: (n) => n[1] < (-0.15), enterrada: () => false };
const NA_LAJE: Escondida = { aresta: (n) => n[1] < 0.2, enterrada: (p) => p[1] < -0.08 };
const NO_LOMBO: Escondida = { aresta: (n) => n[1] < 0, enterrada: (p) => p[1] < -0.3 };
/** A raiz da saliência, dentro da parede, e as arestas de baixo. */
const NA_SALIENCIA: Escondida = { aresta: (n) => n[2] < -0.2 || n[1] < -0.4, enterrada: (p) => p[2] < -1 };
/** Na parede: a normal da face de referência é (0, 1, `tangente`) sobre a norma. */
const FACE_DA_PAREDE: V3 = unit([0, 1, 1.75]);
const NA_PAREDE: Escondida = { aresta: (n) => ponto(n, FACE_DA_PAREDE) < 0.05, enterrada: (p) => ponto(p, FACE_DA_PAREDE) < -0.28 };

/** Uma peça convexa de rocha grande: `planos` no espaço dela, levados por `leva` (afim); as arestas saem gastas. */
function porPeca(out: MalhaPedra, planos: readonly Plano[], leva: (p: V3) => V3, tom: number, gasto: number, some = NADA_ESCONDIDO): void {
  const o = leva([0, 0, 0]), [ex, ey, ez] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((e) => sub(leva(e), o));
  // O chanfro é medido na peça já esticada: na direção mais fina ele não a come.
  const g = Math.min(0.1, gasto / Math.min(Math.hypot(...ex), Math.hypot(...ey), Math.hypot(...ez)));
  const [cx, cy, cz] = [cruz(ey, ez), cruz(ez, ex), cruz(ex, ey)], vira = ponto(ex, cx) < 0 ? -1 : 1;
  const levaNormal = (n: V3): V3 => mul(unit(soma(soma(mul(cx, n[0]), mul(cy, n[1])), mul(cz, n[2]))), vira);
  poliedro(chanfrar(planos, g, (n) => !some.aresta(levaNormal(n))), (a, b, d, n, i) => {
    const pts = [a, b, d].map(leva) as [V3, V3, V3];
    if (pts.every(some.enterrada)) return;
    const nf = levaNormal(n), t = cruz(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    if (Math.hypot(...t) < 1e-6) return;
    const aresta = i >= planos.length, y = nf[1];
    const ns = aresta ? [a, b, d].map((p) => levaNormal(normalGasta(planos, p, g, n))) : [nf, nf, nf];
    const luz = (aresta ? (y > -0.15 ? 1 + CLAREIA : 1 - ESCURECE) : y > 0 ? 1 + 0.12 * y : 1 + ESCURECE * y) + 0.24 * (Math.abs((n[0] * 7.3 + n[2] * 3.1) % 1) - 0.5);
    const cor = cinza(tom * luz), ordem = ponto(t, nf) > 0 ? [0, 2, 1] : [0, 1, 2];
    for (const q of ordem) { out.v.push(...pts[q]); out.n!.push(...ns[q]); out.c.push(cor); }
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
function formacao(out: MalhaPedra, forma: FormaPedra, variante: number, r: () => number): void {
  const camadas = variante % 2 === 1;
  out.n = [];
  const gasto = GASTO[camadas ? 1 : 0], some = forma === 'rochedo' || forma === 'ombro' || forma === 'torre' ? NO_ROCHEDO : forma === 'afloramento' ? NA_PAREDE : forma === 'laje' ? NA_LAJE : forma === 'lombo' ? NO_LOMBO : forma === 'saliencia' ? NA_SALIENCIA : NADA_ESCONDIDO;
  const peca = (planos: readonly Plano[], c: V3, e: V3, giro: number, tom: number): void => {
    const co = Math.cos(giro), s = Math.sin(giro);
    porPeca(out, planos, (p) => [c[0] + p[0] * e[0] * co - p[2] * e[2] * s, c[1] + p[1] * e[1], c[2] + p[0] * e[0] * s + p[2] * e[2] * co], tom, gasto, some);
  };
  const treme = (q: number): number => q * (r() - 0.5);
  /** Uma caixa quebrada: seis lados tortos e `quinas` cantos partidos. */
  const caixa = (torta: number, quinas: number): Plano[] => {
    const lados: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const q: Plano[] = lados.map((n) => ({ n: unit([n[0] + treme(torta), n[1] + treme(torta), n[2] + treme(torta)]), d: 0.86 + 0.14 * r() }));
    for (let i = 0; i < quinas; i++) {
      const a = ((i + 0.5 * r()) / quinas) * Math.PI * 2 + 0.6;
      q.push({ n: unit([Math.cos(a), 0.15 + 0.55 * r(), Math.sin(a)]), d: 0.98 + 0.14 * r() });
    }
    return q;
  };
  const placa = (c: V3, e: V3, giro: number, k: number): void => peca(pilar(7, 0.12 * (r() - 0.5), 0, r), c, e, giro, CAMADAS[k % CAMADAS.length]);
  /** Um bloco de granito a prumo, de lados tortos e topo inclinado, do chão a `alto`. */
  const corpo = (x: number, z: number, lx: number, lz: number, alto: number, giro: number): void => {
    const q: Plano[] = [{ n: [0, -1, 0], d: 1 }, { n: unit([treme(0.7), 1, treme(0.7)]), d: 0.8 }];
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.45 * treme(1)) / 5) * Math.PI * 2;
      q.push({ n: unit([Math.cos(a), 0.05 + 0.2 * r(), Math.sin(a)]), d: 0.84 + 0.16 * r() }, ...(i % 2 ? [] : [{ n: unit([Math.cos(a + 0.5), 0.55 + 0.5 * r(), Math.sin(a + 0.5)]), d: 0.92 + 0.16 * r() }]));
    }
    peca(q, [x, alto / 2 - 0.3, z], [lx, alto / 2 + 0.3, lz], giro, GRANITO + treme(0.2));
  };
  if (forma === 'laje') {
    for (let i = 0; i < (camadas ? 2 : 1); i++) {
      const l = LAJE.largo * (1 - 0.3 * i);
      peca(pilar(camadas ? 6 : 8, 0.25, 0, r), [i * 0.2, LAJE.topo - 0.16 + 0.05 * i, i * 0.15], [l, 0.17, l * (0.65 + 0.3 * r())], r() * 3, camadas ? CAMADAS[2 * i] : GRANITO);
    }
  } else if (forma === 'rochedo') {
    if (camadas) {
      // Bancos deitados, de grossura desigual, cada um recuado para um lado: degraus; um canto solto ao pé.
      const rumo = r() * Math.PI * 2;
      let y = -0.5;
      for (const [i, grosso] of [0.62, 0.36, 0.3, 0.24].entries()) {
        const l = 0.84 - 0.13 * i, d = 0.09 * i;
        peca(caixa(0.16, 3), [d * Math.cos(rumo) + treme(0.08), y + grosso / 2, d * Math.sin(rumo) + treme(0.08)], [l, grosso * 0.56, l * (0.78 + 0.16 * r())], 0.35 + treme(0.35), CAMADAS[(i + variante) % 4]);
        y += grosso;
      }
      peca(caixa(0.4, 3), [-0.62 * Math.cos(rumo), -0.02, -0.62 * Math.sin(rumo)], [0.3, 0.26, 0.24], r() * 3, CAMADAS[2]);
    } else {
      // O bloco de granito partido por fendas a prumo: um corpo alto de topo inclinado, a metade que desceu e a lasca encostada.

      const vira = r() * 3;
      corpo(-0.2, -0.1, 0.66, 0.74, 1.1, vira);
      corpo(0.44, -0.12, 0.42, 0.6, 0.72, vira + 0.4);
      corpo(0.1, 0.52, 0.5, 0.36, 0.42, vira + 1.1);
    }
  } else if (forma === 'torre') {
    // Pilha de lajes grossas de cantos gastos: cada uma escorrega para um lado, a do meio às vezes mais estreita que a de cima, como a rocha que o tempo comeu pelas juntas.
    const { largo, base, topo } = TORRE, grossos = camadas ? [0.95, 0.27, 0.42, 0.22] : [1.15, 0.42, 0.33], larguras = camadas ? [1, 0.84, 0.92, 0.7] : [1, 0.86, 0.78];
    const soma = grossos.reduce((a, b) => a + b, 0), gx = treme(0.5);
    let y = -base;
    for (const [i, g] of grossos.entries()) {
      const alto = (g / soma) * (base + topo), l = largo * larguras[i] * (0.94 + 0.1 * r()), q: Plano[] = [{ n: [0, -1, 0], d: 1 }, { n: unit([treme(0.22), 1, treme(0.22)]), d: 0.96 }];
      const lados = 7;
      for (let k = 0; k < lados; k++) {
        const a = ((k + 0.5 * treme(1)) / lados) * Math.PI * 2;
        q.push({ n: unit([Math.cos(a), treme(0.16), Math.sin(a)]), d: 0.86 + 0.14 * r() }, ...(k % 2 ? [] : [{ n: unit([Math.cos(a + 0.3), 0.9, Math.sin(a + 0.3)]), d: 1.12 + 0.1 * r() }]));
      }
      peca(q, [i ? treme(0.2) : 0, y + alto / 2, i ? treme(0.2) : 0], [l, alto * 0.53, l * (0.74 + 0.14 * r())], gx + treme(0.35), camadas ? CAMADAS[(i + variante) % 4] : GRANITO + treme(0.08));
      y += alto;
    }
  } else if (forma === 'lombo') {
    // Bancos deitados que mergulham para trás (−Z): cada um recua do de baixo e é cortado por juntas a prumo; o de cima não chega às pontas.
    const { meia, funda, base, topo } = LOMBO, bancos = camadas ? [[0.17, 1, 0.52], [0.33, 0.8, 0.26], [topo, 0.5, 0.02]] as const : [[0.22, 1, 0.5], [topo, 0.66, 0.16]] as const;
    let baixo = -base;
    for (const [i, [cima, largo, frente]] of bancos.entries()) {
      const de = -meia * largo * (0.86 + 0.14 * r()), ate = meia * largo * (0.86 + 0.14 * r()), n = i === bancos.length - 1 ? 1 : 2, corte = de + (ate - de) * (0.32 + 0.36 * r());
      const cortes = n === 1 ? [de, ate] : [de, corte, ate];
      for (let q = 0; q < n; q++) {
        const a = cortes[q], b = cortes[q + 1], z1 = frente + treme(0.16), z0 = -funda * (0.9 + 0.1 * r()), y1 = cima + treme(0.05), ponta = q === 0 ? -1 : 1;
        const planos: Plano[] = [{ n: unit([treme(0.1), 1, -0.12]), d: 0.94 }, { n: [0, -1, 0], d: 1 }, { n: unit([1, 0.1, treme(0.4)]), d: 0.96 }, { n: unit([-1, 0.1, treme(0.4)]), d: 0.96 },
          { n: unit([treme(0.4), 0.12, 1]), d: 0.93 }, { n: [0, 0, -1], d: 1 }, { n: unit([ponta, 0.35, 0.8 + treme(0.6)]), d: 1.02 }];
        if (n === 1) planos.push({ n: unit([-1, 0.35, 0.8]), d: 1.04 });
        peca(planos, [(a + b) / 2, (y1 + baixo) / 2, (z1 + z0) / 2], [(b - a) / 2 - 0.012, (y1 - baixo) / 2, (z1 - z0) / 2], treme(0.07), (camadas ? CAMADAS[(i + variante) % 4] : GRANITO) + treme(0.1));
      }
      baixo = cima - 0.12;
    }
  } else if (forma === 'afloramento') {
    // +Z sai da parede; a face dela passa pela origem com a tangente `AFLORAMENTO.tangente`.
    const { tangente, largo, alto, entra } = AFLORAMENTO, naFace = (y: number): number => -y / tangente;
    if (camadas) {
      // Prateleiras deitadas, da largura do afloramento, cortadas por juntas a prumo; afinam nas pontas.
      const bancos = [0.52, 0.34, 0.46, 0.3, 0.28];
      let y = -alto;
      for (const [i, grosso] of bancos.entries()) {
        const meio = y + grosso / 2, junta = treme(0.9), sai = [0.2, 0.36, 0.14, 0.3, 0.12][(i + variante) % 5] + 0.08 * r(), l = largo * (1 - 0.32 * Math.abs(meio) / alto);
        for (const [a, b] of [[-l, junta * l], [junta * l, l]]) {
          const fora = naFace(meio) + sai * (0.8 + 0.4 * r()), tras = naFace(meio) - entra, ponta = a < -0.99 * l ? -1 : 1;
          const planos: Plano[] = [{ n: [1, 0, 0], d: 0.98 }, { n: [-1, 0, 0], d: 0.98 }, { n: unit([treme(0.08), 1, 0.1]), d: 0.97 }, { n: [0, -1, 0], d: 0.98 }, { n: [0, 0, -1], d: 1 },
            { n: unit([treme(0.3), 0.08, 1]), d: 0.95 }, { n: unit([ponta, 0.1, 0.55 + 0.3 * r()]), d: 0.82 }];
          peca(planos, [(a + b) / 2 + treme(0.05), meio, (fora + tras) / 2], [(b - a) / 2, grosso * 0.52, (fora - tras) / 2], treme(0.06), CAMADAS[(i + variante) % 4] + treme(0.1));
        }
        y += grosso;
      }
    } else {
      // Costelas a prumo entre fendas: compridas morro abaixo, somem na parede em cima e quebram embaixo.
      const h = Math.hypot(tangente, 1), sobe: V3 = [0, tangente / h, -1 / h], fora: V3 = [0, 1 / h, tangente / h], n = 4;
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n) * 2 - 1, meio = 1 - Math.abs(x), l = (largo / n) * (1.05 + 0.4 * r()), sai = 0.14 + 0.3 * meio * (0.6 + 0.8 * r()), c = alto * (0.75 + 0.4 * r());
        const o: V3 = soma(soma([x * largo, 0, 0], mul(sobe, treme(0.5))), mul(fora, (sai - entra) / 2)), dy = mul(sobe, c), dz = mul(fora, (sai + entra) / 2);
        const planos: Plano[] = [{ n: unit([1, 0, 0.18]), d: 0.95 }, { n: unit([-1, 0, 0.18]), d: 0.95 }, { n: [0, 0, -1], d: 1 }, { n: [0, -1, 0], d: 0.95 }, { n: [0, 1, 0], d: 1 },
          { n: unit([treme(0.35), treme(0.12), 1]), d: 0.9 }, { n: unit([treme(0.4), 0.55, 1]), d: 0.98 }, { n: unit([treme(0.5), -0.8, 1]), d: 1.05 }, { n: unit([(r() < 0.5 ? -1 : 1) * 0.9, 0, 1]), d: 1.05 }];
        porPeca(out, planos, (p) => soma(soma(soma(o, [p[0] * l, 0, 0]), mul(dy, p[1])), mul(dz, p[2])), GRANITO + treme(0.16), gasto, some);
      }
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
        peca(pilar(8, 0.1, 4, r), [q, alto / 2 - 0.1, q * 0.6 * (r() - 0.2)], [l, alto / 2 / 0.95, l], r() * 3, GRANITO);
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
        MOLHADA * (camadas ? CAMADAS[(i + 1) % 4] : GRANITO));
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
      const vira = 0.4 * r();
      corpo(-0.16, -0.34, 0.68, 0.62, 1.55, vira);
      corpo(0.4, 0.06, 0.5, 0.56, 1.05, vira + 0.2);
      corpo(-0.3, 0.46, 0.56, 0.46, 0.62, vira - 0.2);
    }
  } else if (forma === 'arco') {
    const { pe, raio, alto } = ARCO;
    if (camadas) {
      for (const e of [1, -1]) for (let i = 0; i < 4; i++) placa([e * (pe - 0.12 * i), -0.5 + 1.05 * i, 0.1 * (r() - 0.5)], [raio * (1 - 0.06 * i), 0.58, raio * (0.9 - 0.05 * i)], r() * 3, i);
      placa([0, alto - 0.55, 0], [pe + 1.05, 0.5, 0.95], 0.03, 2);
      placa([0.5, alto + 0.2, 0], [pe * 0.75, 0.42, 0.75], -0.06, 1);
    } else if (PAREDOES_NOVOS.ligada) {
      ponteDeRocha(peca, r);
    } else {
      for (let i = 0; i <= 8; i++) {
        const t = (i / 8) * Math.PI, l = raio * (1 - 0.32 * Math.sin(t));
        const p: V3 = [pe * Math.cos(t), -0.3 + alto * Math.sin(t) ** 0.8, 0.12 * (r() - 0.5)];
        peca(direcoes(13, 0.4, r).map((n) => ({ n, d: 0.85 + 0.15 * r() })), p, [l * 1.08, l * 1.12, l * 0.95], r() * 3, GRANITO);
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
      } else peca(planos, c, e, 0.12 * (r() - 0.5), GRANITO);
    }
  }
}

/** O arco da montanha de pedra: dois pés de portes diferentes, encostados na parede de fora, e dois blocos grandes que se travam numa junta torta, fora do meio. */
function ponteDeRocha(peca: (planos: readonly Plano[], c: V3, e: V3, giro: number, tom: number) => void, r: () => number): void {
  const { pe, raio, alto } = ARCO, treme = (q: number): number => q * (r() - 0.5);
  /** Uma caixa torta de quinas partidas; `topo` e `fundo` inclinam essas faces no rumo do vão. */
  const bloco = (topo: number, fundo: number, cantos = 5): Plano[] => [
    { n: unit([topo, 1, treme(0.3)]), d: 0.95 }, { n: unit([fundo, -1, treme(0.15)]), d: 0.97 },
    { n: unit([1, treme(0.3), treme(0.4)]), d: 0.96 }, { n: unit([-1, treme(0.3), treme(0.4)]), d: 0.96 }, { n: unit([treme(0.3), treme(0.25), 1]), d: 0.94 }, { n: unit([treme(0.3), treme(0.25), -1]), d: 0.94 },
    ...Array.from({ length: cantos }, (_, i): Plano => { const a = ((i + 0.6 * r()) / cantos) * Math.PI * 2; return { n: unit([Math.cos(a), 0.15 + 0.7 * r(), Math.sin(a)]), d: 1.08 + 0.12 * r() }; }),
  ];
  // De um lado, um pé inteiriço; do outro, dois blocos, o de cima mais para dentro. Cada um com o encosto de fora.
  peca(bloco(-0.25, 0), [pe + 0.05, 0.95, 0], [raio * 0.98, 2.35, raio * 0.95], treme(0.2), GRANITO + treme(0.12));
  peca(bloco(-0.5, 0), [pe + 1, 0.15, 0.35], [raio * 0.75, 1.55, raio * 0.8], treme(0.6), GRANITO + treme(0.16));
  peca(bloco(0.12, 0), [-pe - 0.1, 0.2, 0.05], [raio, 1.7, raio], treme(0.3), GRANITO + treme(0.12));
  peca(bloco(0.2, 0.1), [-pe + 0.12, 2.35, -0.08], [raio * 0.86, 0.95, raio * 0.8], treme(0.5), GRANITO + treme(0.12));
  peca(bloco(0.6, 0), [-pe - 1, -0.1, -0.4], [raio * 0.8, 1.05, raio * 0.7], treme(0.6), GRANITO + treme(0.16));
  // O vão: o bloco comprido passa do meio e o menor se apoia nele; por baixo os dois sobem para o meio.
  const junta = 0.55 + treme(0.3), longo = bloco(-0.3, 1, 6), curto = bloco(0.5, -0.9);
  longo[2] = { n: unit([1, 0.42, treme(0.3)]), d: 0.86 };
  curto[3] = { n: unit([-1, -0.42, treme(0.3)]), d: 0.86 };
  peca(longo, [(junta - pe - 0.75) / 2, alto - 0.2, 0], [(junta + pe + 0.75) / 2 + 0.25, 0.92, raio * 0.92], treme(0.12), GRANITO + treme(0.1));
  peca(curto, [(junta + pe + 0.7) / 2, alto - 0.35, 0.05], [(pe + 0.7 - junta) / 2 + 0.3, 0.76, raio * 0.82], treme(0.16), GRANITO + treme(0.1));
  // Uma laje quebrada deitada sobre a junta e uma cunha no ombro.
  peca(bloco(0.5, 0), [junta + 0.5, alto + 0.42, -0.12], [0.95, 0.34, 0.62], treme(0.7), GRANITO + treme(0.16));
  peca(bloco(-0.7, 0.2), [pe + 0.75, 2.75, -0.1], [0.55, 0.5, 0.5], treme(1), GRANITO + treme(0.16));
}

/** O quanto cada desenho é alto, contra a meia largura: a pedra comprida é baixa. */
export const ALTO_DO_DESENHO = [0.72, 1.1, 0.95, 0.62] as const;
/** Os quatro desenhos da pedra da água: a meia medida (x, y, z) do corpo, para onde ele tomba (rad, em x e em z) e a peça partida ao lado (centro e meia medida). */
const DESENHOS = [
  { corpo: [1, 0.62, 0.66], tomba: [0.06, 0.16], lasca: [[0.55, -0.1, 0.5], [0.5, 0.42, 0.34]] },
  { corpo: [0.72, 0.95, 0.62], tomba: [0.14, -0.24], lasca: [[-0.62, -0.2, 0.2], [0.36, 0.5, 0.44]] },
  { corpo: [0.6, 0.8, 0.74], tomba: [-0.08, 0.1], lasca: [[0.72, -0.12, -0.08], [0.46, 0.52, 0.62]] },
  { corpo: [0.95, 0.5, 0.86], tomba: [0.1, -0.06], lasca: [[-0.3, 0.3, -0.12], [0.55, 0.34, 0.5]] },
] as const;
/** Até onde a água come a quina: a esfera (em meias medidas) que corta a caixa, e a largura (u) da aresta gasta. */
const COMIDA = { quebrada: [1.32, 0.045], lavada: [1.06, 0.1], calhau: [1.14, 0.07], passo: [1.3, 0.05] } as const;

/**
 * PT1b: a pedra que a água cerca. É a rocha partida da montanha (faces de
 * quebra, aresta gasta): no granito, o corpo e a lasca; na rocha em camadas,
 * bancos recuados com a junta à mostra. O passo é mais largo e tem o topo
 * chato. Sai com topo e meia largura medidos.
 */
function pedraDaAgua(out: MalhaPedra, forma: 'passo' | 'quebrada' | 'lavada' | 'calhau', variante: number, r: () => number): void {
  const camadas = variante % 2 === 1, d = DESENHOS[variante >> 1], [esfera, gasto] = COMIDA[forma], treme = (q: number): number => q * (r() - 0.5);
  const passo = forma === 'passo', miuda = forma === 'calhau';
  out.n = [];
  /** A caixa quebrada: lados tortos, cantos partidos e, por cima, o que a água arredondou. */
  const quebrada = (torta: number, chato: boolean): Plano[] => {
    const lados: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
    const q: Plano[] = lados.map((n, i) => (chato && i === 4 ? { n, d: 1 } : { n: unit([n[0] + treme(torta), n[1] + treme(torta), n[2] + treme(torta)]), d: 0.88 + 0.12 * r() }));
    const cantos = miuda ? 3 : 4, vira = r() * 6;
    for (let i = 0; i < cantos; i++) {
      const a = vira + ((i + 0.6 * r()) / cantos) * Math.PI * 2;
      q.push({ n: unit([Math.cos(a), chato ? 0.1 * r() : 0.1 + 0.8 * r(), Math.sin(a)]), d: (chato ? 1.08 : 0.98) + 0.14 * r() });
    }
    // No passo, três lascas comem a beira do topo, cada uma o seu tanto: sem elas ele é um tijolo.
    for (let i = 0; chato && i < 3; i++) {
      const a = vira + ((i + 0.7 * r()) / 3) * Math.PI * 2, tomba = 0.6 + 1.1 * r(), l = Math.hypot(1, tomba);
      q.push({ n: [Math.cos(a) / l, tomba / l, Math.sin(a) / l], d: (0.74 + 0.16 * r() + tomba) / l });
    }
    for (const n of direcoes({ lavada: 17, calhau: 7, quebrada: 11, passo: 11 }[forma], 0.5, r)) if (n[1] > -0.5 && !(chato && n[1] > 0.55)) q.push({ n, d: esfera * (0.96 + 0.1 * r()) });
    return q;
  };
  const [tx, tz] = passo ? [0, 0] : d.tomba, giro = treme(0.5), co = Math.cos(giro), si = Math.sin(giro);
  const peca = (planos: readonly Plano[], c: readonly number[], e: readonly number[], tom: number): void => porPeca(out, planos, (p) => {
    const x = c[0] + p[0] * e[0] * co - p[2] * e[2] * si, y = c[1] + p[1] * e[1], z = c[2] + p[0] * e[0] * si + p[2] * e[2] * co;
    // O conjunto tomba junto: as camadas ficam paralelas.
    return [x, y + tx * x + tz * z, z];
  }, tom, gasto, NO_LEITO);
  const [lx, ly, lz] = passo ? [0.5 + 0.5 * d.corpo[0], d.corpo[1], 0.45 + 0.5 * d.corpo[2]] : d.corpo;
  if (camadas && !miuda) {
    // Uma rocha só, fatiada nas juntas: cada banco recua um pouco para um lado, e a junta fica à mostra.
    const juntas = [[-0.1, 0.35], [-0.35, 0.3, 0.62], [-0.3, 0.05, 0.6], [0.1]][variante >> 1], inteira = quebrada(0.2, passo);
    for (let i = 0; i <= juntas.length; i++) {
      const de = i ? juntas[i - 1] : -1, ate = juntas[i] ?? 9;
      const banco = inteira.map((q) => (Math.abs(q.n[1]) < 0.6 ? { n: q.n, d: q.d * (1 - (passo ? 0.13 : 0.16) * r()) } : q));
      peca([...banco, { n: [0, 1, 0], d: ate }, { n: [0, -1, 0], d: -de }], [0, 0, 0], [lx, ly, lz], CAMADAS[(i + variante) % 4] + treme(0.08));
    }
  } else {
    peca(quebrada(0.36, passo), [0, 0, 0], [lx, ly, lz], (camadas ? CAMADAS[(variante >> 1) % 4] : GRANITO) + treme(0.12));
    if (!miuda) peca(quebrada(0.4, false), passo ? [d.lasca[0][0], -0.25 * ly, d.lasca[0][2]] : d.lasca[0], passo ? [d.lasca[1][0], 0.6 * ly, d.lasca[1][2]] : d.lasca[1], GRANITO + treme(0.24));
  }
  // A medida certa: o topo, a meia largura e o quanto desce no leito.
  let topo = 0, pe = 0, longe = 0;
  for (let i = 0; i < out.v.length; i += 3) { topo = Math.max(topo, out.v[i + 1]); pe = Math.min(pe, out.v[i + 1]); longe = Math.max(longe, Math.hypot(out.v[i], out.v[i + 2])); }
  const k = (passo ? 1.02 : LARGO_DAGUA) / longe, alto = passo ? TOPO_PASSO : TOPO_DAGUA, ky = (alto + FUNDO_DA_AGUA) / (topo - pe);
  for (let i = 0; i < out.v.length; i += 3) {
    out.v[i] *= k; out.v[i + 2] *= k;
    out.v[i + 1] = alto - (topo - out.v[i + 1]) * ky;
    const n = unit([out.n[i] / k, out.n[i + 1] / ky, out.n[i + 2] / k]);
    out.n[i] = n[0]; out.n[i + 1] = n[1]; out.n[i + 2] = n[2];
  }
}
/** Quanto (u, na escala 1) a pedra da água desce abaixo da base. */
const FUNDO_DA_AGUA = 0.4;

export function malhaPedra(forma: FormaPedra, variante: number): MalhaPedra {
  const r = sorteio(0x9e11 + variante * 7919 + forma.length * 104729);
  const out: MalhaPedra = { v: [], c: [], tri: 0 };
  // A meia largura é a das `Rochas_*` (0,85 u na escala 1): o corpo que ela barra é o mesmo.
  if (forma === 'matacao') porPedra(out, forma, 20, [0, 0.42, 0], 0.88, 0.85, r);
  else if (forma === 'bloco') porPedra(out, forma, 0, [0, 0.42, 0], 1.02, 0.95, r);
  else if (forma === 'passo' || forma === 'quebrada' || forma === 'lavada' || forma === 'calhau') pedraDaAgua(out, forma, variante, r);
  else if (POR_ROCHA.has(forma)) formacao(out, forma, variante, r);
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
    for (let i = 0; i < 2 * (POR_ROCHA.get(forma) ?? VARIANTES_PEDRA / 2); i++) out[`${PREFIXO_PEDRA[forma]}_${i}`] = malhaPedra(forma, i);
  }
  return out;
}
