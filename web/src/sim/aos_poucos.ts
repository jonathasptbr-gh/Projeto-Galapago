/**
 * Uma conta que pode parar no meio: cada `yield` é um lugar em que ela pode esperar o quadro seguinte. O resultado é o mesmo
 * parando ou não.
 */
export type AosPoucos<T> = Generator<unknown, T, undefined>;

/** A conta inteira, sem parar. */
export function deUmaVez<T>(conta: AosPoucos<T>): T {
  let r = conta.next();
  while (!r.done) r = conta.next();
  return r.value;
}

/** Anda com a conta até ela acabar ou o relógio `agora` passar de `fim`; anda sempre pelo menos um pedaço. */
export function andar<T>(conta: AosPoucos<T>, agora: () => number, fim: number): IteratorResult<unknown, T> {
  let r = conta.next();
  while (!r.done && agora() < fim) r = conta.next();
  return r;
}
