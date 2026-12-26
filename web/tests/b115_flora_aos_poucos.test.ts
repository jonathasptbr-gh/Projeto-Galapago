import { afterAll, describe, expect, it, vi } from 'vitest';
import { definirMedidorJobs, origemDoSelo } from '../src/mundo_chunks';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import * as gramaChunk from '../src/sim/mapa/grama_chunk';
import * as preparo from '../src/sim/mapa/preparo';
import { janelaDeTeste, montarCenaNode, type CenaNode } from './apoio/cena_node';

describe('B115 — a flora e os selos', () => {
  const SEMENTE = 42, origem = origemDoSelo(SEMENTE), edicoes: EdicaoRelevo[] = [];
  let boot: Promise<CenaNode> | null = null;
  let espera = (..._: number[]): boolean => false;
  // Com as malhas da flora: sem elas o job dela não faz nada.
  const cenaDoBoot = () => (boot ??= montarCenaNode(janelaDeTeste(...origem, SEMENTE), { edicoes: () => edicoes, esperaPlantio: (...a) => espera(...a) }, true));
  afterAll(async () => { definirMedidorJobs(null); vi.restoreAllMocks(); (await boot)?.soltar(); });
  const viz = janelaDeTeste(origem[0] + 16, origem[1], SEMENTE), fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
  const cx = origem[0] / 16 + 5, cz0 = origem[1] / 16, FLORA = 6, PLANTIO = 7;
  const noChunk = (cz: number): EdicaoRelevo => ({ x: cx * 16 + 8, z: cz * 16 + 8, raio: 3, altura: -0.8 });

  it('a flora sem os dados do Worker anda em muitos passos; um selo no meio, ou com ela pronta, a recomeça; e a grama do selo se replanta em pedaços', async () => {
    const { cena } = await cenaDoBoot(), cz = cz0, conta = { obras: 0, prontas: 0 }, passos = new Map<number, number>();
    const real = preparo.floraDoChunkAosPoucos;
    const espiao = vi.spyOn(preparo, 'floraDoChunkAosPoucos').mockImplementation(function* (...a) {
      conta.obras++;
      const r = yield* real(...a);
      conta.prontas++;
      return r;
    });
    // O relógio anda a cada leitura: um pedaço por passo, em qualquer máquina.
    let t = performance.now();
    const relogio = vi.spyOn(performance, 'now').mockImplementation(() => (t += 10));
    definirMedidorJobs((k, _ms, x, z) => { if (x === cx && z === cz) passos.set(k, (passos.get(k) ?? 0) + 1); });
    const passo = () => cena.passoChunks(0, [[cx, cz]]);
    try {
      const d = preparo.prepararJanela(origem[0] + 16, origem[1], SEMENTE, [[cx, cz]]);
      expect(cena.garantirChunk(cx, cz, fonte, { lote: d.gramaChunks[0].lote, agua: d.margens?.[0], baseSelos: 0 })).toBe(true);
      for (let i = 0; i < 100 && !conta.obras; i++) passo();
      expect(conta.obras).toBe(1);
      expect(conta.prontas).toBe(0);
      edicoes.push(noChunk(cz));
      passo();
      expect(conta.obras).toBe(2);
      for (let i = 0; i < 2000 && !conta.prontas; i++) passo();
      expect(conta).toEqual({ obras: 2, prontas: 1 });
      edicoes.push(noChunk(cz));
      passo();
      expect(conta.obras).toBe(3);
      for (let i = 0; i < 20_000 && !passos.has(PLANTIO + 1); i++) passo();
      relogio.mockRestore();
      for (let i = 0; i < 4000 && !cena.chunkMontado(cx, cz); i++) passo();
      expect(cena.chunkMontado(cx, cz)).toBe(true);
      expect(conta.obras).toBe(3);
      expect(passos.get(FLORA)).toBeGreaterThan(6);
      expect(passos.get(PLANTIO)).toBeGreaterThan(50);
    } finally {
      definirMedidorJobs(null);
      relogio.mockRestore();
      espiao.mockRestore();
      edicoes.length = 0;
    }
  }, 60_000);

  it('a grama plantada aqui depois de um selo já o viu: o job do plantio não a refaz', async () => {
    const { cena } = await cenaDoBoot(), cz = cz0 + 1, e = vi.spyOn(gramaChunk, 'gramaDosChunksAosPoucos');
    try {
      edicoes.push(noChunk(cz));
      while (!cena.plantarAntes(cx, cz, fonte, 5));
      for (let i = 0; i < 4000 && !cena.chunkMontado(cx, cz); i++) cena.passoChunks(0, [[cx, cz]]);
      expect(cena.chunkMontado(cx, cz)).toBe(true);
      expect(e).toHaveBeenCalledTimes(1);
    } finally {
      e.mockRestore();
      edicoes.length = 0;
    }
  }, 60_000);

  it('enquanto algo que o plantio lê vem de um Worker, o plantio adiantado espera, sem começar conta nenhuma', async () => {
    const { cena } = await cenaDoBoot(), cz = cz0 + 3, e = vi.spyOn(gramaChunk, 'gramaDosChunksAosPoucos'), pedidos: number[][] = [];
    try {
      espera = (...a) => { pedidos.push(a); return true; };
      expect(cena.plantarAntes(cx, cz, fonte, 5)).toBe(false);
      expect(e).not.toHaveBeenCalled();
      const [x0, z0, x1, z1] = pedidos[0];
      expect([x0 < cx * 16 - 16, z0 < cz * 16 - 16, x1 > cx * 16 + 32, z1 > cz * 16 + 32]).toEqual([true, true, true, true]);
      espera = () => false;
      cena.plantarAntes(cx, cz, fonte, 5);
      expect(e).toHaveBeenCalledTimes(1);
    } finally {
      e.mockRestore();
    }
  }, 60_000);

  it('a conta que falha lança uma vez só, e o chunk segue para a montagem', async () => {
    const { cena } = await cenaDoBoot(), cz = cz0 + 2;
    const e = vi.spyOn(gramaChunk, 'gramaDosChunksAosPoucos').mockImplementationOnce(function* () {
      yield;
      yield;
      throw new Error('de propósito');
    });
    try {
      expect(cena.plantarAntes(cx, cz, fonte, 0)).toBe(false);
      expect(cena.plantarAntes(cx, cz, fonte, 0)).toBe(false);
      expect(() => cena.plantarAntes(cx, cz, fonte, 0)).toThrow('de propósito');
      expect(cena.plantarAntes(cx, cz, fonte, 0)).toBe(true);
      for (let i = 0; i < 4000 && !cena.chunkMontado(cx, cz); i++) cena.passoChunks(0, [[cx, cz]]);
      expect(cena.chunkMontado(cx, cz)).toBe(true);
    } finally {
      e.mockRestore();
    }
  }, 60_000);
});
