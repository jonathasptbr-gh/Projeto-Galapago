/**
 * TRONCOS CAÍDOS E GALHOS (T1, pedido do operador em 2026-12-13) — versões
 * novas do tronco caído e galhos soltos no chão da mata.
 *
 * Gerados aqui, puros e determinísticos (sem `three`, sem `Math.random`), e
 * somados ao asset quando ele carrega (`flora_detalhada.comRaizes`), como as
 * raízes do R2: o `flora.json` é o asset congelado da oficina. O tronco caído
 * de antes (`Troncos_caidos`) continua; estes são `Troncos_caidos_1..3` e
 * `Galhos_caidos_0..2`, e o plano os sorteia junto pelo prefixo.
 *
 * Já nascem na medida das árvores vivas (raio de 7 a 18 cm, o tronco de uma
 * árvore grande ou anciã; galhos de 1–3,5 cm), com cor e normal por vértice
 * (normal radial: a casca sai lisa, não facetada).
 *
 * Espaço local: o tronco deita em +X a partir da origem (a ponta da raiz), a
 * casca encostando no chão (y = 0). Frente horária vista de fora, a
 * convenção do asset que `makeGeometry` inverte.
 */

import { misturarHex } from './cor';
import { clamp, sorteio } from './rng';
import { TAU } from './vec';
import { cruz, mul, ponto, soma, sub, unit, type V3 } from './v3';

export interface MalhaCaido {
  v: number[];
  c: string[];
  n: number[];
  tri: number;
}

export const PREFIXO_CAIDO = 'Troncos_caidos';
export const PREFIXO_GALHO = 'Galhos_caidos';
/** Versões novas de tronco caído (`_1..`) e de galho (`_0..`). */
export const VARIANTES_CAIDO = 3;
export const VARIANTES_GALHO = 3;
/**
 * R6: o comprimento do tronco recente (u, em +X) e onde a copa deitada
 * assenta. RT2 (TG2, "o tronco não aparece, só a raiz"): o tronco (raio
 * `raio` no pé → `ponta` no fim, a medida das árvores do T1) deitava com a
 * casca em y = 0 — o topo ficava a 0,36 → 0,19 u (× a escala 0,65–1,15),
 * ABAIXO do topo do capim (`TOPO_DO_CAPIM`, 0,4), e a grama o cobria
 * inteiro. Agora ele fica ERGUIDO, como a árvore que acabou de cair: o pé
 * apoiado no prato de raízes em pé e a ponta nas pernadas (`ergue`, u acima
 * do chão no pé e na ponta, somado ao centro da seção). Só o desenho: a
 * grossura, a forma (`caidas.formasDeCaidas`: abrigo e ponte) e o colisor
 * (B44(a)) não mudam.
 */
export const RECENTE = { comprimento: 5.4, centroCopa: 4.55, raio: 0.19, ponta: 0.1, ergue: [0.4, 0.2] } as const;
/** VF1e: a forma do tronco cortado (`sim/corte`): a da recente, sem as raízes de pé. */
export const FORMA_CORTADA = 'Troncos_caidos_recente_1';
/** Comprimento (u, em +X) de cada tronco caído na escala 1, a malha antiga inclusa. */
export const COMPRIMENTO_CAIDO: Readonly<Record<string, number>> = {
  Troncos_caidos: 3.7,
  Troncos_caidos_1: 5.2,
  Troncos_caidos_2: 4.3,
  Troncos_caidos_3: 4.0,
  // R6: a recente, com as pernadas abertas na ponta.
  Troncos_caidos_recente_0: RECENTE.comprimento,
  [FORMA_CORTADA]: RECENTE.comprimento,
};


const CASCA = '#77492c';
const CASCA_ESCURA = '#4e2f1c';
const CERNE = '#d3a875';
const ANEL = '#9c6e45';
const MIOLO = '#bb8f5d';
/** O corte de lâmina: madeira discreta, só um tanto mais clara que a casca. */
export const CORTE_DA_MADEIRA = { casca: '#5c3d28', cerne: '#a98660', anel: ANEL, miolo: '#94714d' } as const;
const OCO = '#2e1d12';
export const MUSGO = '#5c9a3a';
const SECO = '#6b5543';
export const SECO_CLARO = '#9a8370';
const TERRA = '#4a3626';
const TERRA_CLARA = '#6e5238';

export class Oficina {
  v: number[] = [];
  c: string[] = [];
  n: number[] = [];
  /** Um triângulo; `fora` decide a ordem (horária vista de fora). */
  tri(a: V3, b: V3, d: V3, cores: [string, string, string], normais: [V3, V3, V3], fora: V3): void {
    const inverte = ponto(cruz(sub(b, a), sub(d, a)), fora) > 0;
    const pts = inverte ? [a, d, b] : [a, b, d];
    const cs = inverte ? [cores[0], cores[2], cores[1]] : cores;
    const ns = inverte ? [normais[0], normais[2], normais[1]] : normais;
    for (let i = 0; i < 3; i++) {
      this.v.push(pts[i][0], pts[i][1], pts[i][2]);
      this.n.push(ns[i][0], ns[i][1], ns[i][2]);
      this.c.push(cs[i]);
    }
  }
  malha(): MalhaCaido {
    return { v: this.v, c: this.c, n: this.n, tri: this.c.length / 3 };
  }
}

/** Base ortonormal em volta do eixo `t` (u fica o mais "para cima" possível). */
function base(t: V3): [V3, V3] {
  let u = cruz(t, [0, 1, 0]);
  if (ponto(u, u) < 1e-4) u = cruz(t, [1, 0, 0]);
  u = unit(cruz(u, t));
  const w = unit(cruz(t, u));
  return [u, w];
}

