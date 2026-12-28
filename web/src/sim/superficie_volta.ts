/**
 * O chão na volta ao jogo — LÓGICA PURA. O save guarda a hora, não a
 * superfície: neve, umidade e serapilheira são refeitas pelo clima dos dias que
 * passaram, que é função da data (`sim/clima`), como se ninguém tivesse pisado.
 */

import { Clima, type ClimaConfig } from './clima';
import { passoNeveCopa, type FolhagemCfg } from './folhagem';
import type { Superficie } from './superficie';
import { Tempo, segundosDoJogoNovo, type CalendarioConfig } from './tempo';

/** Até onde a conta recua (dias): duas estações, mais do que a neve e a umidade duram. */
const DIAS_ATRAS = 56;
const HORA = 3600;

interface HoraPassada { dt: number; clima: ReturnType<Clima['atualizar']>; estacao: number }

/** As horas de clima até `segundos` do calendário, desde o começo do jogo ou `DIAS_ATRAS` antes (com o tempo para trás do começo, sempre `DIAS_ATRAS`). */
function* horasAte(segundos: number, calendario: CalendarioConfig, clima: ClimaConfig): Generator<HoraPassada> {
  const c = new Clima(clima);
  const novo = segundosDoJogoNovo(calendario), antes = segundos - DIAS_ATRAS * 24 * HORA;
  for (let s = segundos < novo ? antes : Math.max(novo, antes); s < segundos; s += HORA) {
    const dt = Math.min(HORA, segundos - s);
    const e = new Tempo(calendario, { segundos: s + dt / 2 }).estado();
    yield { dt, clima: c.atualizar(e), estacao: e.estacao };
  }
}

/** Põe em `superficie` o chão da hora `segundos`; no jogo novo, só a neve perene do alto. */
export function superficieNaVolta(superficie: Superficie, segundos: number, calendario: CalendarioConfig, clima: ClimaConfig): void {
  superficie.nascerNeve(new Tempo(calendario, { segundos }).estado().posicaoEstacao);
  if (segundos !== segundosDoJogoNovo(calendario)) superficie.reconstituir(horasAte(segundos, calendario, clima));
}

/** A neve nas copas (0..1) na hora `segundos`. */
export function neveDaCopaNaVolta(segundos: number, calendario: CalendarioConfig, clima: ClimaConfig, folhagem: FolhagemCfg): number {
  let n = 0;
  for (const h of horasAte(segundos, calendario, clima)) n = passoNeveCopa(n, h.dt, h.clima, folhagem);
  return n;
}

/** Põe em `superficie` o chão depois de `horas` do clima `c` sem mudar, e devolve a neve nas copas. */
export function superficieDepoisDe(superficie: Superficie, c: HoraPassada['clima'], estacao: number, horas: number, folhagem: FolhagemCfg): number {
  const passos: HoraPassada[] = Array.from({ length: horas }, () => ({ dt: HORA, clima: c, estacao }));
  superficie.reconstituir(passos);
  return passos.reduce((n, h) => passoNeveCopa(n, h.dt, h.clima, folhagem), 0);
}
