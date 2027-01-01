/**
 * O FUNDO VIVO DE UM CHUNK: o que há no fundo dos lagos (`fundo_lago`), numa malha só, já no lugar, montada no Worker.
 * No lodo, poucos troncos encharcados, galhos, moitas de alga e lentilha-d'água na beira; na mata, folhas caídas; no
 * campo, plantas de fita e de folha larga; na serra, pedras; na areia, seixos.
 *
 * Os troncos são de cada lago (`troncosDoLago`): quantos, de que tipo e longe uns dos outros. O que sai da água
 * sustenta quem sobe nele (`apoios`), sem barrar quem nada, e é a única parte que existe também no Artístico (`fora`).
 * As outras formas têm a sua grade de mundo e nascem em manchas. Tudo nasce no chunk do centro dela e sai igual do
 * vizinho, que a planta e o seixo leem para não nascer por dentro de uma pedra: a divisa não corta nada.
 */
import { TAMANHO_CHUNK } from './campo';
import type { AguaFixa, Bacia } from './hidrografia';
import { FUNDOS, fundoDoLago, fundosEm, mesmoLago, type Fundo } from './fundo_lago';
import { aguaComBordaEm, aguaPodeTocarArea, alturaProcedural, baciasDoRelevo, lagoDoRelevo } from './relevo';
import { hash2, ruidoValor, smoothstep } from './ruido';
import { MOLDES_DO_FUNDO, EIXOS_DO_TRONCO, FEITIOS_DEITADOS, FEITIOS_RETOS, LARGURA_DA_PEDRA, PLANTA_LARGA, TOCO, TRONCO_DO_FUNDO, type FormaDoFundo, type MoldeDoFundo } from '../fundo_malha';
import { hexParaRgb01, paraLinear } from '../cor';
import type { FormaCaida } from '../caidas';
import { distAoSegmento, naFaixa, sorteio } from '../rng';
import { TAU } from '../vec';
import { cruz, unit, type V3 } from '../v3';

/**
 * A malha do fundo de um chunk, a partir do canto dele. `fundo`, de três em três: quanto o vértice está acima do
 * leito, quanto está abaixo do nível da água (negativo fora dela) e a turbidez, somada a `BOIA` no que boia e a `MOLE`
 * no que a água balança.
 */
export interface MalhaDoFundo {
  posicoes: Float32Array;
  normais: Int8Array;
  cores: Uint8Array;
  uvs: Float32Array;
  fundo: Float32Array;
  /** A cor da água sobre o vértice (quanto de lodo e de folhas), de 0 a 255, de quatro em quatro; os outros dois, 0. */
  tinta: Uint8Array;
  indices: Uint32Array;
  /** Quantos índices, do começo, são de tronco, galho e pedra: só eles fazem sombra. */
  solidos: number;
}
export interface FundoVivo extends MalhaDoFundo {
  /** O que barra quem nada, tronco e pedra, em trechos retos, de cinco em cinco: as duas pontas (x, z de mundo) e o raio. */
  barreiras: Float32Array;
  /** O que sai da água nos troncos em que se anda (`troncoQueSustenta`). */
  apoios: FormaCaida[];
  /** Só a casca dos troncos que sai da água, para o Artístico; `null` sem nenhum. */
  fora: MalhaDoFundo | null;
}
export const BOIA = 2, MOLE = 4;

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
  /** O leito sob o meio da peça; o do tronco, comprido, se lê ponto a ponto. */
  chao?: number;
  /** Quanto (u por u, em x e z) o leito sobe em volta da pedra: na margem íngreme ela se pintaria com água de mais por cima. */
  sobe?: readonly [number, number];
  /** A cápsula que cobre a pedra: as duas pontas (x, z) e o raio. */
  corpo?: readonly [number, number, number, number, number];
  /** Só tronco e pedra: os trechos que barram (`FundoVivo.barreiras`), e o apoio do tronco. */
  barra?: readonly number[];
  apoio?: FormaCaida | null;
}

