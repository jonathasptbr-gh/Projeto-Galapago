/**
 * A ASA de uma ave: três segmentos (braço, antebraço e mão) que dobram em Z e uma junta por pena. Nada some nem encolhe:
 * a asa pousada é a mesma do voo, dobrada junto ao corpo. As penas abrem e fecham em leque conforme o punho dobra.
 *
 * No molde ela está aberta e esticada para o lado, no plano do chão. Dentro desse plano, um rumo é o ângulo (graus) a
 * partir do lado do corpo: positivo para a frente, −90 para trás.
 */
import { soma, type V3 } from '../sim/v3';
import { GRAU, TAU } from '../sim/vec';
import { casca, dosDoisLados, pena, type Anel, type Molde, type Preso, type Tom } from './molde';
import type { Osso } from './forma';
import { entre, type Junta } from './pose';

/** Do corpo à ponta: o comprimento (m) e o rumo, aberto e dobrado. */
interface Segmento { readonly nome: 'ombro' | 'cotovelo' | 'punho'; readonly longo: number; readonly aberto: number; readonly dobrado: number }
const SEGMENTOS: readonly Segmento[] = [
  { nome: 'ombro', longo: 0.22, aberto: -10, dobrado: -84 },
  { nome: 'cotovelo', longo: 0.31, aberto: 13, dobrado: 84 },
  { nome: 'punho', longo: 0.23, aberto: -10, dobrado: -91 },
];

/** Uma pena de voo: em que segmento nasce e a que parte dele, o tamanho, o rumo aberta e dobrada, e a altura na pilha (m). */
interface PenaDeVoo { readonly nome: string; readonly seg: number; readonly t: number; readonly longo: number; readonly larg: number; readonly aberta: number; readonly dobrada: number; readonly pilha: number; readonly tom: Tom }

const TERCIARIAS = 4, SECUNDARIAS = 7, PRIMARIAS = 8;
const PENAS: readonly PenaDeVoo[] = [
  ...Array.from({ length: TERCIARIAS }, (_, i) => ({ seg: 0, t: (i + 0.3) / TERCIARIAS, longo: 0.4 - 0.008 * i, larg: 0.135, aberta: -95 + i, dobrada: -97 + 1.5 * i, tom: 'corpo' as Tom })),
  ...Array.from({ length: SECUNDARIAS }, (_, i) => ({ seg: 1, t: (i + 0.4) / SECUNDARIAS, longo: 0.37, larg: 0.12, aberta: -91 + i, dobrada: -95 + 0.8 * i, tom: 'corpo' as Tom })),
  // Da primeira, ao lado das secundárias, à última, que continua a mão.
  ...Array.from({ length: PRIMARIAS }, (_, i) => { const u = i / (PRIMARIAS - 1); return { seg: 2, t: 0.06 + 0.92 * u, longo: 0.38 + 0.1 * Math.sin(u * 2.5), larg: 0.112 - 0.034 * u, aberta: -82 + 68 * u, dobrada: -96 + 3 * u, tom: 'mancha' as Tom }; }),
].map((p, i, todas) => ({ ...p, nome: `pena${i}`, pilha: 0.0022 * (todas.length - i) }));

/** Onde cada segmento começa, a partir do ombro, na asa esquerda; o último é a ponta da mão. */
const NOS: readonly V3[] = SEGMENTOS.reduce<V3[]>((n, { longo, aberto }) => [...n, soma(n[n.length - 1], [Math.cos(aberto * GRAU) * longo, 0, Math.sin(aberto * GRAU) * longo])], [[0, 0, 0]]);
const noSegmento = (i: number, t: number): V3 => [0, 1, 2].map((e) => entre(NOS[i][e], NOS[i + 1][e], t)) as V3;

/** Um ponto da asa esquerda, contado do ombro, no molde; com `s` −1, o da direita. */
const noMolde = (ombro: V3, s: 1 | -1) => ([x, y, z]: V3): V3 => [s * (ombro[0] + x), ombro[1] + y, ombro[2] + z];