interface Tubo {
  centros: V3[];
  raios: number[];
  lados: number;
  /** Cor da casca no anel `s`, lado `k` (0..lados-1). */
  cor: (s: number, k: number) => string;
  /** Ruído do contorno (sulcos) por lado. */
  sulcos?: number[];
}

/** Casca de um tubo; devolve os anéis (para tampar as pontas). */
export function tubo(o: Oficina, t: Tubo): V3[][] {
  const aneis: V3[][] = [];
  const normais: V3[][] = [];
  const m = t.centros.length;
  for (let s = 0; s < m; s++) {
    const tan = unit(sub(t.centros[Math.min(m - 1, s + 1)], t.centros[Math.max(0, s - 1)]));
    const [u, w] = base(tan);
    const anel: V3[] = [];
    const ns: V3[] = [];
    for (let k = 0; k < t.lados; k++) {
      const a = (k / t.lados) * TAU;
      const radial = soma(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
      const r = t.raios[s] * (t.sulcos ? t.sulcos[k] : 1);
      anel.push(soma(t.centros[s], mul(radial, r)));
      ns.push(radial);
    }
    aneis.push(anel);
    normais.push(ns);
  }
  for (let s = 0; s < m - 1; s++) {
    for (let k = 0; k < t.lados; k++) {
      const q = (k + 1) % t.lados;
      const A = aneis[s], B = aneis[s + 1], NA = normais[s], NB = normais[s + 1];
      const fora = unit(soma(NA[k], NA[q]));
      o.tri(A[k], B[k], B[q], [t.cor(s, k), t.cor(s + 1, k), t.cor(s + 1, q)], [NA[k], NB[k], NB[q]], fora);
      o.tri(A[k], B[q], A[q], [t.cor(s, k), t.cor(s + 1, q), t.cor(s, q)], [NA[k], NB[q], NA[q]], fora);
    }
  }
  return aneis;
}

/** Tampa de madeira cortada: aro claro, anel, miolo (o corte da árvore). */
function tampaCortada(o: Oficina, anel: V3[], centro: V3, eixo: V3): void {
  const k = anel.length;
  const aro = anel.map((p) => soma(centro, mul(sub(p, centro), 0.82)));
  const dentro = anel.map((p) => soma(centro, mul(sub(p, centro), 0.45)));
  const ns: [V3, V3, V3] = [eixo, eixo, eixo];
  for (let i = 0; i < k; i++) {
    const q = (i + 1) % k;
    o.tri(anel[i], aro[i], aro[q], [CASCA_ESCURA, CERNE, CERNE], ns, eixo);
    o.tri(anel[i], aro[q], anel[q], [CASCA_ESCURA, CERNE, CASCA_ESCURA], ns, eixo);
    o.tri(aro[i], dentro[i], dentro[q], [CERNE, ANEL, ANEL], ns, eixo);
    o.tri(aro[i], dentro[q], aro[q], [CERNE, ANEL, CERNE], ns, eixo);
    o.tri(dentro[i], centro, dentro[q], [ANEL, MIOLO, ANEL], ns, eixo);
  }
}

/** O alcance (u) a partir do qual a ponta quebrada ganha a dobra da borda. */
const PONTA_GROSSA = 0.13;
/** Ponta quebrada: a borda arredonda para dentro numa crista torta, e a madeira exposta afunda no meio. `fina`: sem a dobra da borda, que ali não se vê. */
export function pontaQuebrada(o: Oficina, anel: V3[], centro: V3, eixo: V3, r: () => number, alcance: number, casca = CASCA, fina = alcance < PONTA_GROSSA): void {
  const k = anel.length, f1 = r() * TAU, f2 = r() * TAU;
  const alto = anel.map((_, i) => alcance * (0.66 + 0.28 * Math.sin((i / k) * TAU + f1) + 0.14 * Math.sin((i / k) * 2 * TAU + f2)));
  const volta = (raio: number, sobe: number): V3[] => anel.map((p, i) => soma(soma(centro, mul(sub(p, centro), raio)), mul(eixo, alto[i] * sobe)));
  const radial = anel.map((p) => unit(sub(p, centro)));
  const aneis = fina ? [anel, volta(0.72, 1)] : [anel, volta(0.88, 0.7), volta(0.58, 1)];
  const cores = fina ? [casca, CERNE] : [casca, misturarHex(casca, CERNE, 0.55), CERNE];
  const ult = aneis.length - 1;
  const ns = (fina ? [0, 1.5] : [0, 1, 4]).map((w) => radial.map((n) => unit(soma(n, mul(eixo, w)))));
  // Da crista para dentro a madeira desce: ali a luz vem do outro lado.
  const dentro = radial.map((n) => unit(sub(mul(eixo, 2), n))), meio = soma(centro, mul(eixo, alcance * 0.2));
  for (let i = 0; i < k; i++) {
    const q = (i + 1) % k, fora = unit(soma(soma(radial[i], radial[q]), eixo));
    for (let j = 0; j < ult; j++) {
      const a = aneis[j], b = aneis[j + 1];
      o.tri(a[i], b[i], b[q], [cores[j], cores[j + 1], cores[j + 1]], [ns[j][i], ns[j + 1][i], ns[j + 1][q]], fora);
      o.tri(a[i], b[q], a[q], [cores[j], cores[j + 1], cores[j]], [ns[j][i], ns[j + 1][q], ns[j][q]], fora);
    }
    o.tri(aneis[ult][i], meio, aneis[ult][q], [CERNE, MIOLO, CERNE], [dentro[i], eixo, dentro[q]], eixo);
  }
}

const PONTAS_MUSGO = 6;
/** Musgo no alto da casca: almofadas baixas que abraçam o tronco e somem na cor dele (`casca`) pela borda. `raios`: os da casca desenhada. */
export function musgo(o: Oficina, centros: V3[], raios: number[], r: () => number, n: number, casca = CASCA): void {
  for (let m = 0; m < n; m++) {
    const s = Math.min(centros.length - 2, Math.floor(r() * (centros.length - 1)));
    const t = r();
    const c0 = soma(mul(centros[s], 1 - t), mul(centros[s + 1], t));
    const raio = raios[s] * (1 - t) + raios[s + 1] * t;
    const a = (r() - 0.5) * 1.6, tam = 0.11 + 0.1 * r(), fase = r() * TAU;
    const tan = unit(sub(centros[s + 1], centros[s]));
    const [u, w] = base(tan);
    /** O ponto a `d` do meio da almofada no rumo `k`, `alto` acima da casca, e a normal dele. */
    const em = (k: number, d: number, alto: number): { p: V3; n: V3 } => {
      const g = (k / PONTAS_MUSGO) * TAU, raioG = tam * d * (1 + 0.22 * Math.sin(2 * g + fase) + 0.1 * Math.sin(3 * g - fase));
      const volta = a + clamp((Math.sin(g) * raioG * 0.85) / raio, -1, 1);
      const sai = soma(mul(u, Math.cos(volta)), mul(w, Math.sin(volta))), aoLongo = mul(tan, Math.cos(g) * raioG * 1.35);
      return { p: soma(soma(c0, aoLongo), mul(sai, raio + alto)), n: unit(soma(sai, mul(aoLongo, 1.2 / tam * d * 0.5))) };
    };
    // O verde é do meio, e morre antes de a borda entrar na casca: senão ela recorta a almofada.
    const meio = em(0, 0, 0.16 * tam), cores = [MUSGO, misturarHex(casca, MUSGO, 0.5), misturarHex(casca, MUSGO, 0.06)];
    for (let k = 0; k < PONTAS_MUSGO; k++) {
      const A = em(k, 0.6, 0.1 * tam), B = em(k + 1, 0.6, 0.1 * tam), C = em(k, 1, -0.012), D = em(k + 1, 1, -0.012);
      o.tri(meio.p, A.p, B.p, [cores[0], cores[1], cores[1]], [meio.n, A.n, B.n], meio.n);
      o.tri(A.p, C.p, D.p, [cores[1], cores[2], cores[2]], [A.n, C.n, D.n], A.n);
      o.tri(A.p, D.p, B.p, [cores[1], cores[2], cores[1]], [A.n, D.n, B.n], A.n);
    }
  }
}

/** Centro do eixo deitado em +X, com um leve arco e serpenteio. */
function eixoDeitado(L: number, raio: (t: number) => number, segs: number, r: () => number, x0 = 0): { centros: V3[]; raios: number[] } {
  const fase = r() * TAU, curva = (r() - 0.5) * 0.25;
  const centros: V3[] = [];
  const raios: number[] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const rr = raio(t);
    centros.push([x0 + L * t, rr * 0.92 + Math.sin(t * Math.PI) * 0.03, curva * L * t * (1 - t) + Math.sin(fase + t * 3) * 0.03]);
    raios.push(rr);
  }
  return { centros, raios };
}

