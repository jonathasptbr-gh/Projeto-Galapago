import { afterEach } from 'vitest';

/**
 * Depois de cada caso, devolve o laço de eventos ao worker por uma macrotarefa.
 * Entre casos o Vitest só espera microtarefas: um arquivo de casos síncronos
 * que somam mais de 60 s não deixa chegar a resposta do RPC `onTaskUpdate`, e
 * o worker acusa "Timeout calling onTaskUpdate" (erro fora dos casos, que
 * reprova o gate mesmo com todos verdes). Ver o guia web, "Testes lentos".
 */
afterEach(() => new Promise<void>((resolver) => setTimeout(resolver, 0)));