/** As juntas das duas asas, com o ombro esquerdo em `ombro`, presas a `pai`. */
export function juntasDaAsa(pai: string, ombro: V3): Record<string, Osso> {
  const juntas: Record<string, Osso> = {};
  dosDoisLados((s, l) => {
    const em = noMolde(ombro, s);
    // O plano da asa inteira: bate, torce e se deita no flanco. As outras juntas dobram dentro dele.
    juntas[`asa${l}`] = { pai, em: em(NOS[0]) };
    SEGMENTOS.forEach(({ nome }, i) => { juntas[nome + l] = { pai: i ? SEGMENTOS[i - 1].nome + l : `asa${l}`, em: em(NOS[i]) }; });
    for (const { nome, seg, t } of PENAS) juntas[nome + l] = { pai: SEGMENTOS[seg].nome + l, em: em(noSegmento(seg, t)) };
  });
  return juntas;
}

/** A meia-largura do braço em cada nó (m): cheio no ombro e fino na mão. */
const GROSSO = [0.052, 0.043, 0.032, 0.012] as const;

export function moldeDaAsa(m: Molde, ombro: V3): void {
  dosDoisLados((s, l) => {
    const em = noMolde(ombro, s), cima: V3 = [0, 1, 0], carne = (i: number, t: number): number => entre(GROSSO[i], GROSSO[i + 1], t);
    for (const { nome, seg, t, longo, larg, aberta, pilha, tom } of PENAS) {
      const raiz = noSegmento(seg, t), rumo: V3 = [Math.cos(aberta * GRAU), 0, Math.sin(aberta * GRAU)], ao = (d: number, y: number): V3 => em([raiz[0] + rumo[0] * d, y, raiz[2] + rumo[2] * d]);
      pena(m, ao(carne(seg, t) * 0.7, pilha * 0.3 - 0.012), ao(longo, pilha - 0.028), larg, cima, nome + l, tom, 'ponta');
      // As coberteiras: duas fileiras por cima da raiz de cada pena, na mesma junta. Vão com ela no leque, e a asa nunca abre vão.
      // Todas nascem dentro do braço: vista de frente, a asa não deixa o fundo passar entre as penas e ele.
      pena(m, ao(0, carne(seg, t) * 0.3 + pilha * 0.2), ao(longo * 0.6, pilha - 0.014), larg * 1.12, cima, nome + l, 'corpo', 'corpo', true);
      pena(m, ao(-0.01, carne(seg, t) * 0.5 + pilha * 0.1), ao(longo * 0.34, pilha - 0.002), larg * 1.15, cima, nome + l, 'dorso', 'dorso', true);
    }
    // O braço de carne na borda da frente.
    SEGMENTOS.forEach(({ nome }, i) => {
      const anel = (t: number, j: Preso, k = 1): Anel => { const c = noSegmento(i, t), r = carne(i, t); return { c: em([c[0], c[1] - 0.002 * i, c[2]]), w: r * k, cima: r * 0.62 * k, j }; };
      casca(m, [anel(-0.1, nome + l, 0.5), anel(0.06, nome + l), anel(0.94, nome + l), anel(1.09, nome + l, 0.45)], 6, 'dorso', undefined, [0, 0, 1]);
    });
  });
}

/** Como a asa está agora. */
export interface Asa {
  /** Quanto cada segmento se ergue acima da linha do corpo (rad), do ombro à mão. */
  readonly ergue: readonly [number, number, number];
  /** Quanto cada segmento está dobrado, de 0 (esticado) a 1 (em Z). */
  readonly dobra: readonly [number, number, number];
  /** Quanto o leque das penas está fechado, de 0 a 1. */
  readonly leque: number;
  /** A frente da asa baixa (positivo) ou erguida (rad). */
  readonly torce?: number;
  /** Quanto a ponta das penas verga para cima (rad). */
  readonly verga?: number;
  /** Quanto ela se deita no flanco, de 0 (no plano do voo) a 1. */
  readonly deita?: number;
}

/** O plano da asa deitado no flanco: cai para o lado, segue a queda do dorso e fecha as pontas sobre o rabo. */
const FLANCO = { cai: -62 * GRAU, segue: -11 * GRAU, fecha: 7 * GRAU, onde: [0.012, 0.012, -0.055] } as const;