const corCasca = (lados: number, escura = 0.34) => (s: number, k: number): string => {
  const cima = 0.5 + 0.5 * Math.cos((k / lados) * TAU);
  return misturarHex(misturarHex(CASCA_ESCURA, CASCA, 1 - escura * (1 - cima)), '#a07656', 0.12 * cima + 0.05 * Math.sin(s * 2.1 + k));
};

/** Galho saindo de `de` na direção `dir`: tubo afinando, ponta fechada; com `toco` (o sorteio), a ponta é a de um galho que partiu. */
export function galho(o: Oficina, de: V3, dir: V3, comprimento: number, r0: number, r1: number, lados: number, cor: string, corPonta: string, segs = 2, toco?: () => number): void {
  const d = unit(dir);
  const centros: V3[] = [];
  const raios: number[] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    centros.push(soma(de, mul(d, comprimento * t)));
    raios.push(r0 + (r1 - r0) * t);
  }
  const aneis = tubo(o, { centros, raios, lados, cor: (s) => misturarHex(cor, corPonta, s / segs) });
  const fim = aneis[aneis.length - 1];
  if (toco) { pontaQuebrada(o, fim, centros[segs], d, toco, r1 * 0.7, corPonta); return; }
  const ponta = soma(centros[segs], mul(d, r1 * 1.5));
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fim[k], fim[q], ponta, [corPonta, corPonta, CERNE], [d, d, d], d);
  }
}

