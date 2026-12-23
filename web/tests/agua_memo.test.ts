import { beforeAll, describe, expect, it } from 'vitest';
import { esquecerBacias, memoriaDaAgua } from '../src/sim/mapa/hidrografia';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { origemDoSelo } from '../src/mundo_chunks';

/**
 * M-L5 (2026-12-14): a memória de `aguaEm` não muda nada. A janela do selo da
 * semente 42 e a vizinha (a memória já cheia da primeira, trocando de
 * geração) preparadas com e sem a memória dão os mesmos dados, número a
 * número (`Object.is`: nem o sinal do zero muda). Só o tempo (`ms`) fica de
 * fora.
 */
function diferenca(a: unknown, b: unknown, caminho: string): string | null {
  if (typeof a === 'number' || typeof b === 'number') return Object.is(a, b) ? null : `${caminho}: ${a} × ${b}`;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b ? null : `${caminho}: ${String(a)} × ${String(b)}`;
  if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    const x = a as unknown as ArrayLike<unknown>, y = b as unknown as ArrayLike<unknown>;
    if (x.length !== y.length) return `${caminho}: comprimento ${x.length} × ${y.length}`;
    for (let i = 0; i < x.length; i++) {
      const d = diferenca(x[i], y[i], `${caminho}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  if (a instanceof Map || b instanceof Map) return diferenca([...(a as Map<unknown, unknown>)], [...(b as Map<unknown, unknown>)], caminho);
  const ka = Object.keys(a).filter((k) => k !== 'ms').sort(), kb = Object.keys(b).filter((k) => k !== 'ms').sort();
  if (ka.join() !== kb.join()) return `${caminho}: chaves ${ka} × ${kb}`;
  for (const k of ka) {
    const d = diferenca((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${caminho}.${k}`);
    if (d) return d;
  }
  return null;
}

const S = 42;
const [OX, OZ] = origemDoSelo(S);

describe('M-L5 — janela igual com e sem a memória de aguaEm', () => {
  esquecerBacias();
  describe.each([
    ['do selo', 0],
    ['vizinha, com a memória da anterior', 16],
  ])('janela %s', (_, d) => {
    let sem: ReturnType<typeof prepararJanela>;
    // À parte: as duas janelas num caso só passavam do limite de tempo no CI.
    beforeAll(() => {
      memoriaDaAgua(false);
      sem = prepararJanela(OX + d, OZ, S);
      memoriaDaAgua(true);
    });
    it('dá os mesmos dados', () => {
      expect(diferenca(prepararJanela(OX + d, OZ, S), sem, 'janela')).toBeNull();
    });
  });
});
