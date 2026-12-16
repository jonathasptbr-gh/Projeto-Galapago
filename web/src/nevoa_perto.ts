import { PITCH_LONGE_GRAUS } from './controls';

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
 * perto, só sem o excesso do ângulo (o piso vale para elas também); só o véu
 * fraco de todo dia alivia (`neblinaClimaDePerto`), e a névoa da cena
 * empurra menos quanto mais o clima encurta a vista.
 */

/**
 * Seno do pitch de partida, um fio abaixo (0,9999×): na partida o divisor
 * continua sendo o seno da câmera, bit a bit como antes.
 */
export const NEVOA_PISO_SENO = Math.sin((-PITCH_LONGE_GRAUS * Math.PI) / 180) * 0.9999;
/** O piso antigo do divisor (só a chave desligada o usa). */
export const NEVOA_PISO_ANTIGO = 0.2;
/** Fração da névoa da hora e da bruma que fica na altura mínima. */
export const FORCA_PERTO = 0.4;
/** Quanto a névoa da cena (near e far) vai mais longe na altura mínima, em unidades. */
export const EMPURRA_CENA_PERTO = 25;

/**
 * Chave da captura (`__GALAPAGO__.nevoaPerto`): desligada volta ao caminho de
 * antes no mesmo build, para comparar o MESMO quadro. O jogo nunca a mexe.
 */
export const NEVOA_PERTO = { ligada: true };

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

/** O alívio da névoa para `aproximacao` (0 na altura de partida, 1 na mínima). */
export function alivioNevoa(aproximacao: number, ligada = NEVOA_PERTO.ligada): AlivioNevoa {
  if (!ligada) return { piso: NEVOA_PISO_ANTIGO, nevoaHora: 1, bruma: 1, empurraCena: 0 };
  const a = Math.min(1, Math.max(0, aproximacao));
  const resta = 1 - (1 - FORCA_PERTO) * a;
  return { piso: NEVOA_PISO_SENO, nevoaHora: resta, bruma: resta, empurraCena: EMPURRA_CENA_PERTO * a };
}

/**
 * Abaixo de `NEBLINA_FRACA_ATE` a neblina do clima é o véu de fundo de todo dia
 * (limpo 0,05, nublado 0,1, ventania 0,08): só tinge, não é neblina, e de perto
 * alivia como a névoa da hora. De `NEBLINA_CHEIA_DESDE` para cima (chuva 0,25,
 * tempestade, neblina) ela vale inteira de perto.
 */
export const NEBLINA_FRACA_ATE = 0.12;
export const NEBLINA_CHEIA_DESDE = 0.25;

/** A neblina do clima (0–1) que vale com o alívio `resta` (`AlivioNevoa.nevoaHora`). */
export function neblinaClimaDePerto(neblina: number, resta: number): number {
  const t = Math.min(1, Math.max(0, (neblina - NEBLINA_FRACA_ATE) / (NEBLINA_CHEIA_DESDE - NEBLINA_FRACA_ATE)));
  const cheia = t * t * (3 - 2 * t);
  return neblina * (resta + (1 - resta) * cheia);
}

/** Quanto a névoa da cena empurra com o clima: some conforme chuva/neblina encurtam a vista (`bruma` 0–1). */
export function empurraCenaComClima(empurra: number, brumaClima: number): number {
  return empurra * (1 - Math.min(1, Math.max(0, brumaClima)));
}
