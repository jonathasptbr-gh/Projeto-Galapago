/**
 * R18c — A MICROFAUNA POR CLIMA (operador, 2026-12-18, TG1). Regra pura, sem
 * DOM, `three` nem `Math.random`: o clima muda quem sai e quem aparece. Na
 * tempestade quase todos se abrigam; chuva, vento forte, neve, neblina e
 * calor filtram por espécie (a noite já filtra pela densidade de cada uma).
 * Números em `dados/microfauna.json` (`clima`).
 *
 * - **Condições** (0–1) saem dos canais contínuos do clima (`EstadoClima`):
 *   chuva, tempestade (chuva forte com vento forte), vento forte, neve,
 *   neblina e calor. Nada de rótulo: o clima já anda em rampa.
 * - **Presença** de uma espécie (0–1): o produto, por condição, de
 *   `1 − intensidade × (1 − fator da tabela)`; fator 1 não liga, 0 esconde
 *   todos na condição cheia e o negativo esconde todos antes dela (B61).
 * - **Cada um tem o seu limiar** (`limiarDoBicho`, fixo pelo sorteio dele):
 *   sai quem tem o limiar acima da presença; com folga (histerese) para não
 *   piscar. A presença ainda é suavizada no tempo (`suave_s`), então mesmo o
 *   clima forçado de uma vez espalha a saída e a volta por vários segundos.
 */

import microJson from '../../../dados/microfauna.json';
import { clamp01 } from './rng';

export type CondicaoClima = 'chuva' | 'tempestade' | 'vento' | 'neve' | 'neblina' | 'calor';
export const CONDICOES_CLIMA: readonly CondicaoClima[] = ['chuva', 'tempestade', 'vento', 'neve', 'neblina', 'calor'];

/** As condições agora (0–1 cada). */
export type Condicoes = Record<CondicaoClima, number>;

export interface DefsClimaFauna {
  /** Como os canais viram condições: as faixas (de, até) de cada uma. */
  faixas: {
    chuva: [number, number];
    neve: [number, number];
    tempestade_chuva: [number, number];
    tempestade_vento: [number, number];
    vento: [number, number];
    neblina: [number, number];
    calor_c: [number, number];
  };
  /** A suavização da presença no tempo (s) e a folga do limiar. */
  suave_s: number;
  folga: number;
  /** Espécie → fator (0–1, ou negativo) por condição; a espécie fora da tabela não liga para o clima. */
  tabela: Record<string, Partial<Record<CondicaoClima, number>>>;
}

export const DEFS_CLIMA_FAUNA: Readonly<DefsClimaFauna> = (microJson as unknown as { clima: DefsClimaFauna }).clima;

/** Os canais do clima que contam (de `EstadoClima`). */
export interface CanaisClimaFauna {
  chuva: number;
  neve: number;
  vento: number;
  neblina: number;
  temperatura: number;
}

export const SEM_CLIMA: Readonly<Condicoes> = { chuva: 0, tempestade: 0, vento: 0, neve: 0, neblina: 0, calor: 0 };

const faixa = (v: number, [a, b]: [number, number]): number => clamp01((v - a) / (b - a));

/** As condições (0–1) a partir dos canais do clima. */
export function condicoesDoClima(c: CanaisClimaFauna | null | undefined, D: DefsClimaFauna = DEFS_CLIMA_FAUNA): Condicoes {
  if (!c) return { ...SEM_CLIMA };
  const F = D.faixas;
  return {
    chuva: faixa(c.chuva, F.chuva),
    tempestade: faixa(c.chuva, F.tempestade_chuva) * faixa(c.vento, F.tempestade_vento),
    vento: faixa(c.vento, F.vento),
    neve: faixa(c.neve, F.neve),
    neblina: faixa(c.neblina, F.neblina),
    calor: faixa(c.temperatura, F.calor_c),
  };
}

/** A presença (0–1) de uma espécie nas condições: o produto da tabela pela intensidade de cada uma. */
export function presencaNoClima(esp: string, cond: Condicoes, D: DefsClimaFauna = DEFS_CLIMA_FAUNA): number {
  const t = D.tabela[esp];
  if (!t) return 1;
  let p = 1;
  for (const k of CONDICOES_CLIMA) {
    const f = t[k];
    if (f === undefined) continue;
    p *= Math.max(0, 1 - cond[k] * (1 - f));
  }
  return p;
}

/** O limiar fixo de um bicho (0–1), do sorteio dele (`fase`), descorrelacionado da fase. */
export function limiarDoBicho(fase: number): number {
  const v = Math.sin(fase * 12.9898 + 4.1414) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Fica fora (abrigado) com a presença `p`? `antes`: estava abrigado. A folga
 * evita a troca a cada quadro perto do limiar.
 */
export function abrigadoNoClima(limiar: number, p: number, antes: boolean, D: DefsClimaFauna = DEFS_CLIMA_FAUNA): boolean {
  if (p >= 0.999) return false;
  // Perto de zero é ninguém: sem isto a folga deixava fora quem tem o limiar abaixo dela.
  if (p < 0.01) return true;
  return antes ? limiar > p - D.folga : limiar > p + D.folga;
}

/** A presença de cada espécie suavizada no tempo (o clima forçado de uma vez sai aos poucos). */
export class PresencaClima {
  private readonly p = new Map<string, number>();

  /** Avança `dt` s (uma vez por quadro) as espécies para as condições `cond`. */
  avancar(especies: readonly string[], cond: Condicoes | undefined, dt: number, D: DefsClimaFauna = DEFS_CLIMA_FAUNA): void {
    const k = 1 - Math.exp(-Math.max(0, dt) / D.suave_s);
    for (const esp of especies) {
      const alvo = cond ? presencaNoClima(esp, cond, D) : 1;
      const antes = this.p.get(esp);
      this.p.set(esp, antes === undefined ? alvo : antes + (alvo - antes) * k);
    }
  }

  /** A presença de agora (sem avançar). */
  agora(esp: string): number {
    return this.p.get(esp) ?? 1;
  }
}