/** De quanto em quanto (u) cada forma pode nascer; a pedra, o grupo dela. */
const PASSO: Readonly<Record<Exclude<FormaDoFundo, 'tronco'>, number>> = { galho: 1.8, alga: 0.7, lentilha: 0.45, folha: 0.74, planta: 0.6, pedra: 2.4, seixo: 0.95 };
const SAL: Readonly<Record<FormaDoFundo, number>> = { tronco: 71011, galho: 71023, alga: 71039, lentilha: 71059, folha: 71081, planta: 71089, pedra: 71119, seixo: 71129 };
/** A chance da forma num lugar todo de cada fundo; sem número, ela não nasce ali. */
const CHANCE: Readonly<Record<FormaDoFundo, Partial<Record<Fundo, number>>>> = {
  tronco: { lodo: 1, folhas: 1 },
  galho: { lodo: 0.6, folhas: 0.34, areia: 0.12 },
  alga: { lodo: 1 },
  lentilha: { lodo: 1 },
  folha: { folhas: 1 },
  planta: { plantas: 1, pedra: 0.12, areia: 0.07 },
  pedra: { pedra: 0.6 },
  seixo: { pedra: 0.9, areia: 0.75, plantas: 0.1 },
};
const MAIOR_CHANCE = Object.fromEntries(Object.entries(CHANCE).map(([f, c]) => [f, Math.max(...Object.values(c))])) as Record<FormaDoFundo, number>;
/** Como o tronco está no lago: no fundo, com uma ponta de fora, encalhado à flor d'água ou de pé (o toco). */
export type TipoDeTronco = 'afundado' | 'encostado' | 'flutua' | 'toco';
/** De cada tipo: a parte dos sorteios, o comprimento e o raio (u) e quanto (u) o eixo sai da água. O do toco vai do leito ao alto. */
const TIPOS: readonly { tipo: TipoDeTronco; parte: number; longo: readonly [number, number]; raio: readonly [number, number]; sai: readonly [number, number] }[] = [
  { tipo: 'encostado', parte: 0.34, longo: [1.9, 4.3], raio: [0.1, 0.23], sai: [0.08, 0.6] },
  { tipo: 'flutua', parte: 0.24, longo: [2.8, 5], raio: [0.15, 0.24], sai: [0, 0.08] },
  { tipo: 'toco', parte: 0.2, longo: [0, 0], raio: [0.14, 0.27], sai: [0.12, 0.5] },
  { tipo: 'afundado', parte: 0.22, longo: [1.5, 4], raio: [0.09, 0.2], sai: [0, 0] },
];
/** Quantos troncos o lago de cada fundo tem, pelo sorteio dele: a parte dos lagos com até 0, 1, 2 e 3 (o resto, um a mais), e quanto (u) de raio cada um pede. Nos outros fundos, nenhum. */
const ATE: Partial<Record<Fundo, readonly number[]>> = { lodo: [0.1, 0.36, 0.68, 0.88], folhas: [0.42, 0.85] };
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
const RASO: Readonly<Record<FormaDoFundo, number>> = { tronco: 0.16, galho: 0.12, alga: 0.1, lentilha: 0.03, folha: 0.04, planta: 0.1, pedra: 0.09, seixo: 0.04 };
/** Quanto (u) o que está deitado passa do leito, que se lê canto a canto: a malha do chão corta por dentro das covas. */
const DEITADA = 0.016;
/** A pedra: a meia medida (u) da maior do grupo, quanto da fundura o alto dela toma e quantas menores ficam ao lado. */
const PEDRA = { raio: [0.26, 1.15], daFundura: 0.62, menores: 3.4 } as const;
/** A fundura (u) a partir da qual a pedra cresce, e quanto: no lago do alto há lugar. */
const PEDRA_FUNDA = { de: 0.6, ate: 1.3, cresce: 0.35 } as const;
/** A parte das pedras que é laje partida em duas, a partir de que meia medida (u): pequena, cada metade viraria um cubo. */
const LAJE_PARTIDA = { parte: 0.14, de: 0.6, alto: 0.6 } as const;
/** Até onde (u) uma pedra fica do lugar do grupo dela, com folga. */
const GRUPO = 3;
/** A pedra menor que isto (u) não barra quem nada. */
const PEDRA_QUE_BARRA = 0.3;
/** Água turva a partir da qual só aparece o que chega perto da superfície. */
const TURVA = 0.35;
/** A lentilha fica até esta distância (u) da beira, e a este tanto da superfície, sob o nenúfar. */
const LENTILHA_ATE = 2.1;
const NA_SUPERFICIE = 0.006;

