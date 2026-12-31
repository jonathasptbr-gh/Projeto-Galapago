/**
 * AS FORMAS DO FUNDO VIVO: o tronco e o galho encharcados, a moita de alga e o tapete de lentilha-d'água, em moldes
 * simples que a peça por chunk (`sim/mapa/fundo_vivo`) repete, gira e junta numa malha só. Puro.
 *
 * O tronco e o galho deitam em +X com o eixo em y = 0 e o meio na origem. A alga é um leque de seis triângulos com o
 * meio erguido, e a lentilha, um cartão deitado: o recorte dos dois vem do desenho (`pixelsDoFundo`).
 */
import { Oficina, galho, pontaQuebrada, tubo } from './caidos_malha';
import { hexParaRgb01, misturarHex, paraLinear } from './cor';
import { sorteio } from './rng';
import { TAU } from './vec';
import type { V3 } from './v3';

/** Um molde: a posição, a normal, a cor linear e o lugar no desenho de cada vértice, e os triângulos por índice. */
export interface MoldeDoFundo { v: number[]; n: number[]; c: number[]; uv: number[]; i: number[] }

/** O tronco na escala 1 (u): meio comprimento e o raio no pé e na ponta. */
export const TRONCO_DO_FUNDO = { meio: 1.25, raio: 0.16, ponta: 0.1 } as const;
export const VARIANTES_TRONCO = 3;
export const VARIANTES_GALHO_DO_FUNDO = 2;

const CASCA = '#4a3726', CASCA_CLARA = '#7b6547', LIMO = '#6f7f36';

/** Lado (pontos) do desenho, em quatro quadros: a lentilha, a alga e, no resto, o cheio (o tronco e o galho). */
export const LADO_DO_DESENHO = 128;
const QUADRO = LADO_DO_DESENHO / 2;
/** Onde o tronco e o galho leem o desenho: no meio do cheio. */
const CHEIO: readonly [number, number] = [0.75, 0.75];

/** A malha solta da oficina, com cada vértice uma vez. */
function moldar(o: Oficina): MoldeDoFundo {
  const m: MoldeDoFundo = { v: [], n: [], c: [], uv: [], i: [] }, vistos = new Map<string, number>();
  for (let k = 0; k < o.c.length; k += 3) for (const e of [0, 2, 1]) {
    const a = k + e, p = o.v.slice(a * 3, a * 3 + 3), n = o.n.slice(a * 3, a * 3 + 3), chave = [...p, ...n, o.c[a]].join();
    let q = vistos.get(chave);
    if (q === undefined) {
      vistos.set(chave, q = m.v.length / 3);
      m.v.push(...p);
      m.n.push(...n);
      m.c.push(...hexParaRgb01(o.c[a]).map(paraLinear));
      m.uv.push(...CHEIO);
    }
    m.i.push(q);
  }
  return m;
}

function tronco(k: number): MoldeDoFundo {
  const r = sorteio(0x4c0d0 + k), o = new Oficina(), { meio, raio, ponta } = TRONCO_DO_FUNDO, lados = 6, segs = 3;
  const centros: V3[] = [], raios: number[] = [], torto = (r() - 0.5) * 0.3;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    centros.push([meio * (2 * t - 1), 0.03 * Math.sin(t * 7 + k), torto * 4 * t * (1 - t) - torto / 2]);
    raios.push(raio + (ponta - raio) * t);
  }
  const sulcos = Array.from({ length: lados }, () => 0.9 + 0.2 * r()), limo = Array.from({ length: (segs + 1) * lados }, r);
  // O limo toma o alto da casca, em manchas.
  const cor = (s: number, lado: number): string => {
    const cima = 0.5 + 0.5 * Math.cos((lado / lados) * TAU);
    return misturarHex(misturarHex(CASCA, CASCA_CLARA, cima), LIMO, cima * cima * (limo[s * lados + lado] > 0.45 ? 0.75 : 0.1));
  };
  const aneis = tubo(o, { centros, raios, lados, cor, sulcos });
  pontaQuebrada(o, aneis[0], centros[0], [-1, 0, 0], r, 0.1, CASCA);
  pontaQuebrada(o, aneis[segs], centros[segs], [1, 0, 0], r, 0.2, CASCA);
  for (let g = 0; g < 3; g++) {
    const t = 0.25 + 0.22 * g + 0.1 * r(), s = Math.min(segs - 1, Math.floor(t * segs)), f = t * segs - s;
    const de = centros[s].map((v, e) => v + (centros[s + 1][e] - v) * f) as V3, a = (g % 2 ? 1 : -1) * (0.5 + 0.8 * r());
    galho(o, de, [0.5 + 0.4 * r(), Math.cos(a), Math.sin(a)], g === k ? 0.75 : 0.3 + 0.15 * r(), 0.05, g === k ? 0.012 : 0.035, 4, CASCA, CASCA_CLARA, g === k ? 2 : 1);
  }
  return moldar(o);
}