/** 1 — tronco longo e fino, com tocos de galho quebrados e um galho inteiro. */
function caidoComGalhos(): MalhaCaido {
  const r = sorteio(0x7c1d01);
  const o = new Oficina();
  const L = 5.2, lados = 7;
  const raio = (t: number): number => 0.15 + (0.07 - 0.15) * t;
  const { centros, raios } = eixoDeitado(L, raio, 6, r);
  const sulcos = Array.from({ length: lados }, () => 0.94 + 0.1 * r());
  const aneis = tubo(o, { centros, raios, lados, cor: corCasca(lados), sulcos });
  tampaCortada(o, aneis[0], centros[0], [-1, 0, 0]);
  pontaQuebrada(o, aneis[aneis.length - 1], centros[centros.length - 1], [1, 0, 0], r, 0.12);
  for (let g = 0; g < 4; g++) {
    const t = 0.25 + g * 0.17 + (r() - 0.5) * 0.06;
    const s = Math.floor(t * 6), f = t * 6 - s;
    const c = soma(mul(centros[s], 1 - f), mul(centros[s + 1], f));
    const rr = raios[s] * (1 - f) + raios[s + 1] * f;
    const a = (r() - 0.5) * 2.2;
    const dir: V3 = [0.5 + 0.4 * r(), Math.cos(a), Math.sin(a)];
    const longo = g === 2;
    galho(o, soma(c, mul(unit([0, Math.cos(a), Math.sin(a)]), rr * 0.6)), dir,
      longo ? 1.25 : 0.22 + 0.25 * r(), rr * 0.4, longo ? 0.015 : rr * 0.28, longo ? 5 : 4, CASCA, SECO, longo ? 3 : 1, longo ? undefined : r);
  }
  musgo(o, centros, raios, r, 6);
  return o.malha();
}

/**
 * R6 (2026-12-17) — 2 antigo: o arrancado de muito tempo. A terra do prato já
 * lavou: sobram as raízes nuas e secas (sem torrão), as inteiras longas e
 * numerosas e os restos curtos e grossos das que quebraram.
 */
function caidoArrancado(): MalhaCaido {
  const r = sorteio(0x7c1d02);
  const o = new Oficina();
  const L = 4.2, lados = 8;
  const raio = (t: number): number => 0.18 + (0.1 - 0.18) * t;
  const { centros, raios } = eixoDeitado(L, raio, 5, r, 0.12);
  const aneis = tubo(o, { centros, raios, lados, cor: corCasca(lados) });
  pontaQuebrada(o, aneis[aneis.length - 1], centros[centros.length - 1], [1, 0, 0], r, 0.18);
  raizeiraNua(o, aneis[0], centros[0], raios[0], r, { inteiras: RAIZES_ANTIGA.inteiras, restos: RAIZES_ANTIGA.restos });
  musgo(o, centros, raios, r, 3);
  return o.malha();
}

/** R6: quantas raízes cada raizeira leva (as inteiras longas, os restos grossos). */
export const RAIZES_ANTIGA = { inteiras: 8, restos: 5 } as const;
export const RAIZES_RECENTE = { inteiras: 10, restos: 4 } as const;
/** R6: as medidas das raízes (u na escala 1): as inteiras longas, os restos curtos e grossos. */
export const MEDIDA_RAIZ = {
  inteira: { comprimento: [0.8, 1.35], raio: [0.04, 0.055] },
  resto: { comprimento: [0.18, 0.32], raio: [0.08, 0.11] },
} as const;

/** A ponta da raiz inteira (u), e quanto do raio sobra na ponta do resto. */
const PONTA_FINA = 0.006;
const RESTO_AFINA = 0.6;
const SECA = '#6e5f50';
const SECA_CLARA = '#a39280';

/**
 * R6: uma raiz com o caminho que a gravidade dá — sai de `de` em `dir`, cai
 * `queda` × o comprimento (em t²) e, se `chao` vier, não desce dele (corre
 * rente ao chão, meio enterrada). Afina a partir de `r0`; `ponta` fina ou
 * quebrada (o resto curto e grosso, de ponta rombuda e madeira clara à mostra).
 */
export function raiz(o: Oficina, de: V3, dir: V3, comp: number, r0: number, opc: {
  queda: number; chao?: number; ponta: 'fina' | 'quebrada'; cor: [string, string]; r: () => number;
}): void {
  const d = unit(dir), quebrada = opc.ponta === 'quebrada';
  const segs = quebrada ? 1 : 4, lados = quebrada ? 5 : 4, r1 = quebrada ? r0 * RESTO_AFINA : PONTA_FINA;
  const [u, w] = base(d);
  const fase = opc.r() * TAU, amp = comp * 0.06;
  const centros: V3[] = [];
  const raios: number[] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const rr = r0 + (r1 - r0) * Math.pow(t, 0.7);
    let p = soma(soma(de, mul(d, comp * t)), [0, -opc.queda * comp * t * t, 0]);
    p = soma(p, mul(soma(mul(u, Math.sin(fase + t * 5) * 0.4), mul(w, Math.sin(fase * 1.7 + t * 4))), amp * t));
    if (opc.chao !== undefined) p[1] = Math.max(p[1], opc.chao + rr * 0.4);
    centros.push(p);
    raios.push(rr);
  }
  const aneis = tubo(o, { centros, raios, lados, cor: (s) => misturarHex(opc.cor[0], opc.cor[1], s / segs) });
  const fim = aneis[segs];
  const dFim = unit(sub(centros[segs], centros[segs - 1]));
  if (quebrada) {
    pontaQuebrada(o, fim, centros[segs], dFim, opc.r, r1 * 0.7, opc.cor[1]);
    return;
  }
  const ponta = soma(centros[segs], mul(dFim, 0.03));
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fim[k], fim[q], ponta, [opc.cor[1], opc.cor[1], opc.cor[1]], [dFim, dFim, dFim], dFim);
  }
}

export const entre = (r: () => number, [a, b]: readonly [number, number]): number => a + (b - a) * r();

/**
 * R6 — a raizeira sem torrão (antiga): do pé do tronco (`anel` na ponta da
 * raiz, centro `c`, raio `rt`) saem as inteiras, longas e numerosas, para
 * trás e para os lados (as de baixo correm rente ao chão; as de cima ficam
 * no ar, secas), e os restos curtos e grossos das que partiram.
 */