const linear = (hex: string): V3 => hexParaRgb01(hex).map(paraLinear) as V3;
const ALGA: readonly [V3, V3] = [linear('#5c7a2a'), linear('#a9c24a')];
const LENTILHA: readonly [V3, V3] = [linear('#6c9a30'), linear('#9fc247')];
const MADEIRA: readonly [V3, V3] = [[0.75, 0.72, 0.68], [1.1, 1.08, 1.05]];
const FITA: readonly [V3, V3] = [linear('#6f9f3e'), linear('#b4d765')], LARGA: readonly [V3, V3] = [linear('#5b8a3a'), linear('#93b552')];
const PEDRA_COR: readonly [V3, V3] = [[0.74, 0.76, 0.78], [1.08, 1.04, 0.96]], SECA: readonly [V3, V3] = [[0.72, 0.7, 0.68], [1.2, 1.12, 1]];
const entre = (de: readonly [V3, V3], t: number): V3 => de[0].map((v, i) => v + (de[1][i] - v) * t) as V3;

/** Os sorteios de um lugar da grade da `forma`: o ponto e a sequência de números dele. */
function lugar(forma: keyof typeof PASSO, i: number, k: number, semente: number): { x: number; z: number; r: (n: number) => number } {
  const s = (SAL[forma] + semente) | 0, r = (n: number): number => hash2(i, k, s + n);
  return { x: (i + 0.15 + 0.7 * r(1)) * PASSO[forma], z: (k + 0.15 + 0.7 * r(2)) * PASSO[forma], r };
}

/** A água do ponto, se ali cabe a `forma` e o fundo a pede o bastante para o sorteio `chance`. */
function noFundo(forma: FormaDoFundo, x: number, z: number, semente: number, chance: number, dentro: number): { agua: AguaFixa; borda: number; chao: number } | null {
  if (chance >= MAIOR_CHANCE[forma]) return null;
  const { agua, borda } = aguaComBordaEm(x, z, semente);
  if (!agua || borda < dentro) return null;
  const chao = alturaProcedural(x, z, semente);
  if (agua.nivel - chao < RASO[forma]) return null;
  const fundos = fundosEm(x, z, agua, semente);
  return FUNDOS.reduce((n, f) => n + fundos[f] * (CHANCE[forma][f] ?? 0), 0) > chance ? { agua, borda, chao } : null;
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
  const no = noFundo('tronco', x, z, semente, 0.5, 0.5);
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
  const ate = ATE[fundoDoLago(b, semente)];
  if (!ate) return out;
  const r = sorteio(Math.floor(hash2(b.gx, b.gz, (SAL.tronco + semente) | 0) * 2 ** 31)), u = (r(), r());
  const quantos = Math.min(ate.filter((a) => u >= a).length, Math.ceil(b.raioLago / RAIO_POR_TRONCO));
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

/** A folga (u) do corpo de quem nada até a casca do tronco ou a pedra. */
const FOLGA_DO_BICHO = 0.1;
/** O tronco e a pedra são beira a pique: a água abre em volta deles tantas vezes mais depressa que na margem, e o peixe nasce perto. */
const A_PIQUE = 5;
/** A distância (u) `borda` do ponto à beira da água, > 0 nela, com os troncos e as pedras do fundo (`FundoVivo.barreiras`) valendo de beira: quem nada não os atravessa. */
export function bordaComBarreiras(x: number, z: number, borda: number, barreiras: Iterable<ArrayLike<number>>): number {
  if (borda <= 0) return borda;
  for (const t of barreiras) for (let i = 0; i < t.length; i += 5) {
    borda = Math.min(borda, A_PIQUE * (distAoSegmento(x, z, t[i], t[i + 1], t[i + 2], t[i + 3]) - t[i + 4] - FOLGA_DO_BICHO));
  }
  return borda;
}

/** A água dos bichos com os troncos e as pedras de `fundo` dentro: ninguém nasce neles nem os atravessa. */
export function comBarreiras<M extends { borda(x: number, z: number): number }>(m: M, fundo: () => { barreiras(): Iterable<Float32Array> } | null | undefined): M & { barraNaAgua(x: number, z: number): boolean } {
  const barreiras = (): Iterable<Float32Array> => fundo()?.barreiras() ?? [];
  return {
    ...m,
    borda: (x, z) => bordaComBarreiras(x, z, m.borda(x, z), barreiras()),
    barraNaAgua: (x, z) => bordaComBarreiras(x, z, 1, barreiras()) < 0,
  };
}

/** Os três eixos de uma peça comprida que aponta de `a` a `b`, na escala; `longo`, a do comprimento. */
function aoLongo(a: V3, b: V3, escala: number, longo = escala): [V3, V3, V3] {
  const x = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), z = unit(cruz(x, [0, 1, 0])), y = cruz(z, x);
  return [x, y, z].map((e, i) => e.map((v) => v * (i ? escala : longo))) as [V3, V3, V3];
}
const girado = (a: number, largo: number, alto: number, fundo = largo): [V3, V3, V3] => {
  const c = Math.cos(a), s = Math.sin(a);
  return [[c * largo, 0, s * largo], [0, alto, 0], [-s * fundo, 0, c * fundo]];
};

