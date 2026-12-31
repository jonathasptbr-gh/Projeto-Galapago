/**
 * O FUNDO VIVO DE UM CHUNK: o que há no fundo dos lagos (`fundo_lago`), numa malha só, já no lugar, montada no Worker.
 * Hoje só o lodo do banhado: poucos troncos encharcados, galhos, moitas de alga e lentilha-d'água na beira.
 *
 * Os troncos são de cada lago (`troncosDoLago`): quantos, de que tipo e longe uns dos outros. O que sai da água
 * sustenta quem sobe nele (`apoios`), sem barrar quem nada. As outras formas têm a sua grade de mundo. Tudo nasce no chunk do centro dela, sem olhar o vizinho: a divisa não corta nada.
 */
import { TAMANHO_CHUNK } from './campo';
import type { AguaFixa, Bacia } from './hidrografia';
import { fundoDoLago, lodoEm, mesmoLago } from './fundo_lago';
import { aguaComBordaEm, aguaPodeTocarArea, alturaProcedural, baciasDoRelevo, lagoDoRelevo } from './relevo';
import { hash2, ruidoValor } from './ruido';
import { MOLDES_DO_FUNDO, EIXOS_DO_TRONCO, FEITIOS_DEITADOS, FEITIOS_RETOS, TOCO, TRONCO_DO_FUNDO, VARIANTES_GALHO_DO_FUNDO, type FormaDoFundo, type MoldeDoFundo } from '../fundo_malha';
import { hexParaRgb01, paraLinear } from '../cor';
import type { FormaCaida } from '../caidas';
import { distAoSegmento, naFaixa, sorteio } from '../rng';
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
  /** Os troncos, em trechos retos, de cinco em cinco: as duas pontas (x, z de mundo) e o raio. */
  troncos: Float32Array;
  /** O que sai da água nos troncos em que se anda (`troncoQueSustenta`). */
  apoios: FormaCaida[];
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
  /** Só o tronco: os trechos (`FundoVivo.troncos`) e o apoio. */
  tronco?: readonly number[];
  apoio?: FormaCaida | null;
}

/** De quanto em quanto (u) cada forma pode nascer, e a chance em cada lugar todo de lodo. */
const PASSO: Readonly<Record<Exclude<FormaDoFundo, 'tronco'>, number>> = { galho: 1.8, alga: 0.7, lentilha: 0.45 };
const CHANCE_DO_GALHO = 0.6;
const SAL: Readonly<Record<FormaDoFundo, number>> = { tronco: 71011, galho: 71023, alga: 71039, lentilha: 71059 };
/** Como o tronco está no lago: no fundo, com uma ponta de fora, encalhado à flor d'água ou de pé (o toco). */
export type TipoDeTronco = 'afundado' | 'encostado' | 'flutua' | 'toco';
/** De cada tipo: a parte dos sorteios, o comprimento e o raio (u) e quanto (u) o eixo sai da água. O do toco vai do leito ao alto. */
const TIPOS: readonly { tipo: TipoDeTronco; parte: number; longo: readonly [number, number]; raio: readonly [number, number]; sai: readonly [number, number] }[] = [
  { tipo: 'encostado', parte: 0.34, longo: [1.9, 4.3], raio: [0.1, 0.23], sai: [0.08, 0.6] },
  { tipo: 'flutua', parte: 0.24, longo: [2.8, 5], raio: [0.15, 0.24], sai: [0, 0.08] },
  { tipo: 'toco', parte: 0.2, longo: [0, 0], raio: [0.14, 0.27], sai: [0.12, 0.5] },
  { tipo: 'afundado', parte: 0.22, longo: [1.5, 4], raio: [0.09, 0.2], sai: [0, 0] },
];
/** Quantos troncos o lago tem, pelo sorteio dele: a parte dos lagos com até 0, 1, 2 e 3 (o resto, 4), e quanto (u) de raio cada um pede. */
const ATE: readonly number[] = [0.1, 0.36, 0.68, 0.88];
const RAIO_POR_TRONCO = 2.6;
/** A menor distância (u) entre dois troncos do lago, e quantos lugares se tentam para cada um. */
export const ENTRE_TRONCOS = 3;
const TENTATIVAS = 32;
/** Quanto (u) o alto do tronco passa da água para se andar nele, e o menor trecho assim. */
const FORA_PARA_ANDAR = 0.06;
const TRECHO_DE_APOIO = 0.7;
/** Quanto do raio o eixo do tronco pode sair da linha em que ela anda. */
const TORTO_NO_APOIO = 0.6;
/** A altura (u) do colisor do apoio: baixo o bastante para nunca barrar quem nada. */
const ALTURA_DO_APOIO = 0.1;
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
function lugar(forma: keyof typeof PASSO, i: number, k: number, semente: number): { x: number; z: number; r: (n: number) => number } {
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

/** Um tronco do lago: as duas pontas do eixo, com a altura de cada uma, e o raio (u) no pé. */
export interface TroncoDoFundo {
  tipo: TipoDeTronco;
  a: V3;
  b: V3;
  raio: number;
  variante: number;
  agua: AguaFixa;
  tom: number;
}

/** A distância (u, no plano) entre dois troncos: 0 se se cruzam. */
export function entreTroncos(p: Pick<TroncoDoFundo, 'a' | 'b'>, q: Pick<TroncoDoFundo, 'a' | 'b'>): number {
  const lado = (a: V3, b: V3, c: V3): number => Math.sign((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]));
  if (lado(p.a, p.b, q.a) !== lado(p.a, p.b, q.b) && lado(q.a, q.b, p.a) !== lado(q.a, q.b, p.b)) return 0;
  const ate = (c: V3, t: Pick<TroncoDoFundo, 'a' | 'b'>): number => distAoSegmento(c[0], c[2], t.a[0], t.a[2], t.b[0], t.b[2]);
  return Math.min(ate(p.a, q), ate(p.b, q), ate(q.a, p), ate(q.b, p));
}