function galhoSolto(k: number): MoldeDoFundo {
  const r = sorteio(0x4c0e0 + k), o = new Oficina(), lado = k ? 1 : -1;
  galho(o, [-0.6, 0, 0], [1, 0.04, 0.12 * lado], 1.25, 0.035, 0.01, 3, CASCA, CASCA_CLARA, 2);
  galho(o, [-0.2, 0.01, 0.05 * lado], [0.75, 0.3, -0.8 * lado], 0.45 + 0.2 * r(), 0.022, 0.006, 3, CASCA, CASCA_CLARA, 1);
  galho(o, [0.15, 0.02, 0.09 * lado], [0.8, 0.25, 0.8 * lado], 0.35 + 0.2 * r(), 0.018, 0.005, 3, CASCA, CASCA_CLARA, 1);
  return moldar(o);
}

/** A moita de alga: o meio erguido (y = 1) e a volta no chão, de raio 1. */
function alga(): MoldeDoFundo {
  const m: MoldeDoFundo = { v: [0, 1, 0], n: [0, 1, 0], c: [1, 1, 1], uv: [0.75, 0.25], i: [] };
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU, x = Math.cos(a), z = Math.sin(a);
    m.v.push(x, 0, z);
    m.n.push(x * 0.5, 0.87, z * 0.5);
    m.c.push(0.55, 0.55, 0.55);
    m.uv.push(0.75 + 0.245 * x, 0.25 + 0.245 * z);
    m.i.push(0, 1 + ((k + 1) % 6), 1 + k);
  }
  return m;
}

/** O tapete de lentilha: um cartão deitado de lado 2. */
const LENTILHA: MoldeDoFundo = {
  v: [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], n: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], c: Array<number>(12).fill(1),
  uv: [0.005, 0.005, 0.495, 0.005, 0.495, 0.495, 0.005, 0.495], i: [0, 2, 1, 0, 3, 2],
};

export const MOLDES_DO_FUNDO = {
  tronco: Array.from({ length: VARIANTES_TRONCO }, (_, k) => tronco(k)),
  galho: Array.from({ length: VARIANTES_GALHO_DO_FUNDO }, (_, k) => galhoSolto(k)),
  alga: [alga()],
  lentilha: [LENTILHA],
};
export type FormaDoFundo = keyof typeof MOLDES_DO_FUNDO;

/** O desenho das folhas miúdas e da alga: o tom em cinza e o recorte no alfa. */
export function pixelsDoFundo(): Uint8Array<ArrayBuffer> {
  const L = LADO_DO_DESENHO, px = new Uint8Array(L * L * 4).fill(255), r = sorteio(0x4c0f0);
  const poe = (x: number, z: number, tom: number, alfa: number): void => {
    const o = (z * L + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = Math.round(255 * Math.min(1, tom));
    px[o + 3] = alfa;
  };
  // As folhinhas, em seis grumos de contorno solto: cada uma cobre a de baixo.
  for (let z = 0; z < QUADRO; z++) for (let x = 0; x < QUADRO; x++) poe(x, z, 0.75, 0);
  const grumos = Array.from({ length: 6 }, (_, g) => ({ a: (g / 6 + 0.12 * r()) * TAU, d: g ? 7 + 8 * r() : 0, raio: 9 + 6 * r() }));
  for (let f = 0; f < 460; f++) {
    const g = grumos[f % 6], a = r() * TAU, d = Math.pow(r(), 0.75) * g.raio, raio = 1.5 + 1.4 * r(), tom = 0.6 + 0.4 * r();
    const cx = QUADRO / 2 + Math.cos(g.a) * g.d + Math.cos(a) * d, cz = QUADRO / 2 + Math.sin(g.a) * g.d + Math.sin(a) * d;
    for (let z = Math.floor(cz - raio); z <= cz + raio; z++) for (let x = Math.floor(cx - raio); x <= cx + raio; x++) {
      if (Math.hypot(x - cx, z - cz) <= raio && x >= 0 && z >= 0 && x < QUADRO && z < QUADRO) poe(x, z, tom, 255);
    }
  }
  // A alga: chumaços moles, com a beira em lóbulos e fios do meio para fora.
  for (let z = 0; z < QUADRO; z++) for (let x = 0; x < QUADRO; x++) {
    const u = (x + 0.5) / (QUADRO / 2) - 1, v = (z + 0.5) / (QUADRO / 2) - 1, d = Math.hypot(u, v), a = Math.atan2(v, u);
    const beira = 0.76 + 0.12 * Math.sin(a * 5 + 1) + 0.08 * Math.sin(a * 11 + 4), fio = 0.5 + 0.5 * Math.sin(a * 23 + 5 * Math.sin(d * 7));
    const bolha = 0.5 + 0.5 * Math.sin(u * 9 + 2 * Math.sin(v * 7)) * Math.sin(v * 9 + 2 * Math.sin(u * 6));
    poe(QUADRO + x, z, 0.5 + 0.3 * bolha + 0.2 * fio * d, d < beira ? 255 : 0);
  }
  return px;
}
