/**
 * A COR DO CHÃO num ponto, como ela está agora: o que o capim, a terra, a areia, a pedra, a folha, a lama e a neve de lá mostram,
 * na média de um palmo. É a versão de processador das contas dos shaders do chão (`terra_view`, `cor_grama`, `chao_view`), e as
 * cores que os dois usam moram aqui. Serve a quem precisa saber que cor há no lugar, não pintá-lo. Cores em luz linear. Lógica pura.
 */
import SUPERFICIE from '../../../dados/superficie.json';
import { hexParaRgb01, misturarRgb, paraLinear, type Rgb } from './cor';
import { clamp01, smoothstep } from './rng';
import { mul } from './v3';

/** A terra nua de cada lugar. */
export const TERRA = { campo: '#8a7154', mata: '#a37e5b', fechada: '#b18f6d', rocha: '#7c7264' } as const;
/** O tom da grama (negativo na sombra da copa) em que a mata é fechada. */
export const FECHADA = 1.15;
/** A lama da beira, no chão e na casca: uma cor só. */
export const COR_TERRA_MOLHADA = '#5b4733';
/** A rocha lavada, e a da fenda ou molhada. */
export const COR_LAJE = '#a19f98', COR_LAJE_ESCURA = '#57565a';
/** O cascalho e a areia da praia, e o fundo sob a água. */
export const COR_PRAIA = '#b3a07a', COR_LEITO = '#9d9c8e', COR_LIMO = '#77784f';
/** As duas cores (luz linear) de cada fundo de lago; a areia tem uma só. */
export const COR_DO_FUNDO = {
  folhas: [[0.09, 0.06, 0.03], [0.24, 0.17, 0.08]], plantas: [[0.42, 0.37, 0.22], [0.16, 0.2, 0.08]], pedra: [[0.3, 0.3, 0.26], [0.4, 0.38, 0.3]], areia: [[0.62, 0.53, 0.34], [0.62, 0.53, 0.34]],
} as const satisfies Record<string, readonly [Rgb, Rgb]>;
/** O chão de pedra da serra, quente e perto da terra: o cinza azulado, em mancha entre o capim, parecia água, e a tinta fria do gramado também. No escuro e no claro. */
export const COR_DA_SERRA = ['#857f74', '#968c7c'] as const;

/** O que a sombra do bosque faz ao capim, e a mancha larga do campo, na funda e na clara. */
export const BOSQUE: Rgb = [0.42, 0.52, 0.4], CAMPINA: readonly [Rgb, Rgb] = [[0.72, 0.84, 1.05], [1.12, 1, 0.95]];
/** O tom do cartão pintado, na média: a cor sem lâmina o desconta; e quanto a variação dos fios ainda a escurece. */
export const LAMINA_FUNDO_TOM = 0.85, LAMINA_VARIA_TOM = 0.93;
/** A altura da lâmina em que o piso do gramado tira a cor. */
export const PISO_DO_GRAMADO = 0.3;
/** A folha podre. */
export const COR_PODRE: Rgb = [0.075, 0.043, 0.022];
/** O chão escurece entre estas umidades, e a terra nua, além disso, fica destas partes da cor. */
export const MOLHA: readonly [number, number] = [0.02, 0.35], TERRA_MOLHADA_X: Rgb = [0.64, 0.61, 0.6];

/** O que há num ponto do chão. Tudo de 0 a 1, menos onde se diz. */
export interface LugarDoChao {
  /** Coberto de capim. */
  capim: boolean;
  /** A mancha quente (1) ou fria (0) dele; negativa na sombra do bosque. E a mancha larga do campo, funda (0) ou clara (1). */
  quente: number;
  campina: number;
  /** Os pesos do bioma. */
  terra: number;
  rocha: number;
  mata: number;
  campo: number;
  /** Quanto é terra nua de trilha ou de clareira. */
  nua: number;
  /** Laje de pedra por cima. */
  laje: boolean;
  umidade: number;
  lama: number;
  areia: number;
  folhas: number;
  /** Quanto as folhas já apodreceram. */
  podre: number;
  queimado: number;
  neve: number;
  /** Água por cima. */
  agua: boolean;
}