export function raizeiraNua(o: Oficina, anel: V3[], c: V3, rt: number, r: () => number, n: { inteiras: number; restos: number }): void {
  // O pé: a tampa escura de raiz velha (sem o corte claro da serra).
  const eixo: V3 = [-1, 0, 0];
  const centroPe = soma(c, [-rt * 0.35, 0, 0]);
  for (let i = 0; i < anel.length; i++) {
    const q = (i + 1) % anel.length;
    o.tri(anel[i], centroPe, anel[q], [SECA, RAIZ, SECA], [eixo, eixo, eixo], eixo);
  }
  const total = n.inteiras + n.restos;
  for (let k = 0; k < total; k++) {
    // Os restos espalhados entre as inteiras (exatamente `n.restos` deles).
    const resto = (k * n.restos) % total < n.restos;
    const a = (k / total) * TAU + (r() - 0.5) * 0.4;
    const radial: V3 = [0, Math.cos(a), Math.sin(a)];
    const de = soma(c, mul(radial, rt * 0.75));
    if (resto) {
      const m = MEDIDA_RAIZ.resto;
      raiz(o, de, [-0.6 - 0.3 * r(), radial[1] * 0.8, radial[2] * 0.8], entre(r, m.comprimento), entre(r, m.raio), {
        queda: 0.15, chao: 0, ponta: 'quebrada', cor: [SECA, SECA_CLARA], r,
      });
    } else {
      const m = MEDIDA_RAIZ.inteira;
      raiz(o, de, [-0.3 - 0.25 * r(), radial[1] * 1.2, radial[2] * 1.2], entre(r, m.comprimento), entre(r, m.raio), {
        queda: 0.35, chao: 0, ponta: 'fina', cor: [SECA, SECA_CLARA], r,
      });
    }
  }
}

/** R6: as formas da copa deitada (a árvore que caiu: folhosa, salgueiro ou conífera). */
export const FORMAS_COPA_CAIDA = ['folhosa', 'salgueiro', 'conifera'] as const;
export type FormaCopaCaida = (typeof FORMAS_COPA_CAIDA)[number];
export const PREFIXO_RECENTE = 'Troncos_caidos_recente';
export const PREFIXO_COPA_CAIDA = 'Copas_caidas';
/** Medida da copa deitada (escala 1): meia extensão ao longo do tronco e de lado, e a altura. */
export const COPA_CAIDA = { meioComprimento: 1.75, meiaLargura: 1.45, altura: 1.1 } as const;
/**
 * B49: a altura (u) do topo do tapete de capim. A folhagem da copa deitada
 * fica acima disto (`sim/copa_deitada`) — na 0.1.122 ela nascia a 0,05–0,6 u,
 * enterrada no capim, e no jogo lia como uma mancha escura, sem folhas.
 */
export const TOPO_DO_CAPIM = 0.4;

/** RT2: quanto o eixo do tronco recente sobe (u, escala 1) em t (0 no pé, 1 na ponta). */
export function ergueRecente(t: number): number {
  return RECENTE.ergue[0] + (RECENTE.ergue[1] - RECENTE.ergue[0]) * t;
}

/**
 * R6 — recente: a árvore viva que acabou de cair, deitada rente ao chão. O
 * tronco ainda tem a casca fresca (sem musgo), as pernadas abertas onde a
 * copa deitada assenta (a copa da espécie, `sim/copa_deitada`) e, na
 * ponta da raiz, o torrão redesenhado de pé, com as raízes expostas.
 */
function caidoRecente(): MalhaCaido {
  const r = sorteio(0x7c1d10);
  const o = new Oficina();
  const L = 3.9, lados = 8, x0 = 0.18;
  const raio = (t: number): number => RECENTE.raio + (RECENTE.ponta - RECENTE.raio) * t;
  const { centros, raios } = eixoDeitado(L, raio, 6, r, x0);
  // RT2: erguido do pé (no prato de raízes) até a ponta (nas pernadas).
  centros.forEach((c, s) => { c[1] += ergueRecente(s / (centros.length - 1)); });
  tubo(o, { centros, raios, lados, cor: corCasca(lados, 0.22) });
  // As pernadas: três abrem da ponta, deitadas no chão e meio erguidas.
  const fim = centros[centros.length - 1];
  // RT2: com o tronco erguido, as pernadas descem até o chão (o apoio da ponta).
  const pernadas: Array<[number, V3, number]> = [[0.78, [0.75, -0.08, 0.62], 1.25], [0.9, [0.8, -0.1, -0.6], 1.2], [1, [1, -0.14, 0.08], 1.25]];
  for (const [t, dir, comp] of pernadas) {
    const s = Math.min(centros.length - 2, Math.floor(t * (centros.length - 1)));
    const f = t * (centros.length - 1) - s;
    const c = t >= 1 ? fim : soma(mul(centros[s], 1 - f), mul(centros[s + 1], f));
    const rr = t >= 1 ? raios[raios.length - 1] : raios[s] * (1 - f) + raios[s + 1] * f;
    galho(o, c, dir, comp, rr * 0.8, 0.018, 5, CASCA, '#8a6646', 2);
  }
  torraoRecente(o, [0, 0.44, centros[0][2]], r);
  return o.malha();
}

const VERDE_TORRAO = '#5f6a35';
const VERDE_TORRAO_CLARO = '#7b8442';

