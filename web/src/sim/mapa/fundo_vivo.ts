/**
 * O FUNDO VIVO DE UM CHUNK: o que há no fundo dos lagos (`fundo_lago`), numa malha só, já no lugar, montada no Worker.
 * Hoje só o lodo do banhado: troncos encharcados, metade deles com uma ponta fora da água, galhos, moitas de alga e
 * lentilha-d'água na beira. Só desenho: não barra nem sustenta ninguém.
 *
 * Cada forma tem a sua grade de mundo e nasce no chunk do centro dela, sem olhar o vizinho: a divisa não corta nada.
 */
import { TAMANHO_CHUNK } from './campo';
import type { AguaFixa } from './hidrografia';
import { lodoEm } from './fundo_lago';
import { aguaComBordaEm, aguaPodeTocarArea, alturaProcedural } from './relevo';
import { hash2, ruidoValor } from './ruido';
import { MOLDES_DO_FUNDO, TRONCO_DO_FUNDO, VARIANTES_GALHO_DO_FUNDO, VARIANTES_TRONCO, type FormaDoFundo, type MoldeDoFundo } from '../fundo_malha';
import { hexParaRgb01, paraLinear } from '../cor';
import { distAoSegmento, naFaixa } from '../rng';
import { TAU } from '../vec';
import { cruz, unit, type V3 } from '../v3';

/**
 * A malha do fundo de um chunk, a partir do canto dele. `fundo`, de três em três: quanto o vértice está acima do
 * leito, quanto está abaixo do nível da água (negativo fora dela) e a turbidez, somada a `BOIA` no que boia.
 */
export interface FundoVivo {
  posicoes: Float32Array;
  normais: Int8Array;
  cores: Uint8Array;
  uvs: Float32Array;
  fundo: Float32Array;
  indices: Uint32Array;
  /** Quantos índices, do começo, são de tronco e galho: só eles fazem sombra. */
  solidos: number;
  /** Os troncos, de cinco em cinco: as duas pontas (x, z de mundo) e o raio. */
  troncos: Float32Array;
}
export const BOIA = 2;

/** Uma forma no lugar dela: o centro, os três eixos já na escala (x, y e z do molde) e a cor. */
interface Peca {
  forma: FormaDoFundo;
  variante: number;
  x: number;
  y: number;
  z: number;
  eixos: [V3, V3, V3];
  cor: V3;
  agua: AguaFixa;
  /** O leito sob a peça; o do tronco, comprido, se lê ponto a ponto. */
  chao?: number;
  /** Só o tronco: as pontas e o raio (`FundoVivo.troncos`). */
  tronco?: readonly number[];
}

/** De quanto em quanto (u) cada forma pode nascer, e a chance em cada lugar todo de lodo. */
const PASSO: Readonly<Record<FormaDoFundo, number>> = { tronco: 3.3, galho: 1.8, alga: 0.7, lentilha: 0.45 };
const CHANCE = { tronco: 0.72, galho: 0.6 } as const;
const SAL: Readonly<Record<FormaDoFundo, number>> = { tronco: 71011, galho: 71023, alga: 71039, lentilha: 71059 };
/** O tronco: a escala, a parte que tem uma ponta fora da água e quanto (u) o eixo dela sai. */
const ESCALA_TRONCO: readonly [number, number] = [0.75, 1.35];
const PARTE_FORA = 0.55;
const SAI: readonly [number, number] = [0.08, 0.3];
/** Quanto do raio o pé do tronco se enterra na lama. */
const ENTERRA = 0.35;
/** Água (u) mais rasa que isto não cobre a peça: ali só há lama. */
const RASO: Readonly<Record<FormaDoFundo, number>> = { tronco: 0.16, galho: 0.12, alga: 0.1, lentilha: 0.03 };
/** Água turva a partir da qual só aparece o que chega perto da superfície. */
const TURVA = 0.35;
/** A lentilha fica até esta distância (u) da beira, e a este tanto da superfície, sob o nenúfar. */
const LENTILHA_ATE = 2.1;
const NA_SUPERFICIE = 0.006;

const linear = (hex: string): V3 => hexParaRgb01(hex).map(paraLinear) as V3;
const ALGA: readonly [V3, V3] = [linear('#5c7a2a'), linear('#a9c24a')];
const LENTILHA: readonly [V3, V3] = [linear('#6c9a30'), linear('#9fc247')];
const MADEIRA: readonly [V3, V3] = [[0.75, 0.72, 0.68], [1.1, 1.08, 1.05]];
const entre = (de: readonly [V3, V3], t: number): V3 => de[0].map((v, i) => v + (de[1][i] - v) * t) as V3;

