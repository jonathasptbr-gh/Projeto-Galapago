/**
 * O chão na volta ao jogo — LÓGICA PURA. O save guarda a hora, não a
 * superfície: neve, umidade e serapilheira são refeitas pelo clima dos dias que
 * passaram, que é função da data (`sim/clima`), como se ninguém tivesse pisado.
 */

import { Clima, type ClimaConfig } from './clima';
import type { Superficie } from './superficie';
import { Tempo, segundosDoJogoNovo, type CalendarioConfig } from './tempo';

/** Até onde a conta recua (dias): duas estações, mais do que a neve e a umidade duram. */
const DIAS_ATRAS = 56;
const HORA = 3600;

/** Põe em `superficie` o chão da hora `segundos` do calendário, desde o começo do jogo ou `DIAS_ATRAS` antes. */
export function superficieNaVolta(superficie: Superficie, segundos: number, calendario: CalendarioConfig, clima: ClimaConfig): void {
  const inicio = Math.max(segundosDoJogoNovo(calendario), segundos - DIAS_ATRAS * 24 * HORA);
  if (!(segundos > inicio)) return;
  const c = new Clima(clima);
  function* horas(): Generator<{ dt: number; clima: ReturnType<Clima['atualizar']>; estacao: number }> {
    for (let s = inicio; s < segundos; s += HORA) {
      const dt = Math.min(HORA, segundos - s);
      const e = new Tempo(calendario, { segundos: s + dt / 2 }).estado();
      yield { dt, clima: c.atualizar(e), estacao: e.estacao };
    }
  }
  superficie.reconstituir(horas());
}