/** As pedras dos grupos com o lugar no retângulo, em grupos soltos: uma maior e até três menores encostadas nela, sempre debaixo d'água. */
function pedras(x0: number, z0: number, x1: number, z1: number, semente: number): Peca[] {
  const out: Peca[] = [];
  const por = (x: number, z: number, raio: number, chance: number, q: (n: number) => number): number => {
    const no = noFundo('pedra', x, z, semente, chance, 0.3);
    if (!no) return 0;
    const prof = no.agua.nivel - no.chao, s = Math.min(raio * (1 + PEDRA_FUNDA.cresce * smoothstep(PEDRA_FUNDA.de, PEDRA_FUNDA.ate, prof)), 0.7 * no.borda);
    if (s < 0.12) return 0;
    const partida = LAJE_PARTIDA.parte > q(1) && s > LAJE_PARTIDA.de, variante = partida ? LARGURA_DA_PEDRA.length - 1 : Math.floor(q(5) * (LARGURA_DA_PEDRA.length - 1));
    const giro = q(2) * TAU, alto = Math.min(s * (0.42 + 0.3 * q(3)) * (partida ? LAJE_PARTIDA.alto : 1), PEDRA.daFundura * prof);
    const sobe = [[s, 0], [0, s]].map(([a, b]) => (alturaProcedural(x + a, z + b, semente) - alturaProcedural(x - a, z - b, semente)) / (2 * s)) as [number, number];
    // A cápsula cobre a pedra: o meio comprimento menos a meia largura, para cada lado.
    const largo = s * LARGURA_DA_PEDRA[variante], dx = Math.cos(giro) * (s - largo), dz = Math.sin(giro) * (s - largo), corpo = [x - dx, z - dz, x + dx, z + dz, largo] as const;
    // Na encosta ela se enterra para não ficar de pé no ar do lado de baixo.
    const y = no.chao - Math.min(0.5 * alto, 0.6 * s * Math.hypot(...sobe));
    out.push({ forma: 'pedra', variante, x, y, z, eixos: girado(giro, s, alto), cor: entre(PEDRA_COR, q(4)), agua: no.agua, chao: no.chao, sobe, corpo, barra: s < PEDRA_QUE_BARRA ? undefined : corpo });
    return s;
  };
  for (const { x, z, r } of lugares('pedra', x0, z0, x1, z1, semente)) {
    // Muitas pequenas e poucas grandes.
    const s = por(x, z, naFaixa(PEDRA.raio, r(5) ** 1.7), r(3), (n) => r(10 + n));
    for (let m = 0; s > 0 && m < Math.floor(r(4) * PEDRA.menores); m++) {
      const menor = s * (0.24 + 0.32 * r(20 + m)), a = (r(6) + 0.3 * m + 0.12 * r(30 + m)) * TAU, d = s * 0.95 + menor * (0.7 + 0.8 * r(40 + m));
      por(x + Math.cos(a) * d, z + Math.sin(a) * d, menor, 0.3, (n) => r(50 + 10 * m + n));
    }
  }
  return out;
}

/** @soTeste As cápsulas que cobrem as pedras dos grupos com o lugar no retângulo, as miúdas também. */
export const corposDasPedras = (x0: number, z0: number, x1: number, z1: number, semente: number): Array<NonNullable<Peca['corpo']>> => pedras(x0, z0, x1, z1, semente).flatMap((p) => (p.corpo ? [p.corpo] : []));