/**
 * R6 — o torrão redesenhado da recente: o prato de terra em pé (plano YZ),
 * maior e de borda rasgada, com a cara de baixo (−X, a terra que estava
 * embaixo) escura e cheia de veios de raiz, e a cara de cima (+X, o chão de
 * antes, que caiu junto com a árvore) ainda verde de musgo e capim; tufos de
 * capim no alto da borda, torrões presos, as raízes inteiras penduradas da
 * borda e da frente e os restos grossos das que partiram.
 */
function torraoRecente(o: Oficina, c0: V3, r: () => number): void {
  const pontas = 14, R = 0.68, ACHATA = 0.88;
  const ang: number[] = [], raioBorda: number[] = [];
  for (let k = 0; k < pontas; k++) {
    ang.push((k / pontas) * TAU + (r() - 0.5) * 0.15);
    raioBorda.push(R * (0.72 + 0.38 * r()));
  }
  const espessura = (t: number, lado: number): number => (lado < 0 ? 0.3 : 0.12) * (1 - t * t) + 0.06;
  const pontoEm = (k: number, t: number, lado: number): V3 => {
    const rr = raioBorda[k % pontas] * t;
    const a = ang[k % pontas];
    return [c0[0] + lado * espessura(t, lado), c0[1] + Math.sin(a) * rr * ACHATA, c0[2] + Math.cos(a) * rr];
  };
  const normalEm = (k: number, t: number, lado: number): V3 => {
    const a = ang[k % pontas];
    const inc = t * 1.1;
    return unit([lado * Math.cos(inc), Math.sin(a) * Math.sin(inc), Math.cos(a) * Math.sin(inc)]);
  };
  const corEm = (k: number, t: number, lado: number): string => {
    const h = Math.sin(k * 12.9898 + t * 78.233 + lado * 3.1) * 43758.5453;
    const f = h - Math.floor(h);
    if (lado > 0) return t > 0.35 ? misturarHex(VERDE_TORRAO, VERDE_TORRAO_CLARO, f) : misturarHex(TERRA_CLARA, VERDE_TORRAO, f);
    if (k % 2 === 0 && t > 0.25) return misturarHex(RAIZ, RAIZ_CLARA, 0.4 * t);
    return misturarHex(TERRA, '#8a6a48', f);
  };
  for (const lado of [-1, 1]) {
    const ts = lado < 0 ? [0, 0.45, 0.8, 1] : [0, 0.6, 1];
    const fora: V3 = [lado, 0, 0];
    for (let k = 0; k < pontas; k++) {
      const q = k + 1;
      const c = pontoEm(0, 0, lado), nc = normalEm(0, 0, lado);
      o.tri(c, pontoEm(k, ts[1], lado), pontoEm(q, ts[1], lado),
        [corEm(k, 0, lado), corEm(k, ts[1], lado), corEm(q, ts[1], lado)],
        [nc, normalEm(k, ts[1], lado), normalEm(q, ts[1], lado)], fora);
      for (let j = 1; j < ts.length - 1; j++) {
        const t0 = ts[j], t1 = ts[j + 1];
        const pa = pontoEm(k, t0, lado), pb = pontoEm(k, t1, lado), pc = pontoEm(q, t1, lado), pd = pontoEm(q, t0, lado);
        const f = unit(soma(normalEm(k, (t0 + t1) / 2, lado), normalEm(q, (t0 + t1) / 2, lado)));
        o.tri(pa, pb, pc, [corEm(k, t0, lado), corEm(k, t1, lado), corEm(q, t1, lado)],
          [normalEm(k, t0, lado), normalEm(k, t1, lado), normalEm(q, t1, lado)], f);
        o.tri(pa, pc, pd, [corEm(k, t0, lado), corEm(q, t1, lado), corEm(q, t0, lado)],
          [normalEm(k, t0, lado), normalEm(q, t1, lado), normalEm(q, t0, lado)], f);
      }
    }
  }
  const radial = (k: number): V3 => unit([0, Math.sin(ang[k % pontas]) * ACHATA, Math.cos(ang[k % pontas])]);
  for (let k = 0; k < pontas; k++) {
    const q = k + 1;
    const a = pontoEm(k, 1, -1), b = pontoEm(k, 1, 1), c = pontoEm(q, 1, 1), d = pontoEm(q, 1, -1);
    const nk = radial(k), nq = radial(q);
    const f = unit(soma(nk, nq));
    o.tri(a, b, c, [TERRA, VERDE_TORRAO, VERDE_TORRAO], [nk, nk, nq], f);
    o.tri(a, c, d, [TERRA, VERDE_TORRAO, TERRA], [nk, nq, nq], f);
  }
  // Capim no alto da borda (o chão de antes, agora em pé).
  for (let k = 0; k < pontas; k++) {
    if (Math.sin(ang[k]) < 0.25) continue;
    const p = pontoEm(k, 1, 1);
    const rad = radial(k);
    const alto = soma(p, mul(unit(soma(rad, [0.5, 0.3, 0])), 0.16 + 0.08 * r()));
    const lado = mul(unit(cruz(rad, [1, 0, 0])), 0.05);
    const nn = unit(soma(rad, [0.6, 0.4, 0]));
    // As duas faces (a casca é de uma face só), com a mesma normal: acesas dos dois lados.
    o.tri(soma(p, lado), sub(p, lado), alto, [VERDE_TORRAO, VERDE_TORRAO, VERDE_TORRAO_CLARO], [nn, nn, nn], nn);
    o.tri(soma(p, lado), sub(p, lado), alto, [VERDE_TORRAO, VERDE_TORRAO, VERDE_TORRAO_CLARO], [nn, nn, nn], mul(nn, -1));
  }
  // Raízes inteiras da borda (penduradas, caindo para o chão) e da frente.
  const m = MEDIDA_RAIZ.inteira;
  for (let j = 0; j < RAIZES_RECENTE.inteiras; j++) {
    const daFrente = j >= RAIZES_RECENTE.inteiras - 3;
    const k = daFrente ? (j * 5 + 2) % pontas : Math.round((j / (RAIZES_RECENTE.inteiras - 3)) * pontas) % pontas;
    const rad = radial(k);
    const de = daFrente ? pontoEm(k, 0.45, -1) : soma(pontoEm(k, 0.92, -1), [0.04, 0, 0]);
    const dir: V3 = daFrente ? [-1, rad[1] * 0.5, rad[2] * 0.5] : [-0.35 - 0.3 * r(), rad[1], rad[2]];
    raiz(o, de, dir, entre(r, m.comprimento), entre(r, m.raio), {
      queda: 0.5, chao: 0, ponta: 'fina', cor: [RAIZ, RAIZ_CLARA], r,
    });
  }
  const mr = MEDIDA_RAIZ.resto;
  for (let j = 0; j < RAIZES_RECENTE.restos; j++) {
    const k = (j * 4 + 1) % pontas;
    const rad = radial(k);
    raiz(o, pontoEm(k, 0.6, -1), [-1, rad[1] * 0.4, rad[2] * 0.4], entre(r, mr.comprimento), entre(r, mr.raio), {
      queda: 0.2, ponta: 'quebrada', cor: [RAIZ, RAIZ_CLARA], r,
    });
  }
  for (let j = 0; j < 6; j++) {
    const k = Math.floor(r() * pontas);
    const t = j < 3 ? 0.3 + 0.5 * r() : 0.96;
    const tam = 0.07 + 0.07 * r();
    torrao(o, soma(pontoEm(k, t, -1), mul(normalEm(k, t, -1), tam * 0.35)), tam, r);
  }
}

