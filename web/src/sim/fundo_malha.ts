/**
 * AS FORMAS DO FUNDO VIVO: o tronco e o galho encharcados, a moita de alga, a lentilha-d'água, as folhas caídas, as
 * plantas de fita, a pedra e os seixos, em moldes simples que a peça por chunk (`sim/mapa/fundo_vivo`) repete, gira e
 * junta numa malha só. Puro.
 *
 * O tronco e o galho deitam em +X com o eixo em y = 0 e o meio na origem. A alga é um leque de seis triângulos com o
 * meio erguido; a lentilha, as folhas e os seixos são cartões deitados: o recorte deles vem do desenho (`pixelsDoFundo`).
 */
import { Oficina, galho, pontaQuebrada, tubo } from './caidos_malha';
import { hexParaRgb01, misturarHex, paraLinear } from './cor';
import { naFaixa, smoothstep, sorteio } from './rng';
import { TAU } from './vec';
import { cruz, unit, type V3 } from './v3';

/** Um molde: a posição, a normal, a cor linear e o lugar no desenho de cada vértice, e os triângulos por índice; no tronco, `casca` são os índices do começo que não são de galho. */
export interface MoldeDoFundo { v: number[]; n: number[]; c: number[]; uv: number[]; i: number[]; casca?: number }

/** O tronco na escala 1 (u): meio comprimento e o raio no pé e na ponta. */
export const TRONCO_DO_FUNDO = { meio: 1.25, raio: 0.16, ponta: 0.1 } as const;


const CASCA = '#4a3726', CASCA_CLARA = '#7b6547', LIMO = '#6f7f36';

/** O desenho (pontos): à esquerda, quatro quadros, a lentilha, a alga, os seixos e o cheio (tronco, galho, fita e pedra); à direita, duas faixas de folhas. */
export const DESENHO_DO_FUNDO = { largo: 256, alto: 128 } as const;
const QUADRO = DESENHO_DO_FUNDO.alto / 2;
const noDesenho = (x: number, z: number): [number, number] => [x / DESENHO_DO_FUNDO.largo, z / DESENHO_DO_FUNDO.alto];
/** Onde a forma sem recorte lê o desenho: no meio do cheio. */
const CHEIO = noDesenho(1.5 * QUADRO, 1.5 * QUADRO);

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

/**
 * Os feitios do tronco: quanto o eixo entorta (u, de lado) e os galhos: onde nascem (0..1 do pé à ponta), o
 * comprimento e o raio no pé deles. O último é o toco, de pé: a ponta grossa embaixo, com raízes em volta.
 */
const FEITIOS: readonly { torto: number; galhos: readonly (readonly [number, number, number])[]; toco?: true }[] = [
  { torto: 0.04, galhos: [[0.3, 0.75, 0.055], [0.64, 0.3, 0.045]] },
  { torto: -0.08, galhos: [[0.22, 0.3, 0.05], [0.5, 0.95, 0.06], [0.82, 0.6, 0.045]] },
  { torto: 0.62, galhos: [[0.4, 0.4, 0.055], [0.72, 0.7, 0.05]] },
  { torto: -0.4, galhos: [[0.35, 0.5, 0.055], [0.5, 1, 0.06], [0.68, 0.75, 0.05], [0.85, 0.4, 0.04]] },
  { torto: 0.3, galhos: [[0.46, 1.35, 0.1], [0.75, 0.35, 0.045]] },
  { torto: 0.05, galhos: [], toco: true },
];
export const TOCO = FEITIOS.length - 1;
/** Quantos feitios têm o eixo reto o bastante para se andar nele (os primeiros), e quantos se deitam. */
export const FEITIOS_RETOS = 2;
export const FEITIOS_DEITADOS = TOCO;
const SEGMENTOS = 4;

/** O eixo de cada feitio, do pé à ponta, e o raio em cada ponto dele. */
export const EIXOS_DO_TRONCO = FEITIOS.map(({ torto, toco }, k) => {
  const { meio, raio, ponta } = TRONCO_DO_FUNDO;
  return Array.from({ length: SEGMENTOS + 1 }, (_, s) => {
    const t = s / SEGMENTOS, centro: V3 = [meio * (2 * t - 1), 0.03 * Math.sin(t * 7 + k), torto * (4 * t * (1 - t) - 0.5)];
    return { centro, raio: toco ? raio * (0.85 + 0.6 * (1 - t) ** 3) : raio + (ponta - raio) * t };
  });
});