/** Uma mancha de folhas ou de seixos no leito: um cartão que segue o chão. */
const deitada = (forma: 'folha' | 'seixo', variante: number, x: number, z: number, largo: number, giro: number, sobe: number, cor: V3, no: { agua: AguaFixa; chao: number }): Peca =>
  ({ forma, variante, x, y: DEITADA + 0.012 * sobe, z, eixos: girado(giro, largo, 1), cor, agua: no.agua });

function pecasDoFundo(x0: number, z0: number, x1: number, z1: number, semente: number): Peca[] {
  const out: Peca[] = [];
  for (const t of troncosDoFundo(x0, z0, x1, z1, semente)) {
    const { x, y, z, eixos } = lugarDoTronco(t);
    // O eixo torto, trecho a trecho: quem nada desvia do que se vê.
    const eixo = eixoDoTronco(t);
    const trechos = eixo.slice(1).flatMap(([bx, , bz], k) => [eixo[k][0], eixo[k][2], bx, bz, eixo[k][3]]);
    out.push({ forma: 'tronco', variante: t.variante, x, y, z, eixos, cor: entre(MADEIRA, t.tom), agua: t.agua, barra: trechos, apoio: troncoQueSustenta(t) });
  }
  for (const { x, z, r } of lugares('galho', x0, z0, x1, z1, semente)) {
    const no = noFundo('galho', x, z, semente, r(3), 0.25);
    if (!no) continue;
    // Um em três espeta para fora; na água turva, todos: os do fundo não se veem.
    const turva = (no.agua.turvo ?? 0) > TURVA, espeta = turva || r(4) < 0.33, escala = 0.6 + 0.6 * r(5), giro = r(6) * TAU, prof = no.agua.nivel - no.chao;
    const sobe = espeta ? Math.min(0.9, (prof + 0.12 + 0.2 * r(7)) / (1.2 * escala)) : 0.03, c = Math.sqrt(1 - sobe * sobe);
    const eixos = aoLongo([0, 0, 0], [Math.cos(giro) * c, sobe, Math.sin(giro) * c], escala);
    out.push({ forma: 'galho', variante: Math.floor(r(8) * MOLDES_DO_FUNDO.galho.length), x, y: no.chao + 0.02 + 0.6 * escala * sobe, z, eixos, cor: entre(MADEIRA, r(9)), agua: no.agua, chao: no.chao });
  }
  // As do vizinho também contam: nada nasce por dentro de uma pedra.
  const perto = pedras(x0 - GRUPO, z0 - GRUPO, x1 + GRUPO, z1 + GRUPO, semente);
  const naPedra = (x: number, z: number): boolean => perto.some(({ corpo: b }) => b && distAoSegmento(x, z, b[0], b[1], b[2], b[3]) < b[4]);
  out.push(...perto.filter((p) => p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1));
  for (const { x, z, r } of lugares('alga', x0, z0, x1, z1, semente)) {
    // Em manchas de poucos metros, com água aberta entre elas.
    const mancha = ruidoValor(x / 2.6, z / 2.6, (SAL.alga + semente) | 0);
    if (mancha < 0.45) continue;
    const no = noFundo('alga', x, z, semente, r(3) / Math.min(1, (mancha - 0.45) * 5), 0.15);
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
    const no = noFundo('lentilha', x, z, semente, r(3), 0.05);
    // O tapete é cheio na beira e se desfaz para o meio do lago.
    if (!no || falta > cheio * (1 - no.borda / LENTILHA_ATE)) continue;
    const largo = 0.26 + 0.24 * r(5);
    // O desenho inteiro na água: na beira ele cobriria o barranco.
    if (no.borda < largo) continue;
    out.push({ forma: 'lentilha', variante: 0, x, y: no.agua.nivel + NA_SUPERFICIE * (1 + r(6)), z, eixos: girado(r(7) * TAU, largo, 1), cor: entre(LENTILHA, r(8)), agua: no.agua });
  }
  for (const { x, z, r } of lugares('folha', x0, z0, x1, z1, semente)) {
    // Juntas em montes, ralas entre eles.
    const monte = ruidoValor(x / 3.1, z / 3.1, (SAL.folha + semente) | 0), cheio = 0.1 + 0.9 * smoothstep(0.42, 0.66, monte);
    const no = noFundo('folha', x, z, semente, r(3) / cheio, 0.25);
    if (no) out.push(deitada('folha', Math.floor(2 * r(4)), x, z, 0.42 + 0.3 * r(5), r(6) * TAU, r(7), entre(SECA, r(8)), no));
  }
  for (const { x, z, r } of lugares('planta', x0, z0, x1, z1, semente)) {
    // Em manchas, com o fundo limpo entre elas; a de folha larga tem manchas só dela.
    const mancha = ruidoValor(x / 3.4, z / 3.4, (SAL.planta + semente) | 0), cheia = 0.04 + 0.86 * smoothstep(0.44, 0.58, mancha);
    const no = noFundo('planta', x, z, semente, r(3) / cheia, 0.2);
    if (!no || naPedra(x, z)) continue;
    const larga = ruidoValor(x / 4.2, z / 4.2, (SAL.planta + 7 + semente) | 0) + 0.3 * (r(4) - 0.5) > 0.6, prof = no.agua.nivel - no.chao;
    const largo = (larga ? 0.24 : 0.32) + 0.3 * r(5) ** 1.5, alto = Math.min((0.6 + 0.35 * r(6)) * prof, largo * (larga ? 0.8 : 1.5));
    out.push({ forma: 'planta', variante: larga ? PLANTA_LARGA : r(7) < 0.7 ? 0 : 2, x, y: no.chao, z, eixos: girado(r(8) * TAU, largo, alto), cor: entre(larga ? LARGA : FITA, r(9)), agua: no.agua, chao: no.chao });
  }
  for (const { x, z, r } of lugares('seixo', x0, z0, x1, z1, semente)) {
    const mancha = smoothstep(0.42, 0.62, ruidoValor(x / 2.6, z / 2.6, (SAL.seixo + semente) | 0));
    const no = noFundo('seixo', x, z, semente, r(3) / (0.04 + 0.96 * mancha), 0.2);
    if (no && !naPedra(x, z)) out.push(deitada('seixo', 0, x, z, 0.26 + 0.26 * r(5), r(6) * TAU, r(7), entre(PEDRA_COR, r(8)), no));
  }
  return out;
}

