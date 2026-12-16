/**
 * ESTILO2 (estudo do operador, 2026-12-16; `docs/ESTUDO-ESTILO2.md`) — lógica
 * pura, sem DOM nem `three`. Ficou só o xBR, base do futuro modo Artístico;
 * a aquarela e o chão pintado foram descartados pelo operador no mesmo dia e o
 * código deles saiu. Atrás do parâmetro de endereço `?estilo2=`; sem ele nada
 * muda no jogo.
 *
 * - `xbr`: o Pixel 1/3 com a ampliação xBR (nível 2) no lugar da crua;
 * - `normal`: o quadro de sempre (para comparar na mesma página).
 */

export type NomeEstilo2 = 'normal' | 'xbr';

export const ESTILOS2: readonly NomeEstilo2[] = ['normal', 'xbr'];

/**
 * O estilo pedido no endereço. `null` sem o parâmetro (o jogo de sempre);
 * valor desconhecido vale `normal` (o estudo ligado, para trocar na página).
 */
export function estilo2DaUrl(busca: string): NomeEstilo2 | null {
  const v = new URLSearchParams(busca).get('estilo2');
  if (v === null) return null;
  return (ESTILOS2 as readonly string[]).includes(v) ? (v as NomeEstilo2) : 'normal';
}