/** Os sorteios de um lugar da grade da `forma`: o ponto e a sequência de números dele. */
function lugar(forma: FormaDoFundo, i: number, k: number, semente: number): { x: number; z: number; r: (n: number) => number } {
  const s = (SAL[forma] + semente) | 0, r = (n: number): number => hash2(i, k, s + n);
  return { x: (i + 0.15 + 0.7 * r(1)) * PASSO[forma], z: (k + 0.15 + 0.7 * r(2)) * PASSO[forma], r };
}

/** A água do ponto, se ali cabe a `forma` e o fundo é de lodo o bastante para o sorteio `chance`. */
function noLodo(forma: FormaDoFundo, x: number, z: number, semente: number, chance: number, dentro: number): { agua: AguaFixa; borda: number; chao: number } | null {
  if (chance >= 1) return null;
  const { agua, borda } = aguaComBordaEm(x, z, semente);
  if (!agua || borda < dentro) return null;
  const chao = alturaProcedural(x, z, semente);
  return agua.nivel - chao >= RASO[forma] && lodoEm(x, z, agua, semente) > chance ? { agua, borda, chao } : null;
}

/** Um tronco no fundo: as duas pontas do eixo, com a altura de cada uma. */
export interface TroncoDoFundo {
  a: V3;
  b: V3;
  escala: number;
  variante: number;
  /** A ponta `b` sai da água. */
  fora: boolean;
  agua: AguaFixa;
  tom: number;
}

function sortearTronco(i: number, k: number, semente: number): TroncoDoFundo | null {
  const { x, z, r } = lugar('tronco', i, k, semente), no = noLodo('tronco', x, z, semente, r(3) / CHANCE.tronco, 0.5);
  if (!no) return null;
  const escala = naFaixa(ESCALA_TRONCO, r(4)), meio = TRONCO_DO_FUNDO.meio * escala, giro = r(5) * TAU, dx = Math.cos(giro) * meio, dz = Math.sin(giro) * meio;
  const pontas = [[x - dx, z - dz], [x + dx, z + dz]].map(([px, pz]) => ({ px, pz, ...aguaComBordaEm(px, pz, semente) }));
  // Inteiro na água: com a ponta na terra ele seria outro tronco, o que caiu da margem.
  if (pontas.some((p) => !p.agua || p.borda < 0.2)) return null;
  const deitado = (e: number, raio: number): number => alturaProcedural(pontas[e].px, pontas[e].pz, semente) + raio * escala * (1 - ENTERRA);
  const fora = r(6) < PARTE_FORA || (no.agua.turvo ?? 0) > TURVA;
  return {
    a: [pontas[0].px, deitado(0, TRONCO_DO_FUNDO.raio), pontas[0].pz],
    b: [pontas[1].px, fora ? no.agua.nivel + naFaixa(SAI, r(7)) : deitado(1, TRONCO_DO_FUNDO.ponta), pontas[1].pz],
    escala, variante: Math.floor(r(8) * VARIANTES_TRONCO), fora, agua: no.agua, tom: r(9),
  };
}

/** Os lugares da grade de `forma` cujo ponto cai no retângulo. */
function* lugares(forma: FormaDoFundo, x0: number, z0: number, x1: number, z1: number, semente: number): Generator<{ i: number; k: number; x: number; z: number; r: (n: number) => number }> {
  const p = PASSO[forma];
  for (let i = Math.floor(x0 / p); i <= Math.floor(x1 / p); i++) for (let k = Math.floor(z0 / p); k <= Math.floor(z1 / p); k++) {
    const l = lugar(forma, i, k, semente);
    if (l.x >= x0 && l.x < x1 && l.z >= z0 && l.z < z1) yield { i, k, ...l };
  }
}

/** Os troncos do fundo com o centro no retângulo. */
export function troncosDoFundo(x0: number, z0: number, x1: number, z1: number, semente: number): TroncoDoFundo[] {
  const out: TroncoDoFundo[] = [];
  for (const { i, k } of lugares('tronco', x0, z0, x1, z1, semente)) {
    const t = sortearTronco(i, k, semente);
    if (t) out.push(t);
  }
  return out;
}

/** A folga (u) do corpo de quem nada até a casca do tronco. */
const FOLGA_DO_BICHO = 0.1;
/** O tronco é uma beira a pique: a água abre em volta dele tantas vezes mais depressa que na margem, e o peixe nasce perto. */
const A_PIQUE = 5;
/** A distância (u) `borda` do ponto à beira da água, > 0 nela, com os troncos do fundo (`FundoVivo.troncos`) valendo de beira: quem nada não os atravessa. */
export function bordaComTroncos(x: number, z: number, borda: number, troncos: Iterable<ArrayLike<number>>): number {
  if (borda <= 0) return borda;
  for (const t of troncos) for (let i = 0; i < t.length; i += 5) {
    borda = Math.min(borda, A_PIQUE * (distAoSegmento(x, z, t[i], t[i + 1], t[i + 2], t[i + 3]) - t[i + 4] - FOLGA_DO_BICHO));
  }
  return borda;
}

