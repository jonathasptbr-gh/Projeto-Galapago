import { BRISA_CAUDA, BRISA_DURACAO, someDoSopro } from '../src/sim/brisas';
import { respostaBrisaEm } from '../src/sim/resposta_altura';

/** A resposta de uma planta de altura `h` no centro de um sopro de força 1, `s` s depois do começo dele. */
export function respostaDaBrisa(s: number, h: number): number {
  return respostaBrisaEm([0, 0, someDoSopro(s), s], 0, 0, h);
}

/** O pico (para o lado do vento) dessa resposta, amostrado a cada 10 ms. */
export function picoDaResposta(h: number): number {
  let p = 0;
  for (let s = 0; s < BRISA_DURACAO + BRISA_CAUDA; s += 0.01) p = Math.max(p, respostaDaBrisa(s, h));
  return p;
}