export const RAIZ = '#5a4130';
const RAIZ_CLARA = '#86694c';

const PONTAS_TORRAO = 5;
/** Torrão: um bolo de terra torto e redondo, mais claro em cima. */
export function torrao(o: Oficina, c: V3, tam: number, r: () => number): void {
  const giro = r() * TAU, estica = Array.from({ length: PONTAS_TORRAO }, () => 0.8 + 0.35 * r());
  const em = (k: number, raio: number, y: number): V3 => {
    const q = k % PONTAS_TORRAO, a = giro + (TAU * q) / PONTAS_TORRAO, d = tam * raio * estica[q];
    return [Math.cos(a) * d, y * tam, Math.sin(a) * d];
  };
  const cima: V3 = [0, 0.62 * tam, 0], baixo: V3 = [0, -0.55 * tam, 0];
  const face = (a: V3, b: V3, d: V3, cores: [string, string, string]): void =>
    o.tri(soma(c, a), soma(c, b), soma(c, d), cores, [unit(a), unit(b), unit(d)], unit(soma(soma(a, b), d)));
  for (let k = 0; k < PONTAS_TORRAO; k++) {
    const a = em(k, 0.68, 0.42), b = em(k + 1, 0.68, 0.42), d = em(k, 0.95, -0.15), e = em(k + 1, 0.95, -0.15);
    face(a, b, cima, [TERRA_CLARA, TERRA_CLARA, TERRA_CLARA]);
    face(a, d, e, [TERRA_CLARA, TERRA, TERRA]);
    face(a, e, b, [TERRA_CLARA, TERRA, TERRA_CLARA]);
    face(d, e, baixo, [TERRA, TERRA, TERRA]);
  }
}

/** A boca de um tronco oco: o aro de madeira e a parede de dentro, escura. */
export function bocaOca(o: Oficina, fim: V3[], cf: V3, eixo: V3, casca: string, fundura = 0.45): void {
  const lados = fim.length;
  const dentro = fim.map((p) => soma(cf, mul(sub(p, cf), 0.62)));
  const fundo = dentro.map((p) => soma(p, mul(eixo, -fundura)));
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fim[k], dentro[k], dentro[q], [casca, MIOLO, MIOLO], [eixo, eixo, eixo], eixo);
    o.tri(fim[k], dentro[q], fim[q], [casca, MIOLO, casca], [eixo, eixo, eixo], eixo);
    const nk = unit(sub(cf, dentro[k])), nq = unit(sub(cf, dentro[q]));
    const para = unit(soma(nk, nq));
    o.tri(dentro[k], fundo[k], fundo[q], [MIOLO, OCO, OCO], [nk, nk, nq], para);
    o.tri(dentro[k], fundo[q], dentro[q], [MIOLO, OCO, MIOLO], [nk, nq, nq], para);
  }
  const cFundo = soma(cf, mul(eixo, -fundura));
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fundo[k], cFundo, fundo[q], [OCO, OCO, OCO], [eixo, eixo, eixo], eixo);
  }
}