/** Um tronco de um dos `tipos` num ponto ao acaso do lago `b`, ou `null` se ali não cabe. */
function sortearTronco(b: Bacia, tipos: typeof TIPOS, r: () => number, semente: number, curto: number): TroncoDoFundo | null {
  const longe = b.raioLago * 1.5 * Math.sqrt(r()), rumo = r() * TAU, x = b.lagoX + Math.cos(rumo) * longe, z = b.lagoZ + Math.sin(rumo) * longe;
  let u = r() * tipos.reduce((n, t) => n + t.parte, 0);
  const { tipo, longo, raio: raios, sai } = tipos.find((t) => (u -= t.parte) < 0) ?? tipos[0];
  const giro = r() * TAU, raio = naFaixa(raios, r()), fora = naFaixa(sai, r()), feitio = r(), tom = r(), pende = r(), de = r();
  const no = noLodo('tronco', x, z, semente, 0.5, 0.5);
  if (!no || !mesmoLago(lagoDoRelevo(x, z, semente)?.bacia, b)) return null;
  const nivel = no.agua.nivel, comum = { tipo, raio, agua: no.agua, tom };
  if (tipo === 'toco') {
    // De pé, um pouco tombado para um lado.
    const alto = nivel + fora - no.chao, d = (0.06 + 0.26 * pende) * alto;
    return { ...comum, a: [x, no.chao - 0.04, z], b: [x + Math.cos(giro) * d, nivel + fora, z + Math.sin(giro) * d], variante: TOCO };
  }
  const meio = naFaixa(longo, de * curto) / 2, dx = Math.cos(giro) * meio, dz = Math.sin(giro) * meio;
  const pontas = [[x - dx, z - dz], [x + dx, z + dz]].map(([px, pz]) => ({ px, pz, ...aguaComBordaEm(px, pz, semente) }));
  // Inteiro na água: com a ponta na terra ele seria outro tronco, o que caiu da margem.
  if (pontas.some((p) => !p.agua || p.borda < 0.2)) return null;
  const deitado = (e: number, grosso: number): number => alturaProcedural(pontas[e].px, pontas[e].pz, semente) + grosso * raio * (1 - ENTERRA);
  const boia = tipo === 'flutua', ponta = TRONCO_DO_FUNDO.ponta / TRONCO_DO_FUNDO.raio;
  const t: TroncoDoFundo = {
    ...comum,
    a: [pontas[0].px, boia ? Math.max(deitado(0, 1), nivel + fora) : deitado(0, 1), pontas[0].pz],
    b: [pontas[1].px, boia ? Math.max(deitado(1, ponta), nivel + fora + 0.06 * (pende - 0.3)) : tipo === 'encostado' ? nivel + fora : deitado(1, ponta), pontas[1].pz],
    // O que boia é reto, para se andar nele; os outros, quase sempre tortos.
    variante: boia ? Math.floor(feitio * FEITIOS_RETOS) : 1 + Math.floor(feitio * (FEITIOS_DEITADOS - 1)),
  };
  // O encostado torto demais no trecho em que se anda vira um dos retos.
  const apoio = troncoQueSustenta(t);
  return apoio && foraDoEixo(t, apoio) > TORTO_NO_APOIO * apoio.raio ? { ...t, variante: Math.floor(feitio * FEITIOS_RETOS) } : t;
}