/** A água dos bichos com os troncos de `fundo` dentro: ninguém nasce neles nem os atravessa. */
export function comTroncos<M extends { borda(x: number, z: number): number }>(m: M, fundo: () => { troncos(): Iterable<Float32Array> } | null | undefined): M & { troncoNaAgua(x: number, z: number): boolean } {
  const troncos = (): Iterable<Float32Array> => fundo()?.troncos() ?? [];
  return {
    ...m,
    borda: (x, z) => bordaComTroncos(x, z, m.borda(x, z), troncos()),
    troncoNaAgua: (x, z) => bordaComTroncos(x, z, 1, troncos()) < 0,
  };
}

/** Os três eixos de uma peça comprida que aponta de `a` a `b`, na escala. */
function aoLongo(a: V3, b: V3, escala: number): [V3, V3, V3] {
  const x = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), z = unit(cruz(x, [0, 1, 0])), y = cruz(z, x);
  return [x, y, z].map((e) => e.map((v) => v * escala)) as [V3, V3, V3];
}
const girado = (a: number, largo: number, alto: number): [V3, V3, V3] => {
  const c = Math.cos(a) * largo, s = Math.sin(a) * largo;
  return [[c, 0, s], [0, alto, 0], [-s, 0, c]];
};

function pecasDoFundo(x0: number, z0: number, x1: number, z1: number, semente: number): Peca[] {
  const out: Peca[] = [];
  for (const t of troncosDoFundo(x0, z0, x1, z1, semente)) {
    const { a, b, agua } = t;
    out.push({ forma: 'tronco', variante: t.variante, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, eixos: aoLongo(a, b, t.escala), cor: entre(MADEIRA, t.tom), agua, tronco: [a[0], a[2], b[0], b[2], TRONCO_DO_FUNDO.raio * t.escala] });
  }
  for (const { x, z, r } of lugares('galho', x0, z0, x1, z1, semente)) {
    const no = noLodo('galho', x, z, semente, r(3) / CHANCE.galho, 0.25);
    if (!no) continue;
    // Um em três espeta para fora; na água turva, todos: os do fundo não se veem.
    const turva = (no.agua.turvo ?? 0) > TURVA, espeta = turva || r(4) < 0.33, escala = 0.6 + 0.6 * r(5), giro = r(6) * TAU, prof = no.agua.nivel - no.chao;
    const sobe = espeta ? Math.min(0.9, (prof + 0.12 + 0.2 * r(7)) / (1.2 * escala)) : 0.03, c = Math.sqrt(1 - sobe * sobe);
    const eixos = aoLongo([0, 0, 0], [Math.cos(giro) * c, sobe, Math.sin(giro) * c], escala);
    out.push({ forma: 'galho', variante: Math.floor(r(8) * VARIANTES_GALHO_DO_FUNDO), x, y: no.chao + 0.02 + 0.6 * escala * sobe, z, eixos, cor: entre(MADEIRA, r(9)), agua: no.agua, chao: no.chao });
  }
  for (const { x, z, r } of lugares('alga', x0, z0, x1, z1, semente)) {
    // Em manchas de poucos metros, com água aberta entre elas.
    const mancha = ruidoValor(x / 2.6, z / 2.6, (SAL.alga + semente) | 0);
    if (mancha < 0.45) continue;
    const no = noLodo('alga', x, z, semente, r(3) / Math.min(1, (mancha - 0.45) * 5), 0.15);
    if (!no) continue;
    const prof = no.agua.nivel - no.chao, turva = (no.agua.turvo ?? 0) > TURVA, moitas = 1 + Math.floor(r(4) * 2.99), tom = r(5);
    for (let m = 0; m < moitas; m++) {
      const largo = (m ? 0.24 : 0.38) + 0.24 * r(10 + m), a = (m * 2.4 + r(6)) * TAU, d = m ? 0.36 : 0;
      // A copa da alga não passa da superfície; na turva, encosta nela.
      const alto = turva ? prof - 0.02 : Math.min(prof * 0.9, largo * (0.6 + 0.6 * r(20 + m)));
      out.push({ forma: 'alga', variante: 0, x: x + Math.cos(a) * d, y: no.chao, z: z + Math.sin(a) * d, eixos: girado(r(30 + m) * TAU, largo, alto), cor: entre(ALGA, 0.75 * tom + 0.25 * r(40 + m)), agua: no.agua, chao: no.chao });
    }
  }
  for (const { x, z, r } of lugares('lentilha', x0, z0, x1, z1, semente)) {
    const mancha = ruidoValor(x / 2.2, z / 2.2, (SAL.lentilha + semente) | 0);
    const cheio = Math.min(1, (mancha - 0.4) * 6), falta = r(4);
    if (falta > cheio) continue;
    const no = noLodo('lentilha', x, z, semente, r(3), 0.05);
    // O tapete é cheio na beira e se desfaz para o meio do lago.
    if (!no || falta > cheio * (1 - no.borda / LENTILHA_ATE)) continue;
    const largo = 0.26 + 0.24 * r(5);
    // O desenho inteiro na água: na beira ele cobriria o barranco.
    if (no.borda < largo) continue;
    out.push({ forma: 'lentilha', variante: 0, x, y: no.agua.nivel + NA_SUPERFICIE * (1 + r(6)), z, eixos: girado(r(7) * TAU, largo, 1), cor: entre(LENTILHA, r(8)), agua: no.agua });
  }
  return out;
}

