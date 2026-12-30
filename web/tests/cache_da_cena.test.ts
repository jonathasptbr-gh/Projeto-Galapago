import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarCacheDeChunks } from '../src/cache_chunks';
import { criarChunksRefeitos } from '../src/chunks_refeitos';
import { criarFilaDescarte } from '../src/fila_descarte';
import type { ChunkCena } from '../src/montagem_chunk';
import type { DadosChunks } from '../src/prefetch_worker';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import type { FonteChunk } from '../src/sim/mapa/dados_chunk';

/** Um chunk de mentira: monta em `jobs` passos e conta quantas vezes foi solto. */
function chunkFalso(cx: number, cz: number, jobs = 1) {
  const c = {
    chave: `${cx},${cz}`, cx, cz, usos: 0, grupo: new THREE.Group(), feitos: 0, solto: 0, recebidos: [] as unknown[],
    get pronto() { return c.feitos >= jobs; },
    passoJob: () => ++c.feitos >= jobs,
    esperaQuadro: () => false,
    receberDados: (d: unknown) => { c.recebidos.push(d); return true; },
    passosDescarte: () => [() => { c.solto++; }],
  };
  return c as typeof c & ChunkCena;
}
type Falso = ReturnType<typeof chunkFalso>;

function montar() {
  const grupo = new THREE.Group(), descarte = criarFilaDescarte();
  return { grupo, descarte, cache: criarCacheDeChunks(grupo, descarte) };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('o cache dos chunks da cena', () => {
  it('despeja só o que está longe, sem uso e sem proteção, na ordem em que entrou', () => {
    const { grupo, descarte, cache } = montar(), ordem: string[] = [];
    const [perto, longe, usado, protegido, longe2] = [[5, 0], [6, 0], [7, 0], [8, 0], [-2, 0]].map(([x, z]) => {
      const c = chunkFalso(x, z);
      c.passosDescarte = () => [() => { ordem.push(c.chave); }];
      grupo.add(cache.por(c).grupo);
      return c;
    });
    const liberar = cache.usar([usado], []);
    cache.proteger(new Set([protegido.chave]));
    cache.despejar([0, 0]);
    descarte.processar(Infinity);
    expect(ordem).toEqual([longe.chave, longe2.chave]);
    expect([perto, longe, usado, protegido, longe2].map((c) => [!!cache.pegar(c.cx, c.cz), c.grupo.parent === grupo])).toEqual([[true, true], [false, false], [true, true], [true, true], [false, false]]);
    // Liberar duas vezes não tira o uso de outra janela.
    const outra = cache.usar([usado], []);
    liberar();
    liberar();
    expect(usado.usos).toBe(1);
    outra();
    cache.despejar([0, 0]);
    expect([cache.pegar(7, 0), cache.tamanho]).toEqual([undefined, 2]);
  });

  it('o chunk trocado troca em TODAS as janelas vivas, com os usos, e guarda o lugar dele na ordem', () => {
    const { grupo, descarte, cache } = montar(), a = cache.por(chunkFalso(20, 0)), b = cache.por(chunkFalso(21, 0));
    const atual = [a, b], emPreparo = [a], aMontar = [a], solta = [a];
    const soltarAtual = cache.usar(atual, []), soltarPreparo = cache.usar(emPreparo, aMontar);
    cache.usar(solta, [])();
    grupo.add(a.grupo);
    const novo = chunkFalso(20, 0), eventos: string[] = [];
    grupo.addEventListener('childadded', () => eventos.push('entra'));
    grupo.addEventListener('childremoved', () => eventos.push('sai'));
    expect(cache.vale(a)).toBe(true);
    cache.trocar(a, novo, () => false);
    expect([atual, emPreparo, aMontar, solta]).toEqual([[novo, b], [novo], [novo], [a]]);
    expect([cache.vale(a), cache.pegar(20, 0), novo.usos]).toEqual([false, novo, 2]);
    expect(eventos).toEqual(['entra', 'sai']);
    soltarAtual();
    soltarPreparo();
    expect([novo.usos, b.usos]).toEqual([0, 0]);
    // A troca não manda a chave para o fim: a ordem do despejo é a de entrada.
    const ordem: string[] = [];
    novo.passosDescarte = () => [() => { ordem.push('novo'); }];
    b.passosDescarte = () => [() => { ordem.push('b'); }];
    cache.despejar([0, 0]);
    descarte.processar(Infinity);
    expect([(a as Falso).solto, ordem]).toEqual([1, ['novo', 'b']]);
  });

  it('o velho fora da cena só põe o novo nela se ele é da janela atual (ainda montava na troca)', () => {
    const { grupo, cache } = montar(), a = cache.por(chunkFalso(0, 0)), b = cache.por(chunkFalso(1, 0));
    const deA = chunkFalso(0, 0), deB = chunkFalso(1, 0);
    cache.trocar(a, deA, () => false);
    cache.trocar(b, deB, (c) => c === deB);
    expect(grupo.children).toEqual([deB.grupo]);
  });
});

describe('os chunks refeitos pela cratera', () => {
  const janela = (cx: number, cz: number, n: number): FonteChunk =>
    ({ mapa: { origem: [cx * TAMANHO_CHUNK, cz * TAMANHO_CHUNK], relevo: { origem: [cx * TAMANHO_CHUNK, cz * TAMANHO_CHUNK], largura: n * TAMANHO_CHUNK, altura: n * TAMANHO_CHUNK } }, vegetacao: {} }) as unknown as FonteChunk;
  function cena(atual: FonteChunk | null = janela(0, 0, 5)) {
    const m = montar(), criados: Array<{ c: Falso; fonte: FonteChunk; memo: unknown }> = [];
    let marcas = 0;
    const refeitos = criarChunksRefeitos({
      ...m,
      criar: (cx, cz, fonte, memo) => {
        const c = chunkFalso(cx, cz, 2);
        criados.push({ c, fonte, memo });
        return c;
      },
      edicoes: () => [{ x: 0, z: 0, raio: 3, altura: 1 }],
      atual: () => atual,
      naJanela: () => false,
      chaoMudou: () => { marcas++; },
    });
    return { ...m, refeitos, criados, marcas: () => marcas };
  }

  it('cada chunk nasce do campo que o cobre: o da janela atual, o da em preparo, ou sai do cache se ninguém o usa', () => {
    const { cache, refeitos, criados, marcas } = cena(), preparo = janela(3, 0, 5);
    const [dentro, soNoPreparo, orfao, orfaoUsado] = [[4, 0], [6, 0], [40, 0], [41, 0]].map(([x, z]) => cache.por(chunkFalso(x, z)));
    cache.usar([orfaoUsado], []);
    expect(refeitos.refazer([[4, 0], [6, 0], [40, 0], [41, 0], [9, 9]], [preparo])).toBe(2);
    expect(criados.map((x) => [x.c.chave, x.fonte === preparo])).toEqual([[dentro.chave, false], [soNoPreparo.chave, true]]);
    expect([cache.pegar(40, 0), cache.pegar(41, 0), marcas()]).toEqual([undefined, orfaoUsado, 1]);
    expect([refeitos.pendentes, refeitos.pendente(4, 0), refeitos.pendente(40, 0)]).toEqual([2, true, false]);
    expect((orfao as Falso).solto).toBe(0); // na fila do descarte, não solto na hora
  });

  it('os chunks do mesmo tiro e do mesmo mapa dividem a memória dele; outro mapa, outra', () => {
    const { cache, refeitos, criados } = cena();
    for (const x of [0, 1, 6]) cache.por(chunkFalso(x, 0));
    refeitos.refazer([[0, 0], [1, 0], [6, 0]], [janela(3, 0, 5)]);
    expect(criados[0].memo).toBeInstanceOf(Map);
    expect([criados[1].memo === criados[0].memo, criados[2].memo === criados[0].memo]).toEqual([true, false]);
  });

  it('sem janela na cena não há o que refazer', () => {
    const { cache, refeitos } = cena(null);
    cache.por(chunkFalso(0, 0));
    expect(refeitos.refazer([[0, 0]])).toBe(0);
  });

  it('espera o Worker, monta com o que ele mandou e troca; o 2º tiro solta o que ainda montava', () => {
    const { cache, descarte, refeitos, criados, marcas } = cena(janela(-1, 1, 5)), velho = cache.por(chunkFalso(1, 1));
    let responder: ((d: DadosChunks | null) => void) | null = null, pedido: unknown[] = [];
    refeitos.ligar((origem, chunks, selos, r) => { responder = r; pedido = [origem, chunks]; return selos.length === 1; });
    refeitos.refazer([[1, 1]]);
    expect(pedido).toEqual([[-TAMANHO_CHUNK, TAMANHO_CHUNK], [[1, 1]]]);
    expect([refeitos.processar(Infinity), criados[0].c.feitos]).toEqual([0, 0]);
    refeitos.refazer([[1, 1]]);
    descarte.processar(Infinity);
    expect([criados[0].c.solto, criados.length, refeitos.pendentes]).toEqual([1, 2, 1]);
    responder!({ gramaChunks: [{ cx: 1, cz: 1, lote: 'lote' }] } as unknown as DadosChunks);
    expect(criados[1].c.recebidos).toEqual([{ lote: 'lote', agua: undefined, flora: undefined, baseSelos: 1 }]);
    expect([refeitos.processar(Infinity), cache.pegar(1, 1), marcas()]).toEqual([1, criados[1].c, 1]);
    descarte.processar(Infinity);
    expect((velho as Falso).solto).toBe(1);
  });

  it('o Worker que recusa ou some não prende o chunk', () => {
    const { cache, refeitos } = cena();
    cache.por(chunkFalso(1, 1));
    refeitos.ligar(() => false);
    refeitos.refazer([[1, 1]]);
    expect(refeitos.processar(Infinity)).toBe(1);
    refeitos.ligar(() => true);
    refeitos.refazer([[1, 1]]);
    expect(refeitos.processar(Infinity)).toBe(0);
    const t = performance.now();
    vi.spyOn(performance, 'now').mockReturnValue(t + 60_000);
    expect(refeitos.processar(Infinity)).toBe(1);
  });
});
