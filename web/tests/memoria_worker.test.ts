import { describe, expect, it } from 'vitest';
import { SELO_RELEVO, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela, novaMemoriaJanela, TETO_CHUNKS_MEMORIA } from '../src/sim/mapa/janela';
import { chunksDaJanela, prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { origemDoSelo } from '../src/mundo_chunks';

/**
 * M-L4 (RV-M, 2026-12-14): o Worker guarda, entre pedidos, os chunks do mapa
 * e o campo de relevo sem edições da última janela. Numa caminhada (leste,
 * diagonal, volta e um selo no meio), cada preparo com a memória é igual,
 * campo a campo, ao preparo do zero; a memória não passa do teto e o que sai
 * dela é cópia (transferir não estraga a memória).
 */

/**
 * O primeiro caminho em que `a` e `b` diferem, ou `null` se são iguais: os
 * buffers byte a byte (−0 ≠ 0), os números por `Object.is`, e as mesmas
 * chaves dos dois lados. Os tempos (`ms`) e as funções ficam de fora.
 */
function desvio(a: unknown, b: unknown, onde = 'preparo'): string | null {
  if (typeof a === 'function' && typeof b === 'function') return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b) ? null : onde;
  if (a.constructor !== b.constructor) return onde;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    const bytes = (v: ArrayBufferView): Buffer => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    return bytes(a).equals(bytes(b)) ? null : onde;
  }
  if (a instanceof Map || a instanceof Set) return desvio([...a], [...(b as typeof a)], onde);
  const chaves = (o: object): string[] => Object.keys(o).filter((k) => k !== 'ms').sort();
  const ka = chaves(a), kb = chaves(b);
  if (ka.join() !== kb.join()) return `${onde}: chaves ${ka.join()} × ${kb.join()}`;
  for (const k of ka) {
    const d = desvio((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${onde}.${k}`);
    if (d) return d;
  }
  return null;
}

/** O preparo com os chunks do mapa em ordem de chave (a ordem da memória muda). */
function emOrdem(d: DadosJanelaPreparados): DadosJanelaPreparados {
  return { ...d, chunksMapa: [...d.chunksMapa!].sort((a, b) => a.cx - b.cx || a.cz - b.cz) };
}

/** Caminhada: leste, leste, diagonal, volta para oeste e um selo no meio. */
const PASSOS: Array<[number, number]> = [[0, 0], [16, 0], [32, 16], [16, 16]];

describe('M-L4 — memória do Worker entre pedidos', () => {
  it.each([['a janela inteira', 42, 0, 1], ['a caminhada', 42, 0, 2], ['o resto da caminhada', 42, 1, 4], ['a caminhada', 7, 0, 4], ['a caminhada', 1234, 0, 4]] as const)('%s da semente %i: cada preparo é igual ao feito do zero', (nome, semente, de, ate) => {
    const [ox, oz] = origemDoSelo(semente);
    const memoria = novaMemoriaJanela(semente);
    let anteriores = new Set<string>();
    const selo: EdicaoRelevo = { x: ox + 56.5, z: oz + 40.5, ...SELO_RELEVO.cratera };
    PASSOS.slice(0, ate).forEach(([dx, dz], k) => {
      const x = ox + dx, z = oz + dz;
      const todos = chunksDaJanela(x, z);
      // Como o jogo: o Worker prepara só os chunks que a cena ainda não tem.
      // Na primeira janela a memória está vazia: um caso confere os 25 chunks,
      // e os outros a coluna do leste (a borda que o passo 1 estende).
      const novos = k > 0 ? todos.filter((c) => !anteriores.has(c.join()))
        : nome === 'a janela inteira' ? todos : todos.filter(([cx]) => cx === todos[todos.length - 1][0]);
      expect(novos.length).toBeGreaterThanOrEqual(5);
      anteriores = new Set(todos.map((c) => c.join()));
      const edicoes = k >= 2 ? [selo] : [];
      const comMemoria = prepararJanela(x, z, semente, novos, edicoes, undefined, { estatico: true, memoria });
      if (k < de) return;
      const doZero = prepararJanela(x, z, semente, novos, edicoes, undefined, { estatico: true });
      expect(desvio(emOrdem(comMemoria), emOrdem(doZero)), `passo ${k} (${x}, ${z})`).toBeNull();
      // O que sai é cópia: zerar (como a transferência faz) não toca a memória.
      for (const c of comMemoria.chunksMapa ?? []) {
        c.nivel.fill(0);
        c.bioma.fill(0);
        c.pesos.fill(0);
      }
    });
    expect(memoria.chunks.size).toBeLessThanOrEqual(TETO_CHUNKS_MEMORIA);
    // O campo guardado é o da última janela, sem a cratera.
    const ultimo = PASSOS[ate - 1];
    expect(Array.from(memoria.campo!.base)).toEqual(Array.from(gerarJanela(ox + ultimo[0], oz + ultimo[1], semente).relevo!.base));
  });

  it('o teto: a memória guarda no máximo TETO_CHUNKS_MEMORIA chunks e solta os mais antigos', () => {
    const memoria = novaMemoriaJanela(42);
    // 5 janelas sem sobreposição: 125 chunks pedidos.
    for (let k = 0; k < 5; k++) gerarJanela(k * 400, 0, 42, memoria);
    expect(memoria.chunks.size).toBe(TETO_CHUNKS_MEMORIA);
    // A última janela inteira continua guardada.
    for (const [cx, cz] of chunksDaJanela(1600, 0)) expect(memoria.chunks.has(`${cx},${cz}`)).toBe(true);
    // Outra semente não usa a memória (nem a muda).
    const antes = memoria.chunks.size;
    expect(gerarJanela(0, 0, 7, memoria).relevo!.base).toEqual(gerarJanela(0, 0, 7).relevo!.base);
    expect(memoria.chunks.size).toBe(antes);
  });
});