/** O fundo da água num ponto, de 0 a 1: `quanto` dele já tomou o lugar do chão da margem, e o que há nele. O que sobra é o cascalho do rio. */
export interface FundoDaAgua { readonly quanto: number; /** Lodo e brejo. */ readonly lama: number; readonly folhas: number; readonly plantas: number; readonly pedra: number; readonly areia: number; /** Rocha rachada, na margem também. */ readonly laje: number }
export const SEM_FUNDO: FundoDaAgua = { quanto: 0, lama: 0, folhas: 0, plantas: 0, pedra: 0, areia: 0, laje: 0 };

/** O capim da estação: os números que o desenho dele usa agora. */
export interface CapimDeAgora {
  readonly a: Readonly<Rgb>;
  readonly b: Readonly<Rgb>;
  readonly variacao: number;
  readonly matiz: number;
  readonly baseTom: number;
  readonly baseCor: Readonly<Rgb>;
  readonly pontaTom: number;
  readonly molhado: number;
  readonly fria: Readonly<Rgb>;
  readonly morna: Readonly<Rgb>;
  readonly mancha: number;
  /** A tinta da estação no chão. */
  readonly tinta: Readonly<Rgb>;
}

const linear = (hex: string): Rgb => hexParaRgb01(hex).map(paraLinear) as Rgb;
const terra = { campo: linear(TERRA.campo), mata: linear(TERRA.mata), fechada: linear(TERRA.fechada), rocha: linear(TERRA.rocha) };
const MOLHADA = linear(COR_TERRA_MOLHADA), PRAIA = linear(COR_PRAIA), LEITO = linear(COR_LEITO), LIMO = linear(COR_LIMO), LAJE = linear(COR_LAJE), FENDA = linear(COR_LAJE_ESCURA);
const SERRA = COR_DA_SERRA.map(linear) as [Rgb, Rgb];
/** A folha caída e a cinza da queimada, na média do que se vê: cada uma tem muitas cores. */
const FOLHA: readonly [Rgb, Rgb] = [linear('#8a5f33'), linear('#6d4a2a')], CINZA = linear('#231f1c');
const NEVE = SUPERFICIE.visual.neve.cor as Rgb, UMIDA = SUPERFICIE.visual.umidade;
const SEM_TINTA: Rgb = [1, 1, 1];

const vezes = (a: Readonly<Rgb>, b: Readonly<Rgb>): Rgb => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

/** O capim no ponto `altura` (0 a 1) da lâmina: a conta de `corMediaDaGrama`. */
export function corDoCapim(l: Readonly<LugarDoChao>, g: CapimDeAgora, altura: number): Rgb {
  const mancha = misturarRgb(SEM_TINTA, misturarRgb(g.fria, g.morna, Math.max(0, l.quente)), g.mancha);
  let cor = vezes(vezes(misturarRgb(g.a, g.b, 0.5), misturarRgb(SEM_TINTA, mancha, g.matiz)), misturarRgb(SEM_TINTA, BOSQUE, clamp01(-l.quente)));
  cor = vezes(cor, misturarRgb(mul(misturarRgb(SEM_TINTA, g.baseCor, g.matiz), g.baseTom), [g.pontaTom, g.pontaTom, g.pontaTom], altura));
  return mul(vezes(cor, misturarRgb(CAMPINA[0], CAMPINA[1], l.campina)), LAMINA_FUNDO_TOM * (1 + (LAMINA_VARIA_TOM - 1) * g.variacao) * (1 - g.molhado * l.umidade));
}

/** O que a umidade tira da cor do chão sem capim. */
export function doMolhado(umidade: number, nua: number): Rgb {
  const q = smoothstep(MOLHA[0], MOLHA[1], umidade);
  return vezes(misturarRgb(SEM_TINTA, UMIDA.cor as Rgb, q * UMIDA.forca), misturarRgb(SEM_TINTA, TERRA_MOLHADA_X, nua * q));
}

