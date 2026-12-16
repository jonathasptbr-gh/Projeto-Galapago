/**
 * NOITE, SONO E FRIO (E3 do esqueleto, 2026-12-16). Regra pura, sem DOM nem
 * relógio; números no bloco `frio_sono` de `dados/necessidades.json`.
 *
 * - **Dormir** (forma: parar e esperar, sem botão): parada há
 *   `parado_para_dormir` s reais com sono baixo, ou à noite, ela se deita;
 *   andar acorda; com o sono cheio de dia ela acorda sozinha. Dormindo, o
 *   sono sobe (mais rápido sob copa ou na toca) e fome e sede caem devagar.
 * - **Frio:** a temperatura sentida é a do ar (estação, hora e clima) mais a
 *   do lugar (GL1: latitude e altitude), menos o molhado, mais o abrigo.
 *   Abaixo de `limiar_c` o CALOR cai; o calor é o teto da estamina (a energia
 *   do sprint) e, zerado, tira vida como uma necessidade zerada.
 * - **Molhado:** a chuva sem copa por cima molha aos poucos; entrar na água
 *   molha na hora; seca sozinho.
 * - **Calor extremo** fica fora (o verão chega a ~33 °C no máximo; não é
 *   trivial dizer o que gasta e foi deixado para depois).
 */

export interface DefsFrioSono {
  /** Segundos reais parada antes de se deitar. */
  parado_para_dormir: number;
  /** Com o sono abaixo disto ela se deita também de dia. */
  sono_para_deitar: number;
  /** `luzSolar` abaixo disto é noite (ela se deita mesmo descansada). */
  luz_noite: number;
  /** Horas de jogo dormindo ao relento para encher o sono de 0 a 1. */
  horas_para_descansar: number;
  /** Multiplicador do sono sob copa cheia ou na toca (a copa parcial interpola). */
  fator_abrigo_sono: number;
  /** Fator de fome e sede dormindo (no lugar do `fator_acao`). */
  fator_dormindo: number;
  /** Abaixo desta temperatura sentida (°C) o calor cai. */
  limiar_c: number;
  /** Graus abaixo do limiar × dias de jogo para zerar o calor (2,5 = 10 °C abaixo zera em 0,25 dia). */
  grau_dias: number;
  /** Dias de jogo, acima do limiar, para o calor voltar de 0 a 1. */
  dias_para_aquecer: number;
  /** °C que o pelo todo molhado tira da temperatura sentida. */
  molhado_c: number;
  /** °C que o abrigo (copa cheia ou toca) soma. */
  abrigo_c: number;
  /** Segundos reais de chuva cheia (1,0) a céu aberto para molhar de 0 a 1. */
  chuva_molha_s: number;
  /** Segundos reais para secar de 1 a 0 sem chuva. */
  secar_s: number;
  /** Profundidade de água (u) que já molha inteira. */
  agua_molha: number;
  /** Molhado acima disto aparece como MOLHADO. */
  molhado_aviso: number;
}

/** O que o lugar e a hora dizem à criatura (lido de tempos em tempos). */
export interface Ambiente {
  /** Temperatura do ar (°C): estação, hora e estado do clima. */
  arC: number;
  /** Desvio do lugar (°C, GL1: latitude e altitude; ≤ 0). */
  lugarC: number;
  /** Chuva 0..1 (a neve não molha aqui). */
  chuva: number;
  /** Cobertura de copa 0..1 por cima dela. */
  copa: number;
  /** Profundidade da água onde ela está (u). */
  aguaProf: number;
  /** Na toca (subsolo): abrigo cheio. */
  toca: boolean;
  /** 0 noite fechada … 1 dia claro. */
  luzSolar: number;
}

/** Quanto ela está abrigada: 1 na toca, a copa por cima no resto. */
export function abrigoDe(a: Pick<Ambiente, 'copa' | 'toca'>): number {
  return a.toca ? 1 : Math.min(1, Math.max(0, a.copa));
}

/** Temperatura sentida (°C): ar + lugar − molhado + abrigo. */
export function temperaturaSentida(a: Ambiente, molhado: number, d: DefsFrioSono): number {
  return a.arC + a.lugarC - Math.min(1, Math.max(0, molhado)) * d.molhado_c + abrigoDe(a) * d.abrigo_c;
}

/** Um passo do molhado (`dt` em segundos reais). */
export function passoMolhado(molhado: number, a: Ambiente, dt: number, d: DefsFrioSono): number {
  if (a.aguaProf >= d.agua_molha) return 1;
  const chuva = a.toca ? 0 : Math.max(0, a.chuva) * (1 - abrigoDe(a));
  const v = molhado + (chuva / d.chuva_molha_s - 1 / d.secar_s) * dt;
  return Math.min(1, Math.max(0, v));
}

/** Multiplicador da recuperação do sono pelo abrigo. */
export function ritmoDoSono(a: Pick<Ambiente, 'copa' | 'toca'>, d: DefsFrioSono): number {
  return 1 + (d.fator_abrigo_sono - 1) * abrigoDe(a);
}

/**
 * Dorme neste quadro? `paradaS` são os segundos reais parada sem comer nem
 * beber. Andar acorda; de dia, com o sono cheio, ela acorda sozinha.
 */
export function decidirDormir(c: {
  dormindo: boolean;
  parada: boolean;
  paradaS: number;
  sono: number;
  luzSolar: number;
}, d: DefsFrioSono): boolean {
  if (!c.parada) return false;
  const noite = c.luzSolar < d.luz_noite;
  if (c.dormindo) return noite || c.sono < 1;
  return c.paradaS >= d.parado_para_dormir && (noite || c.sono < d.sono_para_deitar);
}