/** As peças numa malha, com o canto em `(x0, z0)`. */
function fundir(pecas: readonly Peca[], x0: number, z0: number, semente: number): FundoVivo {
  const moldes: MoldeDoFundo[] = pecas.map((p) => MOLDES_DO_FUNDO[p.forma][p.variante]);
  const total = moldes.reduce((n, m) => n + m.v.length / 3, 0), faces = moldes.reduce((n, m) => n + m.i.length, 0);
  const f: FundoVivo = { posicoes: new Float32Array(3 * total), normais: new Int8Array(4 * total), cores: new Uint8Array(4 * total), uvs: new Float32Array(2 * total), fundo: new Float32Array(3 * total), indices: new Uint32Array(faces), solidos: 0, troncos: Float32Array.from(pecas.flatMap((p) => p.tronco ?? [])) };
  let o = 0, w = 0;
  for (const [q, p] of pecas.entries()) {
    const { v, n, c, uv, i } = moldes[q], [ex, ey, ez] = p.eixos, boia = p.forma === 'lentilha';
    // A normal pede a escala inversa de cada eixo; os eixos já a trazem uma vez.
    const inverso = p.eixos.map((e) => 1 / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2));
    for (const a of i) f.indices[w++] = o + a;
    if (p.forma === 'tronco' || p.forma === 'galho') f.solidos = w;
    for (let a = 0; a < v.length; a += 3, o++) {
      const [x, y, z] = [0, 1, 2].map((e) => v[a] * ex[e] + v[a + 1] * ey[e] + v[a + 2] * ez[e] + (e === 0 ? p.x : e === 1 ? p.y : p.z));
      const normal = unit([0, 1, 2].map((e) => n[a] * inverso[0] * ex[e] + n[a + 1] * inverso[1] * ey[e] + n[a + 2] * inverso[2] * ez[e]) as V3);
      f.posicoes.set([x - x0, y, z - z0], 3 * o);
      f.normais.set(normal.map((e) => Math.round(127 * e)), 4 * o);
      f.cores.set([...[0, 1, 2].map((e) => Math.min(255, Math.round(255 * c[a + e] * p.cor[e]))), 255], 4 * o);
      f.uvs.set([uv[(a / 3) * 2], uv[(a / 3) * 2 + 1]], 2 * o);
      f.fundo.set([boia ? 0 : Math.max(0, y - (p.chao ?? alturaProcedural(x, z, semente))), p.agua.nivel - y, Math.min(1, p.agua.turvo ?? 0) + (boia ? BOIA : 0)], 3 * o);
    }
  }
  return f;
}

/** Onde a peça está: o centro e, no tronco, também as pontas. */
const pontosDa = ({ x, z, tronco: t }: Peca): Array<[number, number]> => (t ? [[x, z], [t[0], t[1]], [t[2], t[3]]] : [[x, z]]);

/** O fundo vivo do chunk `(cx, cz)`, ou `null` sem nenhum. `solta`: a água editada (cratera, aterro) tira o fundo de onde ela passa. */
export function fundoVivoDoChunk(cx: number, cz: number, semente: number, solta?: (x: number, z: number) => number): FundoVivo | null {
  const L = TAMANHO_CHUNK, x0 = cx * L, z0 = cz * L;
  if (!aguaPodeTocarArea(x0, z0, L, L, semente)) return null;
  const pecas = pecasDoFundo(x0, z0, x0 + L, z0 + L, semente).filter((p) => !solta || !pontosDa(p).some(([x, z]) => solta(x, z) > 0));
  return pecas.length ? fundir(pecas, x0, z0, semente) : null;
}
