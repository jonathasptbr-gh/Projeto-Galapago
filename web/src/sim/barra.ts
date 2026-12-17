/**
 * R9 — BARRA MINIMALISTA (operador, 2026-12-17; conceito em
 * `docs/conceito/nucleo.md#necessidades-e-barra-unificada`). Geometria pura
 * da barra, sem DOM: quem desenha é `sobrevivencia.ts`.
 *
 * - A **sombra** mostra sempre o tamanho máximo (a largura inteira).
 * - A **vida** é a faixa vermelha, da largura da vida.
 * - O **rastro** é o pedaço que a vida acabou de perder: fica um instante
 *   em tom claro (`rastro_segura_s`) e some (`rastro_cai_s`).
 * - A **linha fome | sede | sono** corre por dentro da vida: cada trecho tem
 *   um terço da vida e enche pela sua fração da caixa.
 * - **Alerta:** o trecho abaixo de `alerta_baixo` (ou zerado) mostra o ícone,
 *   piscando sobre ele.
 * - **Estados** (frio, calor, queimadura, envenenado): um ícone por estado,
 *   na ponta esquerda da vida.
 * Larguras e posições em fração da largura total (0..1).
 */

import { NECESSIDADES, type Icone, type Necessidade } from './necessidades';

export type Alerta = 'nenhum' | 'baixo' | 'zerado';

export interface TrechoBarra {
  nome: Necessidade;
  /** Onde o trecho começa (fração da largura total). */
  inicio: number;
  /** Largura do trecho (um terço da vida). */
  largura: number;
  /** Quanto do trecho está cheio (0..1 do próprio trecho). */
  cheio: number;
  alerta: Alerta;
}

export interface GeometriaBarra {
  /** Sombra do máximo: sempre a largura inteira. */
  sombra: number;
  vida: number;
  /** O fim do rastro claro (≥ vida). */
  rastro: number;
  trechos: TrechoBarra[];
  /** Os estados acesos, da ponta esquerda para dentro. */
  estados: Icone[];
}

const clamp01 = (v: number): number => (v > 1 ? 1 : v > 0 ? v : 0);

export function geometriaBarra(
  e: { fome: number; sede: number; sono: number; vida: number; icones: readonly Icone[] },
  rastro: number,
  alertaBaixo: number,
): GeometriaBarra {
  const vida = clamp01(e.vida);
  const terco = vida / 3;
  const trechos = NECESSIDADES.map((nome, i): TrechoBarra => {
    const v = Math.max(0, e[nome]);
    const cheio = vida > 0 ? clamp01(v / vida) : 0;
    const alerta: Alerta = v <= 0 ? 'zerado' : cheio < alertaBaixo ? 'baixo' : 'nenhum';
    return { nome, inicio: i * terco, largura: terco, cheio, alerta };
  });
  return { sombra: 1, vida, rastro: Math.max(vida, clamp01(rastro)), trechos, estados: [...e.icones] };
}

/** O rastro claro da vida: o valor onde ele termina e quanto ainda segura. */
export interface Rastro {
  valor: number;
  seguraS: number;
  /** A vida do passo anterior (um golpe novo renova o tempo de segurar). */
  vidaAntes: number;
}

/** Queda mínima da vida num passo para contar como golpe (renova o rastro). */
export const GOLPE = 0.01;

export function rastroInicial(vida = 1): Rastro {
  return { valor: clamp01(vida), seguraS: 0, vidaAntes: clamp01(vida) };
}

/**
 * Um passo do rastro (`dt` s reais). A vida que sobe leva o rastro junto; o
 * golpe deixa o pedaço perdido claro por `seguraS` e depois ele encolhe até
 * a vida em ~`caiS`.
 */
export function passoRastro(r: Rastro, vida: number, dt: number, seguraS: number, caiS: number): Rastro {
  const v = clamp01(vida);
  if (v >= r.valor) return { valor: v, seguraS: 0, vidaAntes: v };
  // Só um golpe (≥ `GOLPE` num passo) renova o tempo; o dreno contínuo não.
  let segura = v < r.vidaAntes - GOLPE ? seguraS : r.seguraS;
  let valor = r.valor;
  if (segura > 0) segura = Math.max(0, segura - dt);
  else {
    // Some em ~`caiS`: exponencial com um piso, para não arrastar a cauda.
    valor -= Math.max((valor - v) * (3 / Math.max(1e-3, caiS)), 0.05) * dt;
    if (valor <= v + 1e-3) valor = v;
  }
  return { valor, seguraS: segura, vidaAntes: v };
}
