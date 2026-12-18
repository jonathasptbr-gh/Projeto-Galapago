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
/** Comprimento (u, em +X) de cada tronco caído na escala 1, a malha antiga inclusa. */
export const COMPRIMENTO_CAIDO: Readonly<Record<string, number>> = {
  Troncos_caidos: 3.7,
  Troncos_caidos_1: 5.2,
  Troncos_caidos_2: 4.3,
  Troncos_caidos_3: 4.0,
  // R6: a recente, com as pernadas abertas na ponta.
  Troncos_caidos_recente_0: 5.4,
};

type V3 = [number, number, number];
const soma = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ponto = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const TAU = Math.PI * 2;

function sorteio(semente: number): () => number {
  let s = semente >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function misturar(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  const canal = (k: number): number => {
    const x = (ca >> k) & 255, y = (cb >> k) & 255;
    return Math.round(x + (y - x) * Math.min(1, Math.max(0, t)));
  };
  return `#${((canal(16) << 16) | (canal(8) << 8) | canal(0)).toString(16).padStart(6, '0')}`;
}

const CASCA = '#77492c';
const CASCA_ESCURA = '#4e2f1c';
const CERNE = '#d3a875';
const ANEL = '#9c6e45';
const MIOLO = '#bb8f5d';
const OCO = '#2e1d12';
const MUSGO = '#5c9a3a';
const MUSGO_CLARO = '#8cc24f';
const SECO = '#6b5543';
const SECO_CLARO = '#9a8370';
const TERRA = '#4a3626';
const TERRA_CLARA = '#6e5238';

class Oficina {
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
function tubo(o: Oficina, t: Tubo): V3[][] {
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

/** Ponta quebrada: lascas em dente, mais claras (madeira exposta). */
function pontaQuebrada(o: Oficina, anel: V3[], centro: V3, eixo: V3, r: () => number, alcance: number): void {
  const k = anel.length;
  const picos = anel.map((p) => soma(soma(centro, mul(sub(p, centro), 0.4 + 0.3 * r())), mul(eixo, alcance * (0.3 + 0.9 * r()))));
  for (let i = 0; i < k; i++) {
    const q = (i + 1) % k;
    const fora = unit(soma(sub(anel[i], centro), mul(eixo, 0.6)));
    o.tri(anel[i], picos[i], anel[q], [CASCA, CERNE, CASCA], [fora, eixo, fora], fora);
    o.tri(anel[q], picos[i], picos[q], [CASCA, CERNE, MIOLO], [fora, eixo, eixo], fora);
    o.tri(picos[i], centro, picos[q], [CERNE, ANEL, CERNE], [eixo, eixo, eixo], eixo);
  }
}

/** Tufos de musgo no alto da casca (três triângulos por tufo). */
function musgo(o: Oficina, centros: V3[], raios: number[], r: () => number, n: number): void {
  for (let m = 0; m < n; m++) {
    const s = Math.min(centros.length - 2, Math.floor(r() * (centros.length - 1)));
    const t = r();
    const c0 = soma(mul(centros[s], 1 - t), mul(centros[s + 1], t));
    const raio = raios[s] * (1 - t) + raios[s + 1] * t;
    const a = (r() - 0.5) * 1.6;
    const tan = unit(sub(centros[s + 1], centros[s]));
    const [u, w] = base(tan);
    const nrm = unit(soma(mul(u, Math.cos(a)), mul(w, Math.sin(a))));
    const c = soma(c0, mul(nrm, raio * 1.03 + 0.01));
    const tx = tan, ty = cruz(nrm, tx);
    const tam = 0.06 + 0.08 * r();
    for (let p = 0; p < 3; p++) {
      const giro = r() * TAU;
      const q = [0, 1, 2].map((i) => {
        const ang = giro + (TAU * i) / 3;
        return soma(soma(c, mul(tx, Math.cos(ang) * tam * 1.3)), mul(ty, Math.sin(ang) * tam));
      }) as [V3, V3, V3];
      const nn = unit(soma(nrm, [0, 0.3, 0]));
      o.tri(q[0], q[1], q[2], [MUSGO, misturar(MUSGO, MUSGO_CLARO, 0.6), MUSGO_CLARO], [nn, nn, nn], nrm);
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
  return misturar(misturar(CASCA_ESCURA, CASCA, 1 - escura * (1 - cima)), '#a07656', 0.12 * cima + 0.05 * Math.sin(s * 2.1 + k));
};

/** Galho saindo de `de` na direção `dir`: tubo afinando, ponta fechada. */
function galho(o: Oficina, de: V3, dir: V3, comprimento: number, r0: number, r1: number, lados: number, cor: string, corPonta: string, segs = 2): void {
  const d = unit(dir);
  const centros: V3[] = [];
  const raios: number[] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    centros.push(soma(de, mul(d, comprimento * t)));
    raios.push(r0 + (r1 - r0) * t);
  }
  const aneis = tubo(o, { centros, raios, lados, cor: (s) => misturar(cor, corPonta, s / segs) });
  const fim = aneis[aneis.length - 1];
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
      longo ? 1.25 : 0.22 + 0.25 * r(), rr * 0.4, longo ? 0.015 : rr * 0.28, 5, CASCA, longo ? SECO : CERNE, longo ? 3 : 1);
  }
  musgo(o, centros, raios, r, 6);
  return o.malha();
}

/** 2 — arrancado: o prato de raízes com terra em pé na ponta da raiz (o desenho de antes do R6). */
function caidoArrancadoAntes(): MalhaCaido {
  const r = sorteio(0x7c1d02);
  const o = new Oficina();
  const L = 4.2, lados = 8;
  const raio = (t: number): number => 0.18 + (0.1 - 0.18) * t;
  const { centros, raios } = eixoDeitado(L, raio, 5, r, 0.12);
  const aneis = tubo(o, { centros, raios, lados, cor: corCasca(lados) });
  pontaQuebrada(o, aneis[aneis.length - 1], centros[centros.length - 1], [1, 0, 0], r, 0.18);
  pratoDeRaizes(o, [0, 0.36, centros[0][2]], r);
  musgo(o, centros, raios, r, 3);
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

const SECA = '#6e5f50';
const SECA_CLARA = '#a39280';

/**
 * R6: uma raiz com o caminho que a gravidade dá — sai de `de` em `dir`, cai
 * `queda` × o comprimento (em t²) e, se `chao` vier, não desce dele (corre
 * rente ao chão, meio enterrada). Afina de `r0` a `r1`; `ponta` fina (cone) ou
 * quebrada (o resto grosso, madeira clara à mostra).
 */
function raiz(o: Oficina, de: V3, dir: V3, comp: number, r0: number, r1: number, opc: {
  segs: number; lados: number; queda: number; chao?: number; ponta: 'fina' | 'quebrada'; cor: [string, string]; r: () => number;
}): void {
  const d = unit(dir);
  const [u, w] = base(d);
  const fase = opc.r() * TAU, amp = comp * 0.06;
  const centros: V3[] = [];
  const raios: number[] = [];
  for (let s = 0; s <= opc.segs; s++) {
    const t = s / opc.segs;
    const rr = r0 + (r1 - r0) * Math.pow(t, 0.7);
    let p = soma(soma(de, mul(d, comp * t)), [0, -opc.queda * comp * t * t, 0]);
    p = soma(p, mul(soma(mul(u, Math.sin(fase + t * 5) * 0.4), mul(w, Math.sin(fase * 1.7 + t * 4))), amp * t));
    if (opc.chao !== undefined) p[1] = Math.max(p[1], opc.chao + rr * 0.4);
    centros.push(p);
    raios.push(rr);
  }
  const aneis = tubo(o, { centros, raios, lados: opc.lados, cor: (s) => misturar(opc.cor[0], opc.cor[1], s / opc.segs) });
  const fim = aneis[opc.segs];
  const dFim = unit(sub(centros[opc.segs], centros[opc.segs - 1]));
  if (opc.ponta === 'quebrada') {
    // O resto: a quebra curta e clara (toco, não espinho).
    pontaQuebrada(o, fim, centros[opc.segs], dFim, opc.r, r1 * 0.35);
    return;
  }
  const ponta = soma(centros[opc.segs], mul(dFim, Math.max(r1 * 3, 0.03)));
  for (let k = 0; k < opc.lados; k++) {
    const q = (k + 1) % opc.lados;
    o.tri(fim[k], fim[q], ponta, [opc.cor[1], opc.cor[1], opc.cor[1]], [dFim, dFim, dFim], dFim);
  }
}

const entre = (r: () => number, [a, b]: readonly [number, number]): number => a + (b - a) * r();

/**
 * R6 — a raizeira sem torrão (antiga): do pé do tronco (`anel` na ponta da
 * raiz, centro `c`, raio `rt`) saem as inteiras, longas e numerosas, para
 * trás e para os lados (as de baixo correm rente ao chão; as de cima ficam
 * no ar, secas), e os restos curtos e grossos das que partiram.
 */
function raizeiraNua(o: Oficina, anel: V3[], c: V3, rt: number, r: () => number, n: { inteiras: number; restos: number }): void {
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
      raiz(o, de, [-0.6 - 0.3 * r(), radial[1] * 0.8, radial[2] * 0.8], entre(r, m.comprimento), entre(r, m.raio), 0, {
        segs: 1, lados: 5, queda: 0.15, chao: 0, ponta: 'quebrada', cor: [SECA, SECA_CLARA], r,
      });
    } else {
      const m = MEDIDA_RAIZ.inteira;
      raiz(o, de, [-0.3 - 0.25 * r(), radial[1] * 1.2, radial[2] * 1.2], entre(r, m.comprimento), entre(r, m.raio), 0.006, {
        segs: 3, lados: 4, queda: 0.35, chao: 0, ponta: 'fina', cor: [SECA, SECA_CLARA], r,
      });
    }
  }
}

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
/** R6: as formas da copa deitada (a árvore que caiu: folhosa, salgueiro ou conífera). */
export const FORMAS_COPA_CAIDA = ['folhosa', 'salgueiro', 'conifera'] as const;
export type FormaCopaCaida = (typeof FORMAS_COPA_CAIDA)[number];
export const PREFIXO_RECENTE = 'Troncos_caidos_recente';
export const PREFIXO_COPA_CAIDA = 'Copas_caidas';
/** Medida da copa deitada (escala 1): meia extensão ao longo do tronco e de lado, e a altura. */
export const COPA_CAIDA = { meioComprimento: 1.75, meiaLargura: 1.45, altura: 1.1 } as const;
/**
 * B49: a altura (u) do topo do tapete de capim. A folhagem da copa deitada
 * fica acima disto — na 0.1.122 ela nascia a 0,05–0,6 u, enterrada no capim,
 * e no jogo lia como uma mancha escura, sem folhas. Só as folhas rentes ao
 * chão (as que a passagem empurra) ficam abaixo.
 */
export const TOPO_DO_CAPIM = 0.4;

/** RT2: quanto o eixo do tronco recente sobe (u, escala 1) em t (0 no pé, 1 na ponta). */
export function ergueRecente(t: number): number {
  return RECENTE.ergue[0] + (RECENTE.ergue[1] - RECENTE.ergue[0]) * t;
}

/**
 * R6 — recente: a árvore viva que acabou de cair, deitada rente ao chão. O
 * tronco ainda tem a casca fresca (sem musgo), as pernadas abertas onde a
 * copa deitada assenta (`Copas_caidas_*`, outra malha, mesma instância) e, na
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
    if (lado > 0) return t > 0.35 ? misturar(VERDE_TORRAO, VERDE_TORRAO_CLARO, f) : misturar(TERRA_CLARA, VERDE_TORRAO, f);
    if (k % 2 === 0 && t > 0.25) return misturar(RAIZ, RAIZ_CLARA, 0.4 * t);
    return misturar(TERRA, '#8a6a48', f);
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
    raiz(o, de, dir, entre(r, m.comprimento), entre(r, m.raio), 0.006, {
      segs: 3, lados: 4, queda: 0.5, chao: 0, ponta: 'fina', cor: [RAIZ, RAIZ_CLARA], r,
    });
  }
  const mr = MEDIDA_RAIZ.resto;
  for (let j = 0; j < RAIZES_RECENTE.restos; j++) {
    const k = (j * 4 + 1) % pontas;
    const rad = radial(k);
    raiz(o, pontoEm(k, 0.6, -1), [-1, rad[1] * 0.4, rad[2] * 0.4], entre(r, mr.comprimento), entre(r, mr.raio), 0, {
      segs: 1, lados: 5, queda: 0.2, ponta: 'quebrada', cor: [RAIZ, RAIZ_CLARA], r,
    });
  }
  for (let j = 0; j < 6; j++) {
    const k = Math.floor(r() * pontas);
    const t = j < 3 ? 0.3 + 0.5 * r() : 0.96;
    const tam = 0.07 + 0.07 * r();
    torrao(o, soma(pontoEm(k, t, -1), mul(normalEm(k, t, -1), tam * 0.35)), tam, r);
  }
}

/** Cartão de folha (losango, 2 triângulos) em `c`, comprido em `a`, largo em `b`. */
function cartao(o: Oficina, c: V3, a: V3, b: V3, comp: number, larg: number, cores: [string, string], n: V3): void {
  const p0 = soma(c, mul(a, -comp * 0.5)), p1 = soma(c, mul(b, larg * 0.5));
  const p2 = soma(c, mul(a, comp * 0.5)), p3 = soma(c, mul(b, -larg * 0.5));
  o.tri(p0, p1, p2, [cores[0], cores[1], cores[1]], [n, n, n], n);
  o.tri(p0, p2, p3, [cores[0], cores[1], cores[0]], [n, n, n], n);
}

/** Cor de folha "mais fraca" (R6): a do vivo puxada para o palha e o cinza. */
function corFraca(verde: string, r: () => number): string {
  return misturar(verde, '#a7a27a', 0.28 + 0.2 * r());
}

/**
 * R6 — a copa deitada simplificada (`Copas_caidas_<forma>`): origem no chão
 * sob o centro da copa, +X para longe da raiz (o mesmo giro do tronco).
 * Poucos cartões, cor mais fraca, a forma que a gravidade dá a cada árvore:
 * a folhosa achata em tufos baixos, mais altos sobre as pernadas; o salgueiro
 * perde as cortinas penduradas, que agora escorrem pelo chão em leque; a
 * conífera é a flecha deitada, os ramos de baixo esmagados rente ao chão e
 * os de cima em pé. Há folhas rentes ao chão em todas: são as que a
 * passagem do animal empurra (`flora_vento`, forma `copa_caida`).
 */
function copaCaida(forma: FormaCopaCaida): MalhaCaido {
  const r = sorteio(0x7c1d20 + FORMAS_COPA_CAIDA.indexOf(forma) * 131);
  const o = new Oficina();
  const { meioComprimento: X, meiaLargura: Z } = COPA_CAIDA;
  if (forma === 'folhosa') {
    const verdes = ['#7fa858', '#8cb262', '#99b96a'];
    for (let t = 0; t < 16; t++) {
      const cx = (r() * 2 - 1) * X * 0.8, cz = (r() * 2 - 1) * Z * 0.75;
      // Mais alto sobre o eixo (as pernadas), baixo nas beiras: a gravidade.
      // B49: o tufo mais baixo fica acima do capim.
      const cy = TOPO_DO_CAPIM + 0.12 + 0.42 * (1 - Math.abs(cz) / Z) * (0.6 + 0.4 * r());
      const raioTufo = 0.3 + 0.12 * r();
      const verde = verdes[t % 3];
      for (let k = 0; k < 7; k++) {
        const th = r() * TAU, ph = (r() - 0.5) * 1.2;
        const dir: V3 = [Math.cos(th) * Math.cos(ph), Math.sin(ph) * 0.55, Math.sin(th) * Math.cos(ph)];
        const c = soma([cx, cy, cz], mul(dir, raioTufo * (0.4 + 0.6 * r())));
        c[1] = Math.max(c[1], 0.05);
        const a = unit([Math.cos(th + 1.3), (r() - 0.5) * 0.5, Math.sin(th + 1.3)]);
        const b = unit(cruz(a, unit(soma(dir, [0, 0.8, 0]))));
        c[1] = Math.max(c[1], TOPO_DO_CAPIM);
        cartao(o, c, a, b, 0.42 + 0.14 * r(), 0.3 + 0.08 * r(), [corFraca(verde, r), corFraca(verdes[(t + 1) % 3], r)], unit(soma(dir, [0, 0.7, 0])));
      }
    }
    // Folhas rentes ao chão na beira da copa.
    for (let k = 0; k < 10; k++) {
      const th = (k / 10) * TAU + r() * 0.4;
      const c: V3 = [Math.cos(th) * X * (0.8 + 0.2 * r()), 0.04 + 0.04 * r(), Math.sin(th) * Z * (0.8 + 0.2 * r())];
      const a = unit([Math.cos(th), 0.05, Math.sin(th)]);
      cartao(o, c, a, unit(cruz([0, 1, 0], a)), 0.55, 0.4, [corFraca(verdes[k % 3], r), corFraca(verdes[(k + 2) % 3], r)], unit([Math.cos(th) * 0.4, 1, Math.sin(th) * 0.4]));
    }
  } else if (forma === 'salgueiro') {
    const amarelos = ['#93ad55', '#a5bd63', '#86a04c'];
    // As cortinas: fitas que saem das pontas das pernadas e escorrem no chão, em leque.
    for (let k = 0; k < 18; k++) {
      const phi = ((k / 17) * 2 - 1) * 1.9 + (r() - 0.5) * 0.2;
      const dir: V3 = [Math.cos(phi), 0, Math.sin(phi)];
      const lado = unit(cruz([0, 1, 0], dir));
      // B49: as fitas saem acima do capim e escorrem devagar até o chão.
      const de: V3 = [-X * 0.45 + r() * X * 0.6, TOPO_DO_CAPIM + 0.35 + 0.15 * r(), (r() - 0.5) * 0.7];
      const comp = 1.3 + 0.8 * r();
      const segs = 5;
      const pts: V3[] = [];
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const y = 0.03 + (de[1] - 0.03) * Math.max(0, 1 - t) + 0.025 * Math.sin(t * 9 + k);
        pts.push([de[0] + dir[0] * comp * t + lado[0] * Math.sin(t * 4 + k) * 0.12, y, de[2] + dir[2] * comp * t + lado[2] * Math.sin(t * 4 + k) * 0.12]);
      }
      const cor0 = corFraca(amarelos[k % 3], r), cor1 = corFraca(amarelos[(k + 1) % 3], r);
      for (let s = 0; s < segs; s++) {
        const w0 = 0.16 * (1 - 0.5 * (s / segs)), w1 = 0.16 * (1 - 0.5 * ((s + 1) / segs));
        const a0 = soma(pts[s], mul(lado, w0)), b0 = soma(pts[s], mul(lado, -w0));
        const a1 = soma(pts[s + 1], mul(lado, w1)), b1 = soma(pts[s + 1], mul(lado, -w1));
        const n: V3 = unit([dir[0] * 0.2, 1, dir[2] * 0.2]);
        o.tri(a0, a1, b1, [cor0, cor1, cor1], [n, n, n], n);
        o.tri(a0, b1, b0, [cor0, cor1, cor0], [n, n, n], n);
      }
    }
    // O miolo da copa (os raminhos de cima, ainda erguidos).
    for (let k = 0; k < 12; k++) {
      const c: V3 = [(r() - 0.5) * X, TOPO_DO_CAPIM + 0.15 + 0.3 * r(), (r() - 0.5) * Z * 0.6];
      const th = r() * TAU;
      const a = unit([Math.cos(th), 0.4, Math.sin(th)]);
      cartao(o, c, a, unit(cruz([0, 1, 0], a)), 0.45, 0.22, [corFraca(amarelos[k % 3], r), corFraca(amarelos[(k + 1) % 3], r)], [0, 1, 0]);
    }
  } else {
    const verdes = ['#5a7d4c', '#668a55', '#73955e'];
    // A flecha deitada em +X: verticilos de ramos; os de baixo esmagados no chão.
    const verticilos = 8;
    for (let v = 0; v < verticilos; v++) {
      const t = v / (verticilos - 1);
      const x = -X * 0.95 + t * X * 1.9;
      // B49: o eixo da flecha acima do capim; os ramos de baixo descem até o chão.
      const cy = TOPO_DO_CAPIM + 0.05 + 0.2 * (1 - t);
      const compRamo = 1.05 * (1 - t) + 0.3;
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * TAU + v * 0.5;
        let dir: V3 = [0.35, Math.cos(a0), Math.sin(a0)];
        // Gravidade: o ramo de baixo deita no chão; o de cima fica meio erguido.
        if (dir[1] < 0) dir = [dir[0], -0.6, Math.sign(dir[2] || 1) * 1];
        else dir = [dir[0], dir[1] * 0.3, dir[2]];
        const erguido = dir[1] > 0.1, deitado = dir[1] < 0;
        dir = unit(dir);
        const comp = erguido ? compRamo * 0.6 : compRamo;
        const c = soma([x, cy, 0], mul(dir, comp * 0.5));
        c[1] = Math.max(c[1], 0.04);
        const b = unit(cruz(dir, [1, 0, 0]));
        const n = unit(soma(mul(deitado ? [dir[0], 0, dir[2]] : dir, 0.5), [0, 1, 0]));
        cartao(o, c, dir, Math.hypot(b[0], b[1], b[2]) > 0.1 ? b : [1, 0, 0], comp, 0.26, [corFraca(verdes[k % 3], r), corFraca(verdes[(k + 1) % 3], r)], n);
      }
    }
  }
  return o.malha();
}

