import { describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { regiaoDoChunk, relevoDoChunkComRegiao } from '../src/sim/mapa/margem_chunk';
import { SELO_RELEVO, aplicarEdicoes, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { trocarMemoriaHidro } from '../src/sim/mapa/hidrografia';
import { chaveDoMundo } from '../src/sim/mapa/montanha';
import type { ChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import type { MemoChunks } from '../src/sim/mapa/regiao';
import { HashTeste } from './apoio/hash';

/**
 * Lote 11: o relevo do chunk feito com os pesos que o
 * Worker manda com a margem é o MESMO, byte a byte (alturas, pesos e
 * normais), do relevo que calcula os pesos na thread principal — com lago e
 * com cratera — e não lê a hidrografia (as bacias frias eram o pico de 60–80
 * ms do job `relevo` no aparelho).
 */

function hash(c: ChunkRelevo): string {
  const h = new HashTeste();
  for (const a of [c.campo.base, c.pesos, c.normais]) h.bytes(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  return h.valor;
}

/** Bacias guardadas pela hidrografia desta "thread" na semente. */
function bacias(semente: number): number {
  const m = trocarMemoriaHidro();
  const n = m.caches.get(chaveDoMundo(semente))?.size ?? 0;
  trocarMemoriaHidro(m);
  return n;
}

// Semente do registro do aparelho (0.1.28): os chunks com lago dos picos e vizinhos.
const CASOS: Array<[string, number, [number, number], Array<[number, number]>, EdicaoRelevo[]]> = [
  ['lago, semente do aparelho', 1691292606, [224, 112], [[17, 9], [17, 10], [18, 10]], []],
  ['lago, janela vizinha', 1691292606, [256, 160], [[17, 10], [19, 13]], []],
  ['cratera no chunk e na divisa', 42, [0, 0], [[2, 2], [2, 3], [1, 2]],
    [{ x: 40.5, z: 47.5, ...SELO_RELEVO.cratera }, { x: 20, z: 21, ...SELO_RELEVO.aterro }]],
];

describe('pesos do relevo vindos do Worker', () => {
  it.each(CASOS)('%s: mesmo relevo, sem ler a hidrografia', (_n, semente, [ox, oz], chunks, edicoes) => {
    // "Worker": a memória da hidrografia dele.
    const principal = trocarMemoriaHidro();
    const dados = prepararJanela(ox, oz, semente, chunks, edicoes);
    trocarMemoriaHidro(principal);
    // Thread principal: o mapa da janela com os selos, como a cena o tem.
    const mapa = gerarJanela(ox, oz, semente);
    aplicarEdicoes(mapa.relevo!, edicoes);
    mapa.edicoesGrama = edicoes.length;
    const memo: MemoChunks = new Map();
    for (const ch of dados.chunksMapa ?? []) memo.set(`${ch.cx},${ch.cz}`, ch);
    let comAgua = 0;
    for (const [cx, cz] of chunks) {
      const m = dados.margens!.find((x) => x.cx === cx && x.cz === cz)!;
      expect(m.pesos).toBeInstanceOf(Uint8Array);
      if (m.margem) comAgua++;
      const regiao = regiaoDoChunk(cx, cz, mapa, memo);
      // Com o que o Worker manda (pesos, trilha e tom, como na cena) e a hidrografia vazia: nenhuma bacia lida.
      const salva = trocarMemoriaHidro();
      const doWorker = relevoDoChunkComRegiao(cx, cz, mapa, regiao, edicoes, m.pesos, m.trilha, m.tom);
      expect(bacias(semente)).toBe(0);
      trocarMemoriaHidro(salva);
      const aqui = relevoDoChunkComRegiao(cx, cz, mapa, regiao, edicoes);
      expect(hash(doWorker)).toBe(hash(aqui));
      expect(Buffer.from(doWorker.pesos).equals(Buffer.from(aqui.pesos))).toBe(true);
    }
    if (semente !== 42) expect(comAgua).toBeGreaterThan(0);
  });

  it('sem os pesos, as células de água leem as bacias (o custo que sai do quadro)', () => {
    const semente = 1691292606;
    const mapa = gerarJanela(224, 112, semente);
    const regiao = regiaoDoChunk(17, 10, mapa, new Map());
    const salva = trocarMemoriaHidro();
    relevoDoChunkComRegiao(17, 10, mapa, regiao, []);
    expect(bacias(semente)).toBeGreaterThan(0);
    trocarMemoriaHidro(salva);
  });
});