/** Sem capim: a terra do lugar, e o que a cobre. */
function corNua(l: Readonly<LugarDoChao>, g: CapimDeAgora): Rgb {
  const mata = l.mata / Math.max(l.mata + l.campo, 1e-3), funda = mata * smoothstep(0, FECHADA, -l.quente);
  let cor = misturarRgb(misturarRgb(terra.campo, terra.mata, smoothstep(0, 0.8, mata)), terra.fechada, funda);
  cor = misturarRgb(misturarRgb(cor, terra.rocha, smoothstep(0.03, 0.35, l.rocha)), misturarRgb(SERRA[0], SERRA[1], 0.5), smoothstep(0.35, 0.75, l.rocha));
  cor = misturarRgb(cor, PRAIA, l.areia);
  cor = misturarRgb(cor, MOLHADA, smoothstep(0.1, 0.7, l.lama));
  return vezes(vezes(cor, doMolhado(l.umidade, l.nua)), g.tinta);
}

/** A terra do fundo, sem a água por cima: a média do que `terreno_relevo_view` pinta ali. */
export function corDoFundo(f: FundoDaAgua): Rgb {
  const doLago = (['folhas', 'plantas', 'pedra', 'areia'] as const).map((n) => [f[n], misturarRgb(COR_DO_FUNDO[n][0], COR_DO_FUNDO[n][1], 0.5)] as const);
  const cor = mul(misturarRgb(LEITO, LIMO, 0.1), 1 - Math.min(1, doLago.reduce((s, [q]) => s + q, 0)));
  for (const [q, c] of doLago) for (let i = 0; i < 3; i++) cor[i] += q * c[i];
  return misturarRgb(cor, misturarRgb(mul(MOLHADA, 0.65), mul(LIMO, 0.7), 0.15), f.lama * 0.75);
}

/** É o capim que se vê ali, e não a neve ou a cinza sobre ele? */
export const capimAVista = (l: Readonly<LugarDoChao>): boolean => l.capim && !l.laje && !l.agua && l.neve < 0.15 && l.queimado < 0.5;
/** A folha e a pedra no chão encharcado perdem esta parte da cor. */
export const FOLHA_MOLHADA = 0.4, PEDRA_MOLHADA = 0.35;

/** As cores que se veem no ponto: o escuro e o claro do que há ali (o pé e a ponta do capim, as duas folhas, a pedra e a fenda). */
export function coresDoChao(l: Readonly<LugarDoChao>, g: CapimDeAgora): [Rgb, Rgb] {
  let duas: [Rgb, Rgb];
  if (l.agua) duas = [mul(LEITO, 0.45), mul(LEITO, 0.75)];
  else if (l.laje) duas = [misturarRgb(FENDA, LAJE, 0.45), LAJE].map((c) => mul(c, 1 - PEDRA_MOLHADA * smoothstep(MOLHA[0], MOLHA[1], l.umidade))) as [Rgb, Rgb];
  else if (l.capim) duas = [corDoCapim(l, g, PISO_DO_GRAMADO), corDoCapim(l, g, 0.85)];
  else {
    const nua = corNua(l, g), quanto = smoothstep(0.25, 0.8, l.folhas);
    duas = [mul(nua, 0.86), mul(nua, 1.1)];
    if (quanto > 0) duas = duas.map((c, i) => misturarRgb(c, mul(misturarRgb(FOLHA[1 - i], COR_PODRE, l.podre * 0.8), 1 - FOLHA_MOLHADA * l.umidade), quanto * 0.75)) as [Rgb, Rgb];
  }
  if (l.agua) return duas;
  const neve = smoothstep(0, 0.35, l.neve);
  return duas.map((c) => misturarRgb(misturarRgb(c, CINZA, l.queimado), NEVE, neve)) as [Rgb, Rgb];
}