const RAIZ = '#5a4130';
const RAIZ_CLARA = '#86694c';

/**
 * B21 (L10): o prato de raízes em 3D — um bolo de terra e raiz em pé (plano
 * YZ, frente em −X), grosso no meio (~0,45 u) e fino na borda (~0,1 u), com a
 * frente abaulada e o verso onde o tronco entra; raízes com espessura saem da
 * borda e da frente e se curvam para o chão, e torrões de terra ficam presos.
 * A metade de baixo fica sob o chão (o tronco deita com a casca em y = 0).
 */
function pratoDeRaizes(o: Oficina, c0: V3, r: () => number): void {
  const pontas = 12, R = 0.55, ACHATA = 0.85;
  const ang: number[] = [], raioBorda: number[] = [];
  for (let k = 0; k < pontas; k++) {
    ang.push((k / pontas) * TAU);
    raioBorda.push(R * (0.8 + 0.3 * r()));
  }
  // Superfície: `t` 0 no centro, 1 na borda; `lado` −1 a frente, +1 o verso.
  const espessura = (t: number, lado: number): number => (lado < 0 ? 0.24 : 0.14) * (1 - t * t) + 0.05;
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
  // Raiz grossa (veio) a cada três pontas; o resto terra clara e escura.
  const corEm = (k: number, t: number, lado: number): string => {
    if (k % 3 === 0 && t > 0.2) return misturar(RAIZ, RAIZ_CLARA, 0.3 * t);
    const h = Math.sin(k * 12.9898 + t * 78.233 + lado * 3.1) * 43758.5453;
    return misturar(TERRA, TERRA_CLARA, (h - Math.floor(h)) * (lado < 0 ? 0.9 : 0.5));
  };
  for (const lado of [-1, 1]) {
    const ts = lado < 0 ? [0, 0.45, 0.8, 1] : [0, 0.6, 1];
    const fora: V3 = [lado, 0, 0];
    for (let k = 0; k < pontas; k++) {
      const q = k + 1;
      // Leque do centro.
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
  // A borda: a faixa que liga a frente ao verso (a espessura que se vê de lado).
  const radial = (k: number): V3 => unit([0, Math.sin(ang[k % pontas]) * ACHATA, Math.cos(ang[k % pontas])]);
  for (let k = 0; k < pontas; k++) {
    const q = k + 1;
    const a = pontoEm(k, 1, -1), b = pontoEm(k, 1, 1), c = pontoEm(q, 1, 1), d = pontoEm(q, 1, -1);
    const nk = radial(k), nq = radial(q);
    const f = unit(soma(nk, nq));
    o.tri(a, b, c, [TERRA, RAIZ, RAIZ], [nk, nk, nq], f);
    o.tri(a, c, d, [TERRA, RAIZ, TERRA], [nk, nq, nq], f);
  }
  // Raízes: da borda para fora e da frente para a frente, curvando para o chão.
  for (let k = 0; k < pontas; k += 2) {
    const de = soma(pontoEm(k, 0.95, -1), [0.03, 0, 0]);
    const rad = radial(k);
    const dir: V3 = [-0.2 - 0.3 * r(), rad[1], rad[2]];
    raizCurva(o, de, dir, 0.3 + 0.25 * r(), 0.05 + 0.02 * r(), 0.008);
  }
  for (let m = 0; m < 4; m++) {
    const k = (m * 3 + 1) % pontas;
    const de = pontoEm(k, 0.5, -1);
    const rad = radial(k);
    const dir: V3 = [-1, rad[1] * 0.6, rad[2] * 0.6];
    raizCurva(o, de, dir, 0.25 + 0.2 * r(), 0.04 + 0.015 * r(), 0.007);
  }
  // Torrões de terra presos na frente e na borda de baixo.
  for (let m = 0; m < 5; m++) {
    const k = Math.floor(r() * pontas);
    const t = m < 3 ? 0.3 + 0.5 * r() : 0.95;
    const p = pontoEm(k, t, -1);
    const tam = 0.06 + 0.06 * r();
    torrao(o, soma(p, mul(normalEm(k, t, -1), tam * 0.35)), tam, r);
  }
}

/** Raiz que sai de `de` em `dir` e se curva para baixo; afina até `r1`. */
function raizCurva(o: Oficina, de: V3, dir: V3, comprimento: number, r0: number, r1: number): void {
  const segs = 2, lados = 4;
  const d = unit(dir);
  const centros: V3[] = [];
  const raios: number[] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    centros.push(soma(soma(de, mul(d, comprimento * t)), [0, -0.35 * comprimento * t * t, 0]));
    raios.push(r0 + (r1 - r0) * t);
  }
  const aneis = tubo(o, { centros, raios, lados, cor: (s) => misturar(RAIZ, RAIZ_CLARA, s / segs) });
  const fim = aneis[segs];
  const dFim = unit(sub(centros[segs], centros[segs - 1]));
  const ponta = soma(centros[segs], mul(dFim, r1 * 3));
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fim[k], fim[q], ponta, [RAIZ_CLARA, RAIZ_CLARA, RAIZ_CLARA], [dFim, dFim, dFim], dFim);
  }
}

