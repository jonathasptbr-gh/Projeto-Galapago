/**
 * Névoa do pântano (R4, 2026-12-13; operador: mais chance de névoa em certas
 * horas do dia e em certos climas, só visual).
 *
 * Regra pura: dada a lama do banhado onde a criatura está (0..1, a mesma da
 * superfície), a hora e o clima, quanto a névoa baixa engrossa ali (0..1).
 * As horas são a madrugada e a manhã cedo (cheia do fim da madrugada até ~1 h
 * depois do nascer, some até ~4 h depois), com um resto à noite; de dia, com
 * sol, nada — o pântano é bonito no sol. Se a manhã tem névoa é sorteado por
 * dia: a chance sobe com o clima úmido (neblina, chuva, céu fechado). Não muda
 * regra de jogo: só o desenho lê.
 */

import { hash2 } from './mapa/ruido';
import { clamp01, smoothstep } from './rng';

const S_NEVOA = 61589;
/** Chance de a manhã ter névoa no banhado com tempo seco e limpo. */
export const CHANCE_SECO = 0.45;
/** Quanto da névoa da madrugada fica à noite. */
const NOITE = 0.45;

export interface HoraPantano {
  /** Dia do relógio (inteiro). */
  dia: number;
  /** 0–24, com fração. */
  hora: number;
  nascer: number;
  porDoSol: number;
}

export interface ClimaPantano {
  neblina: number;
  precipitacao: number;
  nuvens: number;
}

/** Peso da hora (0..1): madrugada e manhã cedo cheias, noite em parte, dia nada. */
export function pesoDaHora(t: HoraPantano): number {
  const h = t.hora;
  const manha = smoothstep(t.nascer - 4, t.nascer - 1.5, h) * (1 - smoothstep(t.nascer + 1, t.nascer + 4, h));
  // A noite, do fim da tarde até a madrugada (dá a volta na meia-noite).
  const depois = smoothstep(t.porDoSol + 0.5, t.porDoSol + 2.5, h);
  const antes = 1 - smoothstep(t.nascer - 4, t.nascer - 1.5, h);
  const noite = NOITE * Math.max(depois, h < t.nascer ? antes : 0);
  return Math.max(manha, noite);
}

/** Umidade do clima para a névoa (0..1): neblina, chuva ou céu fechado. */
export function umidadeDoClima(c: ClimaPantano): number {
  return clamp01(Math.max(c.neblina * 1.5, c.precipitacao, (c.nuvens - 0.5) * 1.6));
}

/**
 * Força da névoa do pântano (0..1) com `lama` do banhado no lugar. O sorteio
 * vale da tarde de um dia até a tarde do seguinte (a noite e a manhã são da
 * mesma névoa): a troca cai ao meio-dia, quando o peso da hora é zero.
 */
export function nevoaDoPantano(lama: number, t: HoraPantano, c: ClimaPantano): number {
  if (!(lama > 0)) return 0;
  const peso = pesoDaHora(t);
  if (!(peso > 0)) return 0;
  const umido = umidadeDoClima(c);
  const chance = CHANCE_SECO + (1 - CHANCE_SECO) * umido;
  const dia = Math.floor(t.dia) + (t.hora >= 12 ? 1 : 0);
  const sorteio = hash2(dia, 0, S_NEVOA);
  const presenca = smoothstep(sorteio - 0.08, sorteio + 0.08, chance);
  return clamp01(lama * peso * presenca * (0.6 + 0.4 * umido));
}
