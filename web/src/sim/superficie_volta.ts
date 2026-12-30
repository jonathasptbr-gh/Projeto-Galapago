/**
 * O chão que já nasce com clima passado — LÓGICA PURA: a neve perene do começo
 * do jogo e o chão depois de horas de um clima que não muda (as estações do
 * teste).
 */

import type { Clima } from './clima';
import { passoNeveCopa, type FolhagemCfg } from './folhagem';
import type { Superficie } from './superficie';
import { Tempo, segundosDoJogoNovo, type CalendarioConfig } from './tempo';

const HORA = 3600;

interface HoraPassada { dt: number; clima: ReturnType<Clima['atualizar']>; estacao: number }

/** Põe em `superficie` o chão do jogo novo: só a neve perene do alto. */
export function superficieDoJogoNovo(superficie: Superficie, calendario: CalendarioConfig): void {
  superficie.nascerNeve(new Tempo(calendario, { segundos: segundosDoJogoNovo(calendario) }).estado().posicaoEstacao);
}

/** Põe em `superficie` o chão depois de `horas` do clima `c` sem mudar, e devolve a neve nas copas. */
export function superficieDepoisDe(superficie: Superficie, c: HoraPassada['clima'], estacao: number, horas: number, folhagem: FolhagemCfg): number {
  const passos: HoraPassada[] = Array.from({ length: horas }, () => ({ dt: HORA, clima: c, estacao }));
  superficie.reconstituir(passos);
  return passos.reduce((n, h) => passoNeveCopa(n, h.dt, h.clima, folhagem), 0);
}