/** As peças numa malha, com o canto em `(x0, z0)`. */
function fundir(pecas: readonly Peca[], x0: number, z0: number, semente: number): MalhaDoFundo {
  const moldes: MoldeDoFundo[] = pecas.map((p) => MOLDES_DO_FUNDO[p.forma][p.variante]);
  const total = moldes.reduce((n, m) => n + m.v.length / 3, 0), faces = moldes.reduce((n, m) => n + m.i.length, 0);
  const f = malhaVazia(total, faces);
  let o = 0, w = 0;
  for (const [q, p] of pecas.entries()) {
    const { v, n, c, uv, i } = moldes[q], [ex, ey, ez] = p.eixos, boia = p.forma === 'lentilha', noChao = p.forma === 'folha' || p.forma === 'seixo', marca = boia ? BOIA : p.forma === 'planta' ? MOLE : 0;
    // A normal pede a escala inversa de cada eixo; os eixos já a trazem uma vez.
    const { lodo, folhas } = fundosEm(p.x, p.z, p.agua, semente), tinta = [lodo, folhas].map((t) => Math.round(255 * t));
    const inverso = p.eixos.map((e) => 1 / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2));
    for (const a of i) f.indices[w++] = o + a;
    if (p.forma === 'tronco' || p.forma === 'galho' || p.forma === 'pedra') f.solidos = w;
    for (let a = 0; a < v.length; a += 3, o++) {
      const [x, alto, z] = [0, 1, 2].map((e) => v[a] * ex[e] + v[a + 1] * ey[e] + v[a + 2] * ez[e] + (e === 0 ? p.x : e === 1 ? p.y : p.z));
      const [sx, sz] = p.sobe ?? [0, 0], chao = boia ? alto : p.chao === undefined ? alturaProcedural(x, z, semente) : p.chao + sx * (x - p.x) + sz * (z - p.z), y = noChao ? chao + alto : alto;
      const normal = unit([0, 1, 2].map((e) => n[a] * inverso[0] * ex[e] + n[a + 1] * inverso[1] * ey[e] + n[a + 2] * inverso[2] * ez[e]) as V3);
      f.posicoes.set([x - x0, y, z - z0], 3 * o);
      f.normais.set(normal.map((e) => Math.round(127 * e)), 4 * o);
      f.cores.set([...[0, 1, 2].map((e) => Math.min(255, Math.round(255 * c[a + e] * p.cor[e]))), 255], 4 * o);
      f.uvs.set([uv[(a / 3) * 2], uv[(a / 3) * 2 + 1]], 2 * o);
      f.fundo.set([Math.max(0, y - chao), p.agua.nivel - y, Math.min(1, p.agua.turvo ?? 0) + marca], 3 * o);
      f.tinta.set(tinta, 4 * o);
    }
  }
  return f;
}
const malhaVazia = (vertices: number, indices: number): MalhaDoFundo => ({
  posicoes: new Float32Array(3 * vertices), normais: new Int8Array(4 * vertices), cores: new Uint8Array(4 * vertices), uvs: new Float32Array(2 * vertices), fundo: new Float32Array(3 * vertices), tinta: new Uint8Array(4 * vertices), indices: new Uint32Array(indices), solidos: 0,
});