/** 3 — partido em dois, o pedaço de trás oco (a madeira podre aparece). */
function caidoPartido(): MalhaCaido {
  const r = sorteio(0x7c1d03);
  const o = new Oficina();
  const lados = 8;
  // Pedaço 1: da raiz até a quebra, oco na ponta.
  const p1 = eixoDeitado(2.1, (t) => 0.17 + (0.16 - 0.17) * t, 3, r);
  const a1 = tubo(o, { centros: p1.centros, raios: p1.raios, lados, cor: corCasca(lados, 0.4) });
  tampaCortada(o, a1[0], p1.centros[0], [-1, 0, 0]);
  bocaOca(o, a1[a1.length - 1], p1.centros[p1.centros.length - 1], [1, 0, 0], CASCA);
  // Pedaço 2: a copa da árvore, um pouco virado e deslocado.
  const p2 = eixoDeitado(1.7, (t) => 0.15 + (0.09 - 0.15) * t, 3, r, 0);
  const giro = 0.22, dz = 0.18, x0 = 2.3;
  const roda = (p: V3): V3 => [x0 + p[0] * Math.cos(giro) - p[2] * Math.sin(giro), p[1], dz + p[0] * Math.sin(giro) + p[2] * Math.cos(giro)];
  const centros2 = p2.centros.map(roda);
  const a2 = tubo(o, { centros: centros2, raios: p2.raios, lados, cor: corCasca(lados, 0.4) });
  const d2 = unit(sub(centros2[1], centros2[0]));
  pontaQuebrada(o, a2[0], centros2[0], mul(d2, -1), r, 0.15);
  pontaQuebrada(o, a2[a2.length - 1], centros2[centros2.length - 1], d2, r, 0.1);
  musgo(o, p1.centros, p1.raios, r, 6);
  musgo(o, centros2, p2.raios, r, 3);
  return o.malha();
}

/** Galho seco no chão: haste com 2–4 ramos, deitado (y ≈ raio). */
function galhoCaido(variante: number): MalhaCaido {
  const r = sorteio(0x6a1e0 + variante * 7919);
  const o = new Oficina();
  const L = [1.5, 1.1, 0.8][variante % 3];
  const r0 = [0.035, 0.028, 0.022][variante % 3];
  const segs = 3;
  const centros: V3[] = [];
  const raios: number[] = [];
  const fase = r() * TAU;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const rr = r0 * (1 - 0.6 * t);
    centros.push([L * t, rr, Math.sin(fase + t * 4) * 0.06 * t]);
    raios.push(rr);
  }
  const aneis = tubo(o, { centros, raios, lados: 5, cor: (s, k) => misturarHex(SECO, SECO_CLARO, 0.25 * s / segs + 0.3 * (0.5 + 0.5 * Math.cos((k / 5) * TAU))) });
  tampaCortada(o, aneis[0], centros[0], [-1, 0, 0]);
  const fim = aneis[segs], ponta = soma(centros[segs], [raios[segs] * 2, 0, 0]);
  for (let k = 0; k < 5; k++) {
    const q = (k + 1) % 5;
    o.tri(fim[k], fim[q], ponta, [SECO_CLARO, SECO_CLARO, CERNE], [[1, 0, 0], [1, 0, 0], [1, 0, 0]], [1, 0, 0]);
  }
  const ramos = 2 + Math.floor(r() * 3);
  for (let g = 0; g < ramos; g++) {
    const t = 0.2 + 0.65 * ((g + r() * 0.5) / ramos);
    const s = Math.min(segs - 1, Math.floor(t * segs)), f = t * segs - s;
    const c = soma(mul(centros[s], 1 - f), mul(centros[s + 1], f));
    const lado = g % 2 ? 1 : -1;
    const dir: V3 = [0.7, 0.12 + 0.2 * r(), lado * (0.5 + 0.5 * r())];
    galho(o, c, dir, L * (0.22 + 0.25 * r()), r0 * 0.45, 0.004, 4, SECO, SECO_CLARO, 1);
  }
  return o.malha();
}

/**
 * As versões com os nomes do asset (`Troncos_caidos_1..3`, `Galhos_caidos_0..2`)
 * e a recente (`Troncos_caidos_recente_0`). A copa deitada não tem malha
 * própria: é a copa em pé da espécie, deitada no jogo (`sim/copa_deitada`).
 */
export function malhasDeCaidos(): Record<string, MalhaCaido> {
  const out: Record<string, MalhaCaido> = {};
  const caidos = [caidoComGalhosR6, caidoArrancado, caidoPartido];
  for (let i = 0; i < VARIANTES_CAIDO; i++) out[`${PREFIXO_CAIDO}_${i + 1}`] = caidos[i]();
  for (let i = 0; i < VARIANTES_GALHO; i++) out[`${PREFIXO_GALHO}_${i}`] = galhoCaido(i);
  out[`${PREFIXO_RECENTE}_0`] = caidoRecente();
  return out;
}

/**
 * R6 — 1 antigo: o longo com os tocos de galho ganha, no pé, só os restos
 * curtos e grossos das raízes que partiram (sem torrão), em volta do corte.
 */
function caidoComGalhosR6(): MalhaCaido {
  const m = caidoComGalhos();
  const r = sorteio(0x7c1d11);
  const o = new Oficina();
  const c: V3 = [0, 0.15 * 0.92, 0];
  const mr = MEDIDA_RAIZ.resto;
  for (let k = 0; k < RAIZES_ANTIGA.restos + 1; k++) {
    const a = (k / (RAIZES_ANTIGA.restos + 1)) * TAU + 0.3;
    const radial: V3 = [0, Math.cos(a), Math.sin(a)];
    raiz(o, soma(c, mul(radial, 0.1)), [-0.5, radial[1], radial[2]], entre(r, mr.comprimento), entre(r, mr.raio), {
      queda: 0.15, chao: 0, ponta: 'quebrada', cor: [SECA, SECA_CLARA], r,
    });
  }
  const extra = o.malha();
  return { v: [...m.v, ...extra.v], c: [...m.c, ...extra.c], n: [...m.n, ...extra.n], tri: m.tri + extra.tri };
}
