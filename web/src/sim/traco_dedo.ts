import type { Alvo } from './alvos';
import type { Corpo } from './corpo';
import type { Mundo } from './mundo';
import type { Vec2 } from './vec';

/** Quem responde ao traço do jogador: a hesitação dela e a ida sozinha, que o traço encerra. */
export interface OuveTraco {
  aoTraco(fase: 'inicio' | 'fim', destino: null): number;
}

/**
 * O traço do dedo chega a ela. O dedo que volta a desenhar depois do traço já andado também é o
 * jogador mandando: encerra a ida sozinha (sem hesitar de novo), ou o prazo e a chegada da ida
 * antiga cancelariam o pedaço novo no meio.
 */
export function tracarDoDedo(corpo: Corpo, vida: OuveTraco, pontos: Vec2[], mundo: Mundo, inicio: boolean, alvos: Alvo[]): string {
  if (inicio) corpo.hesitarS = vida.aoTraco('inicio', null);
  const feito = !inicio && corpo.tracoFeito();
  const r = corpo.tracar(pontos, mundo, inicio, alvos);
  if (feito && !corpo.tracoFeito()) vida.aoTraco('inicio', null);
  return r;
}