function tronco(k: number): MoldeDoFundo {
  const r = sorteio(0x4c0d0 + k), o = new Oficina(), lados = 6, { galhos, toco } = FEITIOS[k];
  const centros = EIXOS_DO_TRONCO[k].map((p) => p.centro), raios = EIXOS_DO_TRONCO[k].map((p) => p.raio);
  const sulcos = Array.from({ length: lados }, () => (toco ? 0.8 : 0.9) + (toco ? 0.4 : 0.2) * r()), limo = Array.from({ length: (SEGMENTOS + 1) * lados }, r);
  // O limo toma o alto da casca, em manchas; no toco, o pé.
  const cor = (s: number, lado: number): string => {
    const cima = toco ? 1 - s / SEGMENTOS : 0.5 + 0.5 * Math.cos((lado / lados) * TAU);
    return misturarHex(misturarHex(CASCA, CASCA_CLARA, toco ? 0.4 : cima), LIMO, cima * cima * (limo[s * lados + lado] > 0.45 ? 0.75 : 0.1));
  };
  const aneis = tubo(o, { centros, raios, lados, cor, sulcos });
  if (!toco) pontaQuebrada(o, aneis[0], centros[0], [-1, 0, 0], r, 0.1, CASCA, true);
  pontaQuebrada(o, aneis[SEGMENTOS], centros[SEGMENTOS], [1, 0, 0], r, toco ? 0.35 : 0.2, CASCA, true);
  const casca = o.c.length;
  for (const [g, [t, comprimento, grosso]] of galhos.entries()) {
    const s = Math.min(SEGMENTOS - 1, Math.floor(t * SEGMENTOS)), f = t * SEGMENTOS - s;
    const de = centros[s].map((v, e) => v + (centros[s + 1][e] - v) * f) as V3, a = (g % 2 ? 1 : -1) * (0.5 + 0.8 * r()), longo = comprimento > 0.45;
    galho(o, de, [0.5 + 0.4 * r(), Math.cos(a), Math.sin(a)], comprimento, grosso, longo ? 0.012 : 0.7 * grosso, 4, CASCA, CASCA_CLARA, longo ? 2 : 1);
  }
  // As raízes do toco: do pé para fora, descendo na lama.
  if (toco) for (let g = 0; g < 5; g++) {
    const a = ((g + 0.5 * r()) / 5) * TAU;
    galho(o, [centros[0][0] + 0.35, 0.12 * Math.cos(a), 0.12 * Math.sin(a)], [-0.7, Math.cos(a), Math.sin(a)], 0.34 + 0.2 * r(), 0.07, 0.02, 4, CASCA, LIMO, 1);
  }
  return { ...moldar(o), casca };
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
  const m: MoldeDoFundo = { v: [0, 1, 0], n: [0, 1, 0], c: [1, 1, 1], uv: noDesenho(1.5 * QUADRO, 0.5 * QUADRO), i: [] };
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU, x = Math.cos(a), z = Math.sin(a);
    m.v.push(x, 0, z);
    m.n.push(x * 0.5, 0.87, z * 0.5);
    m.c.push(0.55, 0.55, 0.55);
    m.uv.push(...noDesenho((1.5 + 0.49 * x) * QUADRO, (0.5 + 0.49 * z) * QUADRO));
    m.i.push(0, 1 + ((k + 1) % 6), 1 + k);
  }
  return m;
}

/** Um cartão deitado de 2 por `2 * meio`, com o pedaço do desenho que começa em `(x, z)`. */
function cartao(x: number, z: number, largo: number, meio = 1): MoldeDoFundo {
  const alto = largo * meio, folga = 0.01 * QUADRO;
  const cantos = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return {
    v: cantos.flatMap(([a, b]) => [a, 0, b * meio]), n: cantos.flatMap(() => [0, 1, 0]), c: Array<number>(12).fill(1),
    uv: cantos.flatMap(([a, b]) => noDesenho(a < 0 ? x + folga : x + largo - folga, b < 0 ? z + folga : z + alto - folga)), i: [0, 2, 1, 0, 3, 2],
  };
}

/** As plantas de fundo: quantas folhas, a largura (de 1 a da moita), até onde e quanto cada uma se abre, e para que lado a moita toda cai. */
const PLANTAS: readonly { folhas: number; largura: number; abre: readonly [number, number]; cai: number }[] = [
  { folhas: 9, largura: 0.09, abre: [0.55, 1], cai: 0 },
  { folhas: 6, largura: 0.22, abre: [0.65, 1], cai: 0 },
  { folhas: 7, largura: 0.1, abre: [0.35, 0.7], cai: 0.55 },
];
/** A de folha larga; as outras duas são de fita. */
export const PLANTA_LARGA = 1;

