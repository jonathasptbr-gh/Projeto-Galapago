/**
 * RELEVO DO CHÃO — LÓGICA PURA (fatia C6 do plano de clima).
 *
 * O operador pediu neve e lama com volume: o chão da C4 tem cor de neve, trilha
 * e umidade, mas é liso. Aqui mora a CONTA que decide quanto a casca de relevo
 * levanta em cada ponto; o desenho (malha duplicada + patch de shader) é
 * `web/src/relevo_view.ts`.
 *
 * Duas máscaras do splat da `sim/superficie.ts` mandam:
 *
 * - **R (neve)**: levanta `neve_altura` em unidades de mundo. A neve cobre a
 *   lama, então onde ela cobre a lama não levanta nada.
 * - **G (umidade)**: levanta `lama_altura`, mas só onde a neve ainda NÃO cobre:
 *   lama e neve não somam no mesmo ponto (a neve está por cima).
 *
 * A cobertura usa `smoothstep` das bordas do JSON, então a casca não tem
 * degrau: é a mesma borda orgânica que o shader do chão pinta.
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random`, sem
 * relógio. Entrada NaN/negativa vira 0; o resultado é sempre finito e ≥ 0.
 *
 * Unidades: altura em unidades de mundo (1 unidade = 1 célula do mapa), a mesma
 * escala do deslocamento do vértice em `relevo_view.ts`.
 *
 * Números de desenho: `dados/superficie.json` → `visual.volume` (cópia em
 * `web/src/data/`); o `PADRAO` abaixo repete os MESMOS valores, no padrão de
 * `sim/superficie.ts` e `sim/folhagem.ts`. A sim NÃO lê essa seção: é só
 * desenho.
 */

import { clamp01, smoothstep } from './rng';

/** Configuração lida do JSON; TUDO opcional, com reserva no `PADRAO`. */
export interface VolumeCfg {
  /** Quanto a neve levanta, em unidades de mundo (0–1 de neve). */
  neve_altura?: number;
  /** Quanto a lama levanta, em unidades de mundo (0–1 de umidade). */
  lama_altura?: number;
  /** Bordas (início, fim) da cobertura de neve, em R do splat. */
  neve_borda?: [number, number];
  /** Bordas (início, fim) da cobertura de lama, em G do splat. */
  lama_borda?: [number, number];
  /** Escala do detalhe na casca: amostras por unidade de mundo. */
  grao?: number;
  /** Força do relevo granular (bump) no fragmento. */
  relevo?: number;
  /** Brilho da faísca rara na neve funda. */
  brilho_neve?: number;
  /** Cor da neve (linear). */
  cor_neve?: [number, number, number];
  /** Cor da lama (linear). */
  cor_lama?: [number, number, number];
}

/** A mesma configuração já validada (todos os campos presentes). */
export interface Volume {
  neve_altura: number;
  lama_altura: number;
  neve_borda: [number, number];
  lama_borda: [number, number];
  grao: number;
  relevo: number;
  brilho_neve: number;
  cor_neve: [number, number, number];
  cor_lama: [number, number, number];
}

/** A reserva: os mesmos valores de `dados/superficie.json` → `visual.volume`. */
export const PADRAO: Volume = {
  neve_altura: 0.22,
  lama_altura: 0.05,
  neve_borda: [0.18, 0.55],
  lama_borda: [0.35, 0.75],
  grao: 2.6,
  relevo: 0.55,
  brilho_neve: 0.25,
  cor_neve: [0.9, 0.94, 1.0],
  cor_lama: [0.2, 0.15, 0.1],
};

/** Valor numérico finito, ou a reserva. */
function numero(v: unknown, padrao: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : padrao;
}

/** Taxa nunca negativa (negativa cai na reserva). */
function taxa(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return n >= 0 ? n : padrao;
}

/** Número positivo (grão); zero/negativo cai na reserva. */
function positivo(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return n > 0 ? n : padrao;
}

/** Fração 0..1; NaN vira 0 (entrada inválida não contamina a conta). */
function fracao(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : 0;
}

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Par de bordas 0..1; fora de ordem ou sem os dois lados cai na reserva. */
function borda(v: unknown, padrao: [number, number]): [number, number] {
  if (!Array.isArray(v) || v.length < 2) return [padrao[0], padrao[1]];
  return [clamp01(numero(v[0], padrao[0])), clamp01(numero(v[1], padrao[1]))];
}

/** Cor 0..1 de três componentes. */
function triplo(v: unknown, padrao: [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [padrao[0], padrao[1], padrao[2]];
  return [
    clamp01(numero(v[0], padrao[0])),
    clamp01(numero(v[1], padrao[1])),
    clamp01(numero(v[2], padrao[2])),
  ];
}

/**
 * Resolve o cfg parcial contra o `PADRAO`. O desenho lê por aqui também, então
 * a reserva dos números existe uma vez só.
 */
export function lerVolume(cfg: unknown): Volume {
  const c = registro(cfg) ?? {};
  return {
    neve_altura: taxa(c.neve_altura, PADRAO.neve_altura),
    lama_altura: taxa(c.lama_altura, PADRAO.lama_altura),
    neve_borda: borda(c.neve_borda, PADRAO.neve_borda),
    lama_borda: borda(c.lama_borda, PADRAO.lama_borda),
    grao: positivo(c.grao, PADRAO.grao),
    relevo: taxa(c.relevo, PADRAO.relevo),
    brilho_neve: taxa(c.brilho_neve, PADRAO.brilho_neve),
    cor_neve: triplo(c.cor_neve, PADRAO.cor_neve),
    cor_lama: triplo(c.cor_lama, PADRAO.cor_lama),
  };
}

/**
 * Cobertura de uma máscara 0..1 entre duas bordas. Bordas iguais (ou invertidas)
 * viram degrau em `a`: o `smoothstep` dividiria por zero.
 */
function cobertura(x: number, [a, b]: [number, number]): number {
  return b > a ? smoothstep(a, b, x) : x >= a ? 1 : 0;
}

/** Quanto a neve cobre o chão (0..1): só a máscara R interessa. */
export function cobreNeve(neve: number, cfg: VolumeCfg): number {
  return cobertura(fracao(neve), lerVolume(cfg).neve_borda);
}

/**
 * Quanto a lama cobre o chão (0..1). A neve cobre a lama: o fator
 * `(1 − cobreNeve)` é o que impede as duas de levantarem no mesmo ponto.
 */
export function cobreLama(umidade: number, neve: number, cfg: VolumeCfg): number {
  const v = lerVolume(cfg);
  return cobertura(fracao(umidade), v.lama_borda) * (1 - cobertura(fracao(neve), v.neve_borda));
}

/**
 * Altura do relevo em unidades de mundo:
 *
 * ```
 * altura = neve·neve_altura + (1 − cobreNeve)·umidade·lama_altura
 * ```
 *
 * Grampeado em 0..1 na entrada e ≥ 0 na saída; NaN e negativo viram 0.
 */
export function alturaRelevo(neve: number, umidade: number, cfg: VolumeCfg): number {
  const v = lerVolume(cfg);
  const n = fracao(neve);
  const u = fracao(umidade);
  const neveCobre = cobertura(n, v.neve_borda);
  const altura = n * v.neve_altura + (1 - neveCobre) * u * v.lama_altura;
  return Number.isFinite(altura) && altura > 0 ? altura : 0;
}
