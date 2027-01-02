/** O lobo sem a sagacidade (`desvia`): o contato, o pulo e a batida como nos animais que não se desviam correndo. */
import { afterAll, beforeAll } from 'vitest';
import { medidasDe, type Medidas } from '../../src/sim/animal';

const lobo = medidasDe('lobo') as { -readonly [K in keyof Medidas]: Medidas[K] };

/** Roda `f` com o lobo que não se desvia. */
export function semDesvio<T>(f: () => T): T {
  const { desvia } = lobo;
  delete lobo.desvia;
  try { return f(); } finally { lobo.desvia = desvia; }
}

/** No `describe` (ou no arquivo) em que é chamada, o lobo não se desvia. */
export function oLoboNaoSeDesvia(): void {
  const { desvia } = lobo;
  beforeAll(() => { delete lobo.desvia; });
  afterAll(() => { lobo.desvia = desvia; });
}
