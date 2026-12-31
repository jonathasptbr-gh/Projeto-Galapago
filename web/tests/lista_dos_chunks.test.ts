import { describe, expect, it } from 'vitest';
import type { ChunkCena } from '../src/montagem_chunk';
import { listaDosChunks } from '../src/mundo_chunks';

type Falso = { colisoresCorpo: number[] };
const chunk = (...n: number[]): Falso => ({ colisoresCorpo: n });
const janela = (...c: Falso[]): readonly ChunkCena[] => c as unknown as readonly ChunkCena[];

describe('a lista de um campo de todos os chunks (`listaDosChunks`)', () => {
  it('parada é o mesmo objeto; refaz com outra janela, outro tanto de chunks ou outra lista num chunk', () => {
    const ler = listaDosChunks((c) => c.colisoresCorpo as unknown as readonly number[]);
    expect(ler(undefined)).toEqual([]);
    const chunks = [chunk(1, 2), chunk(), chunk(3)], a = ler(janela(...chunks));
    expect(a).toEqual([1, 2, 3]);

    const fixa = chunks as unknown as readonly ChunkCena[], b = ler(fixa);
    expect(b).not.toBe(a);
    expect(ler(fixa)).toBe(b);

    chunks[1].colisoresCorpo = [7];
    const c = ler(fixa);
    expect(c).toEqual([1, 2, 7, 3]);
    expect(ler(fixa)).toBe(c);

    chunks.push(chunk(9));
    expect(ler(fixa)).toEqual([1, 2, 7, 3, 9]);
    chunks.length = 1;
    expect(ler(fixa)).toEqual([1, 2]);
    // Sem janela não há lista, e a guardada continua valendo na volta.
    const d = ler(fixa);
    expect(ler(undefined)).toEqual([]);
    expect(ler(fixa)).toBe(d);
  });

  it('cada campo tem a sua memória', () => {
    const um = listaDosChunks((c) => c.colisoresCorpo), outro = listaDosChunks((c) => c.colisoresCorpo);
    const j = janela(chunk(1));
    expect(um(j)).not.toBe(outro(j));
    expect(um(j)).toEqual(outro(j));
  });
});