/** Torrão: pirâmide dupla torta de terra (6 triângulos), normal para fora. */
function torrao(o: Oficina, c: V3, tam: number, r: () => number): void {
  const giro = r() * TAU;
  const anel: V3[] = [0, 1, 2].map((i) => {
    const a = giro + (TAU * i) / 3;
    return soma(c, [Math.cos(a) * tam * (0.8 + 0.4 * r()), (r() - 0.5) * tam * 0.4, Math.sin(a) * tam * (0.8 + 0.4 * r())]);
  });
  const cima = soma(c, [(r() - 0.5) * tam * 0.3, tam * 0.75, (r() - 0.5) * tam * 0.3]);
  const baixo = soma(c, [0, -tam * 0.6, 0]);
  for (let i = 0; i < 3; i++) {
    const q = (i + 1) % 3;
    const meio = mul(soma(anel[i], anel[q]), 0.5);
    const ns = unit(sub(meio, c));
    const nc = unit(soma(ns, [0, 0.8, 0])), nb = unit(soma(ns, [0, -0.8, 0]));
    o.tri(anel[i], anel[q], cima, [TERRA_CLARA, TERRA, TERRA_CLARA], [ns, ns, [0, 1, 0]], nc);
    o.tri(anel[q], anel[i], baixo, [TERRA, TERRA, TERRA], [ns, ns, [0, -1, 0]], nb);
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
  const fim = a1[a1.length - 1], cf = p1.centros[p1.centros.length - 1];
  // A boca do oco: aro de madeira e a parede de dentro, escura.
  const dentro = fim.map((p) => soma(cf, mul(sub(p, cf), 0.62)));
  const fundo = dentro.map((p) => soma(p, [-0.45, 0, 0]));
  const eixo: V3 = [1, 0, 0];
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fim[k], dentro[k], dentro[q], [CASCA, MIOLO, MIOLO], [eixo, eixo, eixo], eixo);
    o.tri(fim[k], dentro[q], fim[q], [CASCA, MIOLO, CASCA], [eixo, eixo, eixo], eixo);
    const nk = unit(sub(cf, dentro[k])), nq = unit(sub(cf, dentro[q]));
    const para = unit(soma(nk, nq));
    o.tri(dentro[k], fundo[k], fundo[q], [MIOLO, OCO, OCO], [nk, nk, nq], para);
    o.tri(dentro[k], fundo[q], dentro[q], [MIOLO, OCO, MIOLO], [nk, nq, nq], para);
  }
  const cFundo = soma(cf, [-0.45, 0, 0]);
  for (let k = 0; k < lados; k++) {
    const q = (k + 1) % lados;
    o.tri(fundo[k], cFundo, fundo[q], [OCO, OCO, OCO], [eixo, eixo, eixo], eixo);
  }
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
  const aneis = tubo(o, { centros, raios, lados: 5, cor: (s, k) => misturar(SECO, SECO_CLARO, 0.25 * s / segs + 0.3 * (0.5 + 0.5 * Math.cos((k / 5) * TAU))) });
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
 * e, no R6, a recente (`Troncos_caidos_recente_0`) com as copas deitadas
 * (`Copas_caidas_<forma>`). `antes` (botão CAÍDAS: ANTIGAS) devolve o desenho
 * de antes do R6: o arrancado com o prato de raízes e nenhuma recente — o
 * plano, sem as malhas da recente, faz todas antigas.
 */