/** A planta de fundo, de raio e altura 1: cada folha sobe, se dobra no meio e acaba em ponta. A cor dela vem de fora. */
function planta(k: number): MoldeDoFundo {
  const r = sorteio(0x4c100 + k), { folhas, largura, abre, cai } = PLANTAS[k], m: MoldeDoFundo = { v: [], n: [], c: [], uv: [], i: [] };
  for (let f = 0; f < folhas; f++) {
    const a = ((f + 0.7 * r()) / folhas) * TAU, dx = Math.cos(a), dz = Math.sin(a), longe = naFaixa(abre, r()), alto = 0.6 + 0.4 * r(), torce = 0.3 * (r() - 0.5);
    const p = (d: number, y: number, largo: number, lado: number, tom: number): number => {
      const l = lado * largo, t = torce * d;
      m.v.push(dx * d - dz * (l + t) + cai * y * y, y, dz * d + dx * (l + t));
      const n = unit([-0.45 * dx, 0.8, -0.45 * dz]);
      m.n.push(...n);
      m.c.push(tom, tom, tom);
      m.uv.push(...CHEIO);
      return m.v.length / 3 - 1;
    };
    const base = 0.05 + 0.08 * r(), [b0, b1] = [1, -1].map((l) => p(base, 0, 0.5 * largura, l, 0.4)), [c0, c1] = [1, -1].map((l) => p(base + 0.5 * longe, 0.72 * alto, largura, l, 0.75)), d = p(base + longe, alto, 0, 0, 1);
    m.i.push(b1, b0, c0, b1, c0, c1, c1, c0, d);
  }
  return m;
}

const PEDRA_CLARA = '#b5ab8c', PEDRA_ESCURA = '#474f4e';
/** As pedras do fundo, de raio e altura ~1: quantos lados, a largura contra o comprimento, e as peças (centro e raio) dela. A última é a laje partida. */
const PEDRAS: readonly { lados: number; largo: number; ombro: number; pecas: readonly (readonly [number, number])[] }[] = [
  { lados: 7, largo: 0.86, ombro: 0.6, pecas: [[0, 1]] },
  { lados: 7, largo: 0.6, ombro: 0.5, pecas: [[0, 1]] },
  { lados: 6, largo: 0.78, ombro: 0.75, pecas: [[0, 1]] },
  { lados: 5, largo: 0.85, ombro: 0.9, pecas: [[-0.46, 0.55], [0.55, 0.47]] },
];
/** A largura de cada pedra contra o comprimento, que fica em X. */
export const LARGURA_DA_PEDRA = PEDRAS.map((p) => p.largo);

/** A pedra: faces largas e lisas, do pé enterrado ao topo inclinado, clara em cima e escura do lado. */
function pedra(k: number): MoldeDoFundo {
  const r = sorteio(0x4c120 + k), o = new Oficina(), { lados, largo, ombro, pecas } = PEDRAS[k];
  for (const [cx, raio] of pecas) {
    const treme = Array.from({ length: lados }, () => 0.66 + 0.34 * r()), tomba = [0.25 * (r() - 0.5), 0.25 * (r() - 0.5)], vira = r();
    const anel = (y: number, abre: number): V3[] => treme.map((t, i) => {
      const a = ((i + vira + 0.3 * (t - 0.9)) / lados) * TAU, x = Math.cos(a) * t * abre * raio, z = Math.sin(a) * t * abre * raio * (largo + 0.12 * (1 - raio));
      return [cx + x, y * (1 + tomba[0] * x + tomba[1] * z), z];
    });
    const aneis = [anel(-0.2, 1), anel(ombro, 0.9), anel(0.95, 0.55 + 0.35 * (ombro > 0.8 ? 1 : 0))], topo: V3 = [cx, 1, 0];
    const face = (a: V3, b: V3, c: V3): void => {
      const n0 = unit(cruz(b.map((v, e) => v - a[e]) as V3, c.map((v, e) => v - a[e]) as V3)), fora: V3 = [a[0] + b[0] + c[0] - 3 * cx, a[1] + b[1] + c[1] - 0.6, a[2] + b[2] + c[2]];
      const n = (n0[0] * fora[0] + n0[1] * fora[1] + n0[2] * fora[2] < 0 ? n0.map((v) => -v) : n0) as V3, cor = misturarHex(PEDRA_ESCURA, PEDRA_CLARA, smoothstep(0.1, 0.95, n[1]) * (0.85 + 0.15 * r()));
      o.tri(a, b, c, [cor, cor, cor], [n, n, n], n);
    };
    for (let i = 0; i < lados; i++) {
      const j = (i + 1) % lados;
      for (let s = 0; s < 2; s++) { face(aneis[s][i], aneis[s][j], aneis[s + 1][j]); face(aneis[s][i], aneis[s + 1][j], aneis[s + 1][i]); }
      face(aneis[2][i], aneis[2][j], topo);
    }
  }
  return moldar(o);
}