const TRONCOS = new WeakMap<Bacia, readonly TroncoDoFundo[]>();

/** Os troncos do lago `b`: nenhum ou poucos, de tipos diferentes enquanto houver, a `ENTRE_TRONCOS` ou mais uns dos outros. */
export function troncosDoLago(b: Bacia, semente: number): readonly TroncoDoFundo[] {
  const feitos = TRONCOS.get(b);
  if (feitos) return feitos;
  const out: TroncoDoFundo[] = [];
  TRONCOS.set(b, out);
  if (fundoDoLago(b, semente) !== 'lodo') return out;
  const r = sorteio(Math.floor(hash2(b.gx, b.gz, (SAL.tronco + semente) | 0) * 2 ** 31)), u = (r(), r());
  const quantos = Math.min(ATE.filter((ate) => u >= ate).length, Math.ceil(b.raioLago / RAIO_POR_TRONCO));
  // Na água turva o afundado não se veria.
  let ha = b.pantano ? TIPOS.filter((t) => t.tipo !== 'afundado') : TIPOS;
  // Sem lugar, tenta os curtos; se nem o primeiro coube, desiste do lago.
  for (let k = 0; k < (out.length ? quantos : 1) * TENTATIVAS && out.length < quantos; k++) {
    const t = sortearTronco(b, ha, r, semente, 1 - (k % TENTATIVAS) / TENTATIVAS);
    if (!t || out.some((o) => entreTroncos(o, t) < ENTRE_TRONCOS)) continue;
    out.push(t);
    if (ha.length > 1) ha = ha.filter((o) => o.tipo !== t.tipo);
  }
  return out;
}

/** O meio do tronco e os três eixos do molde, já na escala. */
function lugarDoTronco({ a, b, raio }: TroncoDoFundo): { x: number; y: number; z: number; eixos: [V3, V3, V3] } {
  const longo = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (2 * TRONCO_DO_FUNDO.meio);
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2, eixos: aoLongo(a, b, raio / TRONCO_DO_FUNDO.raio, longo) };
}

/** O eixo desenhado do tronco, do pé à ponta: x, y, z e o raio em cada ponto. */
export function eixoDoTronco(t: TroncoDoFundo): number[][] {
  const { x, y, z, eixos } = lugarDoTronco(t);
  return EIXOS_DO_TRONCO[t.variante].map(({ centro, raio }) => [...[x, y, z].map((v, e) => v + centro.reduce((n, c, i) => n + c * eixos[i][e], 0)), (raio * t.raio) / TRONCO_DO_FUNDO.raio]);
}

/** De quantas partes de cada trecho do eixo se lê o que passa da água. */
const PARTES = 5;
function pontosDoEixo(t: TroncoDoFundo): number[][] {
  const eixo = eixoDoTronco(t);
  return Array.from({ length: (eixo.length - 1) * PARTES + 1 }, (_, k) => {
    const s = Math.min(eixo.length - 2, Math.floor(k / PARTES)), f = k / PARTES - s;
    return eixo[s].map((v, e) => v + (eixo[s + 1][e] - v) * f);
  });
}

/** O trecho do tronco em que se anda: o que passa da água, se é comprido o bastante. O toco não sustenta. */
export function troncoQueSustenta(t: TroncoDoFundo): FormaCaida | null {
  if (t.tipo === 'toco' || t.tipo === 'afundado') return null;
  const fora = pontosDoEixo(t).filter(([, y, , raio]) => y + raio >= t.agua.nivel + FORA_PARA_ANDAR);
  if (fora.length < 2) return null;
  const [x0, y0, z0] = fora[0], [x1, y1, z1] = fora[fora.length - 1], raio = fora.reduce((n, p) => n + p[3], 0) / fora.length;
  if (Math.hypot(x1 - x0, z1 - z0) < TRECHO_DE_APOIO) return null;
  return { tipo: 'antiga', x0, y0, z0, x1, y1, z1, raio, altura: ALTURA_DO_APOIO, naAgua: true };
}

/** Quanto (u, no plano) o eixo desenhado se afasta da linha do apoio `f`, no trecho dela. */
export function foraDoEixo(t: TroncoDoFundo, f: FormaCaida): number {
  const e = pontosDoEixo(t), dx = f.x1 - f.x0, dz = f.z1 - f.z0, l2 = dx * dx + dz * dz;
  return Math.max(0, ...e.filter(([x, , z]) => { const k = ((x - f.x0) * dx + (z - f.z0) * dz) / l2; return k >= 0 && k <= 1; }).map(([x, , z]) => distAoSegmento(x, z, f.x0, f.z0, f.x1, f.z1)));
}