/** Quanto (u) abaixo do nível a casca ainda se monta no Artístico: a lâmina, que ondula, não abre um vão no pé dela. */
const ABAIXO_DA_LAMINA = 0.05;
/** Do começo de `f`, a malha dos `troncos`, só os triângulos da casca que chegam à superfície; `null` sem nenhum. */
function soOQueSai(f: MalhaDoFundo, troncos: readonly Peca[]): MalhaDoFundo | null {
  const novo = new Map<number, number>(), indices: number[] = [];
  let w = 0;
  for (const p of troncos) {
    const { i, casca = i.length } = MOLDES_DO_FUNDO[p.forma][p.variante] as MoldeDoFundo;
    for (let t = 0; t < casca; t += 3) {
      const tri = [0, 1, 2].map((e) => f.indices[w + t + e]);
      if (tri.some((a) => f.fundo[3 * a + 1] < ABAIXO_DA_LAMINA)) for (const a of tri) indices.push(novo.get(a) ?? (novo.set(a, novo.size), novo.size - 1));
    }
    w += i.length;
  }
  if (!indices.length) return null;
  const m = malhaVazia(novo.size, 0);
  for (const [de, para] of novo) for (const c of ['posicoes', 'normais', 'cores', 'uvs', 'fundo', 'tinta'] as const) {
    const n = m[c].length / novo.size;
    m[c].set(f[c].subarray(n * de, n * de + n), n * para);
  }
  return { ...m, indices: Uint32Array.from(indices), solidos: indices.length };
}

/** Onde a peça está: o centro e, no tronco e na pedra, também as pontas de cada trecho. */
const pontosDa = ({ x, z, barra: t = [] }: Peca): Array<[number, number]> => {
  const out: Array<[number, number]> = [[x, z]];
  for (let i = 0; i < t.length; i += 5) out.push([t[i], t[i + 1]], [t[i + 2], t[i + 3]]);
  return out;
};

/** O fundo vivo do chunk `(cx, cz)`, ou `null` sem nenhum. `solta`: a água editada (cratera, aterro) tira o fundo de onde ela passa. */
export function fundoVivoDoChunk(cx: number, cz: number, semente: number, solta?: (x: number, z: number) => number): FundoVivo | null {
  const L = TAMANHO_CHUNK, x0 = cx * L, z0 = cz * L;
  if (!aguaPodeTocarArea(x0, z0, L, L, semente)) return null;
  const pecas = pecasDoFundo(x0, z0, x0 + L, z0 + L, semente).filter((p) => !solta || !pontosDa(p).some(([x, z]) => solta(x, z) > 0));
  if (!pecas.length) return null;
  // Os troncos vêm primeiro (`pecasDoFundo`).
  const malha = fundir(pecas, x0, z0, semente);
  return { ...malha, barreiras: Float32Array.from(pecas.flatMap((p) => p.barra ?? [])), apoios: pecas.flatMap((p) => p.apoio ?? []), fora: soOQueSai(malha, pecas.filter((p) => p.forma === 'tronco')) };
}
