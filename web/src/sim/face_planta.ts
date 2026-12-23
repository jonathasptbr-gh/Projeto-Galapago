/** Uma face de planta gerada em código, com a normal da copa cheia (e não a da face): a moita recebe a luz como um volume. */
import { cruz, ponto, sub, type V3 } from './v3';

export interface MalhaPlanta { v: number[]; c: string[]; n: number[]; tri: number }

/** Soma a face `q` virada para `normal`: horária vista de fora, a convenção do asset. Devolve a ordem em que os três cantos entraram. */
export function facePlanta(m: MalhaPlanta, q: readonly [V3, V3, V3], cores: readonly [string, string, string], normal: V3): readonly number[] {
  const ordem = ponto(cruz(sub(q[1], q[0]), sub(q[2], q[0])), normal) > 0 ? [0, 2, 1] : [0, 1, 2];
  for (const o of ordem) { m.v.push(...q[o]); m.c.push(cores[o]); m.n.push(...normal); }
  m.tri++;
  return ordem;
}