/** As juntas das duas asas nessa forma. */
export function asas({ ergue, dobra, leque, torce = 0, verga = 0, deita = 0 }: Asa): Record<string, Junta> {
  const juntas: Record<string, Junta> = {};
  // Quanto cada segmento virou dentro do plano da asa, a partir do molde.
  const virou = SEGMENTOS.map(({ aberto, dobrado }, i) => (dobrado - aberto) * dobra[i] * GRAU);
  dosDoisLados((s, l) => {
    juntas[`asa${l}`] = { d: [s * FLANCO.onde[0] * deita, FLANCO.onde[1] * deita, FLANCO.onde[2] * deita], g: [entre(torce, FLANCO.segue, deita), s * FLANCO.fecha * deita, s * entre(ergue[0], FLANCO.cai, deita)] };
    SEGMENTOS.forEach(({ nome }, i) => {
      // A mão se guarda por baixo do antebraço.
      juntas[nome + l] = { d: [0, i === 2 ? -0.014 * dobra[2] : 0, 0], g: [0, -s * (virou[i] - (i ? virou[i - 1] : 0)), i ? s * (ergue[i] - ergue[i - 1]) : 0] };
    });
    for (const { nome, seg, aberta, dobrada } of PENAS) {
      const v = verga * (0.35 + 0.65 * (seg / 2)), r = aberta * GRAU;
      juntas[nome + l] = { g: [-v * Math.sin(r), -s * ((dobrada - aberta) * leque * GRAU - virou[seg]), s * v * Math.cos(r)] };
    }
  });
  return juntas;
}

/** Da asa `a` à `b`. */
export function misturarAsas(a: Asa, b: Asa, t: number): Asa {
  const tres = (x: Asa['ergue'], y: Asa['ergue']): Asa['ergue'] => [entre(x[0], y[0], t), entre(x[1], y[1], t), entre(x[2], y[2], t)];
  const um = (k: 'torce' | 'verga' | 'deita'): number => entre(a[k] ?? 0, b[k] ?? 0, t);
  return { ergue: tres(a.ergue, b.ergue), dobra: tres(a.dobra, b.dobra), leque: Math.max(0, entre(a.leque, b.leque, t)), torce: um('torce'), verga: um('verga'), deita: um('deita') };
}

/** A asa pousada: em Z, junto ao corpo. */
export const ASA_FECHADA: Asa = { ergue: [0, 0, 0], dobra: [1, 1, 1], leque: 1, deita: 1 };

/** Que parte da batida é a descida, mais rápida que a subida: ali a asa está embaixo. */
export const DESCE = 0.42;
/** Quanto o antebraço, a mão e as penas vêm atrás do ombro (em ciclos): a onda corre do corpo à ponta. */
const ATRASO = [0, 0.05, 0.115, 0.15] as const;

/** A volta da batida: 0 no alto, 0,5 embaixo. */
const volta = (f: number): number => { const u = f - Math.floor(f); return u < DESCE ? (0.5 * u) / DESCE : 0.5 + (0.5 * (u - DESCE)) / (1 - DESCE); };
/** Quão alto o ombro está em `f`: de 1 (no alto) a −1. */
export const altoDaBatida = (f: number): number => Math.cos(volta(f) * TAU);
/** 1 no meio da descida, −1 no meio da subida. */
const desce = (f: number): number => Math.sin(volta(f) * TAU);
/** 0 em toda a descida; na subida, cresce até o meio dela e volta. */
const recolhe = (f: number): number => Math.max(0, -desce(f)) ** 2;

/** A batida em `f` (0 a 1, do alto ao alto): desce aberta e esticada; sobe com o punho dobrado e a mão atrasada, de penas fechadas. */
export function batida(f: number, forca: number): Asa {
  const [, aj, am, ap] = ATRASO, dobra = [0.03 + 0.26 * recolhe(f), 0.04 + 0.36 * recolhe(f - aj * 0.6), 0.04 + 0.5 * recolhe(f - am * 0.6)] as const;
  return {
    ergue: [0.1 + 0.62 * forca * altoDaBatida(f), 0.06 + 0.8 * forca * altoDaBatida(f - aj), 0.02 + 0.98 * forca * altoDaBatida(f - am) - 0.25 * recolhe(f - am)],
    dobra, leque: 0.02 + 0.6 * recolhe(f - ap * 0.5),
    torce: 0.09 * desce(f), verga: 0.05 + 0.2 * desce(f - ap),
  };
}
