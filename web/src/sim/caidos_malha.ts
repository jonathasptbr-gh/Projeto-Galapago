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

/** 2 — arrancado: o prato de raízes com terra em pé na ponta da raiz. */
function caidoArrancado(): MalhaCaido {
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

/** As versões com os nomes do asset (`Troncos_caidos_1..3`, `Galhos_caidos_0..2`). */
export function malhasDeCaidos(): Record<string, MalhaCaido> {
  const out: Record<string, MalhaCaido> = {};
  const caidos = [caidoComGalhos, caidoArrancado, caidoPartido];
  for (let i = 0; i < VARIANTES_CAIDO; i++) out[`${PREFIXO_CAIDO}_${i + 1}`] = caidos[i]();
  for (let i = 0; i < VARIANTES_GALHO; i++) out[`${PREFIXO_GALHO}_${i}`] = galhoCaido(i);
  return out;
}
