import { PITCH_LONGE_GRAUS } from './controls';
import { clamp01 } from './sim/rng';

/**
 * NÉVOA DE PERTO (operador, 2026-12-16): com a câmera próxima a imagem fica
 * MAIS nítida, nunca mais enevoada. Desde a 0.1.46 a câmera deita com a pinça
 * (−50,8° na altura de partida, −23° na mínima) e três véus cresciam com isso:
 *
 * - a névoa baixa (passe final, `render.ts`) conta o caminho dentro da camada
 *   dividido pelo seno do pitch — deitada, o caminho dobrava. O divisor ganha
 *   o seno da partida como piso (`NEVOA_PISO_SENO`): deitar não engrossa mais;
 * - a névoa baixa da HORA (dourada, meio-dia), a bruma do estilo e a névoa da
 *   cena (THREE.Fog) diminuem com a aproximação: em `aproximacao` = 1 (altura
 *   mínima) a névoa da hora e a bruma ficam em `FORCA_PERTO` da força, e a
 *   névoa da cena começa e termina `EMPURRA_CENA_PERTO` unidades mais longe.
 *
 * Na altura de partida (`aproximacao` = 0) nada muda. A neblina do CLIMA
 * (chuva, tempestade, neblina) e a do pântano não são atenuadas: continuam de
 * perto, só sem o excesso do ângulo (o piso vale para elas também), e a névoa
 * da cena empurra menos quanto mais o clima encurta a vista. Com o tempo
 * limpo não há névoa nenhuma para aliviar (`nevoaNoAr`, `sim/clima.ts`).
 */

/**
 * Seno do pitch de partida, um fio abaixo (0,9999×): na partida o divisor
 * continua sendo o seno da câmera, bit a bit como antes.
 */
export const NEVOA_PISO_SENO = Math.sin((-PITCH_LONGE_GRAUS * Math.PI) / 180) * 0.9999;
/** Fração da névoa da hora e da bruma que fica na altura mínima. */
export const FORCA_PERTO = 0.4;
/** Quanto a névoa da cena (near e far) vai mais longe na altura mínima, em unidades. */
export const EMPURRA_CENA_PERTO = 25;

export interface AlivioNevoa {
  /** Piso do seno no divisor do caminho da névoa baixa. */
  piso: number;
  /** Multiplica a névoa baixa da hora (não a do clima). */
  nevoaHora: number;
  /** Multiplica a força da bruma do estilo. */
  bruma: number;
  /** Unidades somadas a near e far da névoa da cena, antes do clima. */
  empurraCena: number;
}

let ultimaAproximacao = Number.NaN;
let ultimoAlivio: Readonly<AlivioNevoa>;

/**
 * O alívio da névoa para `aproximacao` (0 na altura de partida, 1 na mínima).
 * O quadro pergunta três vezes (céu, feixes, passe final) com a mesma
 * aproximação: a mesma pergunta seguida devolve o mesmo objeto.
 */
export function alivioNevoa(aproximacao: number): Readonly<AlivioNevoa> {
  if (aproximacao === ultimaAproximacao) return ultimoAlivio;
  const a = clamp01(aproximacao);
  const resta = 1 - (1 - FORCA_PERTO) * a;
  ultimaAproximacao = aproximacao;
  ultimoAlivio = { piso: NEVOA_PISO_SENO, nevoaHora: resta, bruma: resta, empurraCena: EMPURRA_CENA_PERTO * a };
  return ultimoAlivio;
}

/** Sem névoa no ar, a da cena termina isto (u) além de onde começa: até o fundo da tela, menos de um tom de cor. */
const ALCANCE_SEM_NEVOA = 2e4;

/** O alcance (de near a far) da névoa da cena com `ar` (0–1, `nevoaNoAr`): a força dela em cada ponto cai na proporção de `ar`. */
export function alcanceDaNevoa(alcance: number, ar: number): number {
  return Math.min(ALCANCE_SEM_NEVOA, alcance / Math.sqrt(ar));
}

/** De onde vem a névoa baixa de um quadro, cada parte de 0 a 1. */
export interface PartesDaNevoa {
  /** Quanto há de névoa no ar (`Ceu.nevoaAgora`) e quanto dela é do banhado. */
  ar: number;
  banhado: number;
  /** A da hora do sol (`feixesDoHorario`) e a neblina do clima, já na fração do estilo. */
  hora: number;
  neblina: number;
}

/**
 * A névoa baixa do quadro (0–1). A da hora, que alivia de perto, e a da neblina só existem com névoa no ar: no tempo
 * limpo é zero a qualquer hora, também na dourada. A do banhado vale por si.
 */
export function nevoaBaixa({ ar, banhado, hora, neblina }: PartesDaNevoa, aproximacao: number): number {
  return Math.max(ar * Math.max(hora * alivioNevoa(aproximacao).nevoaHora, neblina), banhado);
}

/** Quanto a névoa da cena empurra com o clima: some conforme chuva/neblina encurtam a vista (`bruma` 0–1). */
export function empurraCenaComClima(empurra: number, brumaClima: number): number {
  return empurra * (1 - clamp01(brumaClima));
}