export function malhasDeCaidos(versao: 'r6' | 'antes' = 'r6'): Record<string, MalhaCaido> {
  const out: Record<string, MalhaCaido> = {};
  const r6 = versao === 'r6';
  const caidos = [r6 ? caidoComGalhosR6 : caidoComGalhos, r6 ? caidoArrancado : caidoArrancadoAntes, caidoPartido];
  for (let i = 0; i < VARIANTES_CAIDO; i++) out[`${PREFIXO_CAIDO}_${i + 1}`] = caidos[i]();
  for (let i = 0; i < VARIANTES_GALHO; i++) out[`${PREFIXO_GALHO}_${i}`] = galhoCaido(i);
  if (r6) {
    out[`${PREFIXO_RECENTE}_0`] = caidoRecente();
    for (const f of FORMAS_COPA_CAIDA) out[`${PREFIXO_COPA_CAIDA}_${f}`] = copaCaida(f);
  }
  return out;
}

/**
 * R6 — 1 antigo: o longo com os tocos de galho ganha, no pé, só os restos
 * curtos e grossos das raízes que partiram (sem torrão), no lugar do corte.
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
    raiz(o, soma(c, mul(radial, 0.1)), [-0.5, radial[1], radial[2]], entre(r, mr.comprimento), entre(r, mr.raio), 0, {
      segs: 1, lados: 5, queda: 0.15, chao: 0, ponta: 'quebrada', cor: [SECA, SECA_CLARA], r,
    });
  }
  const extra = o.malha();
  return { v: [...m.v, ...extra.v], c: [...m.c, ...extra.c], n: [...m.n, ...extra.n], tri: m.tri + extra.tri };
}