/** Os lugares da grade de `forma` cujo ponto cai no retângulo. */
function* lugares(forma: keyof typeof PASSO, x0: number, z0: number, x1: number, z1: number, semente: number): Generator<{ x: number; z: number; r: (n: number) => number }> {
  const p = PASSO[forma];
  for (let i = Math.floor(x0 / p); i <= Math.floor(x1 / p); i++) for (let k = Math.floor(z0 / p); k <= Math.floor(z1 / p); k++) {
    const l = lugar(forma, i, k, semente);
    if (l.x >= x0 && l.x < x1 && l.z >= z0 && l.z < z1) yield l;
  }
}

/** Os troncos do fundo com o centro no retângulo. */
export function troncosDoFundo(x0: number, z0: number, x1: number, z1: number, semente: number): TroncoDoFundo[] {
  return baciasDoRelevo(x0, z0, x1, z1, semente).flatMap((b) => troncosDoLago(b, semente)).filter(({ a, b }) => {
    const x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2;
    return x >= x0 && x < x1 && z >= z0 && z < z1;
  });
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

/** Os três eixos de uma peça comprida que aponta de `a` a `b`, na escala; `longo`, a do comprimento. */
function aoLongo(a: V3, b: V3, escala: number, longo = escala): [V3, V3, V3] {
  const x = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), z = unit(cruz(x, [0, 1, 0])), y = cruz(z, x);
  return [x, y, z].map((e, i) => e.map((v) => v * (i ? escala : longo))) as [V3, V3, V3];
}
const girado = (a: number, largo: number, alto: number): [V3, V3, V3] => {
  const c = Math.cos(a) * largo, s = Math.sin(a) * largo;
  return [[c, 0, s], [0, alto, 0], [-s, 0, c]];
};

function pecasDoFundo(x0: number, z0: number, x1: number, z1: number, semente: number): Peca[] {
  const out: Peca[] = [];
  for (const t of troncosDoFundo(x0, z0, x1, z1, semente)) {
    const { x, y, z, eixos } = lugarDoTronco(t);
    // O eixo torto, trecho a trecho: quem nada desvia do que se vê.
    const eixo = eixoDoTronco(t);
    const trechos = eixo.slice(1).flatMap(([bx, , bz], k) => [eixo[k][0], eixo[k][2], bx, bz, eixo[k][3]]);
    out.push({ forma: 'tronco', variante: t.variante, x, y, z, eixos, cor: entre(MADEIRA, t.tom), agua: t.agua, tronco: trechos, apoio: troncoQueSustenta(t) });
  }
  for (const { x, z, r } of lugares('galho', x0, z0, x1, z1, semente)) {
    const no = noLodo('galho', x, z, semente, r(3) / CHANCE_DO_GALHO, 0.25);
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
  const f: FundoVivo = { posicoes: new Float32Array(3 * total), normais: new Int8Array(4 * total), cores: new Uint8Array(4 * total), uvs: new Float32Array(2 * total), fundo: new Float32Array(3 * total), indices: new Uint32Array(faces), solidos: 0, troncos: Float32Array.from(pecas.flatMap((p) => p.tronco ?? [])), apoios: pecas.flatMap((p) => p.apoio ?? []) };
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

/** Onde a peça está: o centro e, no tronco, também cada ponto do eixo. */
const pontosDa = ({ x, z, tronco: t = [] }: Peca): Array<[number, number]> => {
  const out: Array<[number, number]> = [[x, z]];
  for (let i = 0; i < t.length; i += 5) out.push([t[i], t[i + 1]], [t[i + 2], t[i + 3]]);
  return out;
};

/** O fundo vivo do chunk `(cx, cz)`, ou `null` sem nenhum. `solta`: a água editada (cratera, aterro) tira o fundo de onde ela passa. */
export function fundoVivoDoChunk(cx: number, cz: number, semente: number, solta?: (x: number, z: number) => number): FundoVivo | null {
  const L = TAMANHO_CHUNK, x0 = cx * L, z0 = cz * L;
  if (!aguaPodeTocarArea(x0, z0, L, L, semente)) return null;
  const pecas = pecasDoFundo(x0, z0, x0 + L, z0 + L, semente).filter((p) => !solta || !pontosDa(p).some(([x, z]) => solta(x, z) > 0));
  return pecas.length ? fundir(pecas, x0, z0, semente) : null;
}
