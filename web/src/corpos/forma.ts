/** O que um animal de formas simples traz para virar corpo: as juntas, o molde e as poses. Um arquivo por animal, e o índice em `atores.ts`. */
import type { Postura } from '../sim/corpo_forca';
import type { PoseDeGolpe } from '../sim/golpes';
import type { V3 } from '../sim/v3';
import type { Molde } from './molde';
import type { Marcha, NomePose, Pose } from './pose';

export interface Osso {
  readonly pai: string | null;
  /** Onde ela fica no molde, em descanso (m). */
  readonly em: V3;
}

/** O que a pose sabe do momento: a marcha (só as de andar), a altura do que ele come (m do molde, do chão) e, a nado, a força da remada (0 parado, 1 indo depressa). De quem passa do passo ao galope pela velocidade: quanto já galopa (0 a 1), para que lado a curva o leva (rad, a esquerda positiva) e quanto freia (0 a 1). */
export interface Momento { readonly marcha?: Marcha; readonly alvo?: number; readonly rema?: number; readonly galopa?: number; readonly curva?: number; readonly freia?: number }

/** Uma perna de dois ossos: a pose diz onde o pé pousa (o `d` da junta `pe`, no espaço do corpo) e quanto a ponta dele baixa (o `g[0]`), e a coxa e a canela dobram até ele. */
export interface Perna {
  readonly coxa: string;
  readonly canela: string;
  readonly pe: string;
  /** Para onde o joelho aponta: 1 à frente, −1 para trás. */
  readonly joelho: 1 | -1;
}
/** Um pé que marca o chão: em que ponto do ciclo da marcha ele pousa, e onde: a tanto de lado do meio (m do molde, a esquerda positiva) ou onde a junta `pe` dele está. */
export type Pisa = { readonly fase: number | Readonly<Record<'andar' | 'correr', number>> } & ({ readonly lado: number; readonly pe?: undefined } | { readonly pe: string });

/** O que o mundo pergunta de quem tem quatro patas (as `pernas`: a esquerda e a direita da frente, e as de trás). Na encosta, cada uma pisa no chão que tem embaixo. */
export interface Quatro {
  /** Quanto a sola fica abaixo da junta do pé, e quanto a barriga fica abaixo da junta dela (m do molde). */
  readonly sola: number;
  readonly barriga: readonly [string, number];
  /** Os pontos do corpo que mantêm o mato aberto, da frente para trás (z, m do molde). */
  readonly noMato: readonly number[];
}

/** Como ele vai no ar, tudo já macio de um quadro ao outro. */
export interface NoVoo {
  /** O ponto da batida (0 a 1, do alto ao alto). */
  readonly f: number;
  /** A força da batida: 0 plana. */
  readonly bate: number;
  /** Quanto as asas estão recolhidas para descer (0 a 1), e quanto são flecha, coladas ao corpo, no rasante. */
  readonly recolhe: number;
  readonly flecha: number;
  /** Quanto as asas abertas seguram a queda (0 a 1), e quanto as duas se erguem para as pontas não tocarem o que há dos lados (rad). */
  readonly segura: number;
  readonly ergue: number;
  /** Quanto ele passa rente, com a boca ao alcance do chão (0 a 1). */
  readonly rente: number;
  /** Quanto ele se ergue para deixar o chão ou freia para pousar (0 a 1). */
  readonly freia: number;
  /** Quanto as pernas já se recolheram para trás (0 a 1). */
  readonly pernas: number;
  /** Quanto ainda resta do salto com que deixou o chão (1 a 0). */
  readonly salta: number;
  /** Quanto a curva o inclina (rad, positivo para a direita), e a que velocidade sobe (m/s). */
  readonly inclina: number;
  readonly sobe: number;
}

export interface Forma {
  /** O pai vem sempre antes do filho. */
  readonly juntas: Readonly<Record<string, Osso>>;
  readonly pernas?: readonly Perna[];
  /** Quem anda com pés marca um a um; sem eles, o corpo marca inteiro. */
  readonly pisa?: readonly Pisa[];
  readonly quatro?: Quatro;
  /** Onde fica a ponta da boca, para quem pega com ela: a junta, e o ponto no molde. */
  readonly boca?: { readonly junta: string; readonly em: V3 };
  /** Ele dá voltas inteiras: a pose seguinte o apanha onde a volta está. */
  readonly rola?: boolean;
  molde(m: Molde): void;
  /** `f` é a fase (0 a 1). */
  pose(nome: NomePose, f: number, momento: Momento): Pose;
  /** Só de quem voa. */
  voo?(v: NoVoo): Pose;
  /** A ponta da asa aberta, passando rente: a tanto de lado do meio e acima do pé (m do molde). */
  readonly ponta?: { readonly lado: number; readonly alto: number };
  /** Onde a testa encosta (o z do molde): é ali que se mede o `baixo`, quanto o chão da frente fica abaixo do plano do corpo (m do molde; acima, negativo). */
  readonly testa?: number;
  /** A pose `p` com o golpe por cima, de 0 (sem ele) a 1, indo ou na volta. Só de quem golpeia com pose própria. */
  golpe?(p: Pose, qual: PoseDeGolpe, quanto: number, indo: boolean, baixo: number): Pose;
  /** A pose `p` de patas firmes ou empurrando, de 0 a 1. Só de quem tem a força (`empurra`, nos dados). */
  postura?(p: Pose, qual: Postura, quanto: number, baixo: number): Pose;
  /** A pose `p` do chão, no impulso de levantar voo: os pés ficam onde estão. */
  impulso?(p: Pose, quanto: number): Pose;
  /** Na fase `f` da marcha `nome`, ele está no chão? Ao voltar a ele, marca a lama e soa. */
  noChao(nome: 'andar' | 'correr', f: number, marcha: Marcha): boolean;
}