export const MOLDES_DO_FUNDO = {
  tronco: FEITIOS.map((_, k) => tronco(k)),
  galho: [0, 1].map(galhoSolto),
  pedra: PEDRAS.map((_, k) => pedra(k)),
  alga: [alga()],
  lentilha: [cartao(0, 0, QUADRO)],
  folha: [0, 1].map((k) => cartao(2 * QUADRO, k * QUADRO, 2 * QUADRO, 0.5)),
  planta: PLANTAS.map((_, k) => planta(k)),
  seixo: [cartao(0, QUADRO, QUADRO)],
};
export type FormaDoFundo = keyof typeof MOLDES_DO_FUNDO;

/** As folhas caídas e os seixos, que trazem a própria cor. */
const FOLHAS_CAIDAS = ['#7a5a30', '#93703a', '#6a4526', '#a5823f', '#5c4a2c', '#8a4f2a', '#b0903f'], SEIXOS = ['#a89c80', '#8b8878', '#b9ae90', '#756f62', '#9a8a6c'];

/** O desenho das folhas miúdas, da alga, dos seixos e das folhas caídas: a cor (tom em cinza nas duas primeiras) e o recorte no alfa. */
export function pixelsDoFundo(): Uint8Array<ArrayBuffer> {
  const L = DESENHO_DO_FUNDO.largo, px = new Uint8Array(L * DESENHO_DO_FUNDO.alto * 4).fill(255), r = sorteio(0x4c0f0);
  const poe = (x: number, z: number, tom: number, alfa: number, cor: readonly number[] = [1, 1, 1]): void => {
    const o = (z * L + x) * 4;
    for (let e = 0; e < 3; e++) px[o + e] = Math.round(255 * Math.min(1, tom * cor[e]));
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
  /** Espalha `n` peças ovais de meio comprimento `longo` no pedaço `(x0, z0)` a `(x1, z1)`, sem amontoar; `pinta` dá o tom do ponto (u, v) dela, ou `null` fora. */
  const espalhar = (x0: number, z0: number, x1: number, z1: number, n: number, longo: readonly [number, number], cores: readonly string[], pinta: (u: number, v: number, l: number) => number | null): void => {
    const linear = cores.map((c) => hexParaRgb01(c).map(paraLinear)), postas: number[][] = [], q = sorteio(0x4c140 + x0 + z0);
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) poe(x, z, 1, 0, linear[0]);
    for (let k = 0; k < 60 * n && postas.length < n; k++) {
      const l = naFaixa(longo, q()), cx = x0 + l + 1 + (x1 - x0 - 2 * l - 2) * q(), cz = z0 + l + 1 + (z1 - z0 - 2 * l - 2) * q(), a = q() * TAU, cor = linear[Math.floor(q() * linear.length)], c = Math.cos(a), s = Math.sin(a);
      if (postas.some(([px, pz, pl]) => Math.hypot(px - cx, pz - cz) < 0.72 * (pl + l))) continue;
      postas.push([cx, cz, l]);
      for (let z = Math.floor(cz - l); z <= cz + l; z++) for (let x = Math.floor(cx - l); x <= cx + l; x++) {
        const u = ((x - cx) * c + (z - cz) * s) / l, v = ((z - cz) * c - (x - cx) * s) / l, tom = Math.abs(u) < 1 ? pinta(u, v, l) : null;
        if (tom !== null) poe(x, z, tom, 255, cor);
      }
    }
  };
  // Os seixos: ovais, claros no meio.
  espalhar(0, QUADRO, QUADRO, 2 * QUADRO, 15, [3.5, 9], SEIXOS, (u, v) => { const d = Math.hypot(u, v / 0.74); return d < 1 ? 1.15 - 0.6 * d * d : null; });
  // As folhas: larga no meio, em ponta nos dois lados, com a nervura escura e uma metade na sombra.
  for (const k of [0, 1]) {
    espalhar(2 * QUADRO, k * QUADRO, L, (k + 1) * QUADRO, k ? 9 : 13, k ? [9, 13] : [6, 11], FOLHAS_CAIDAS, (u, v, l) => (Math.abs(v) > (k ? 0.46 : 0.36) * Math.cos((u * Math.PI) / 2) ** 0.8 ? null : Math.abs(v * l) < 0.6 ? 0.6 : v > 0 ? 1.15 : 0.85));
  }
  return px;
}
