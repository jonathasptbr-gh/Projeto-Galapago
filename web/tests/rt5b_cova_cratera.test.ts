import { afterEach, describe, expect, it } from 'vitest';
import { ARVORE_CAIDA, gramaDasRecentes, troncoDaRecente } from '../src/sim/arvore_deitada';
import { recentesDaRegiao, resumoDaFlora } from '../src/sim/flora_plano';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { cartoesDaBeira, type PlantaBeira } from '../src/sim/mapa/beira_plantas';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { SELO_RELEVO, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { arbustosDoChunk } from '../src/sim/mapa/mancha_contato';
import { DENSIDADE_SUB_BOSQUE_JOGO, chunksDaJanela, prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { floraDoJogo } from './apoio/flora';

/** RT5b — a caída junto da cratera na divisa do chunk e a moita de esconder na cova. */
const RESUMO = resumoDaFlora(floraDoJogo());
const JANELAS: ReadonlyArray<[number, number, number]> = [[42, 176, -96], [7, 0, 0], [1234, 160, -160], [5, 64, -128]];
const preparar = ([s, x, z]: readonly [number, number, number], edicoes: readonly EdicaoRelevo[] = [], chunks = chunksDaJanela(x, z)): DadosJanelaPreparados =>
  prepararJanela(x, z, s, chunks, edicoes, RESUMO);
interface Caida { chunk: [number, number]; m: number[] }
const recentesDe = (d: DadosJanelaPreparados): Caida[] => d.floras!.flatMap((f) => f.flora.grupos.filter((g) => troncoDaRecente(g.malha))
  .flatMap((g) => Array.from({ length: g.quantidade }, (_, k) => ({ chunk: [f.cx, f.cz] as [number, number], m: [...f.flora.matrizes.slice((g.inicio + k) * 16, (g.inicio + k + 1) * 16)] }))));

afterEach(() => { ARVORE_CAIDA.nova = true; });

describe('RT5b — a cratera na divisa', () => {
  it('a caída recente deita como antes da cratera, no chunk da cratera ou no do lado', () => {
    let foraDoCampo = 0;
    for (const j of JANELAS) {
      for (const c of recentesDe(preparar(j))) {
        // A cratera no chão sob a copa, que passa da divisa quando a árvore está perto dela.
        const s = Math.hypot(c.m[0], c.m[1], c.m[2]), px = c.m[12] + (c.m[0] / s) * 4.5 * s, pz = c.m[14] + (c.m[2] / s) * 4.5 * s;
        if (Math.floor(px / TAMANHO_CHUNK) === c.chunk[0] && Math.floor(pz / TAMANHO_CHUNK) === c.chunk[1]) continue;
        foraDoCampo++;
        for (const longe of [0, 2.2]) {
          const selo = { x: px + (c.m[0] / s) * longe, z: pz + (c.m[2] / s) * longe, ...SELO_RELEVO.cratera };
          const depois = recentesDe(preparar(j, [selo], [c.chunk])).find((q) => Math.hypot(q.m[12] - c.m[12], q.m[14] - c.m[14]) < 1e-3)!;
          expect(depois, `${j} ${c.m[12]},${c.m[14]}`).toBeDefined();
          for (let i = 0; i < 12; i++) expect(depois.m[i], `${j} ${c.m[12]},${c.m[14]} eixo ${i}`).toBeCloseTo(c.m[i], 2);
        }
      }
    }
    expect(foraDoCampo).toBeGreaterThan(3);
  }, 90_000);
});

describe('RT5b — a moita de esconder na cova', () => {
  it('sai com a grama, o abrigo e a sombra; as outras ficam', () => {
    let naCova = 0, fora = 0;
    for (const j of [...JANELAS, [6, 0, 0], [11, 96, 96], [21, -96, 64], [99, 160, 0]] as const) {
      const d = preparar(j), s = j[0];
      const { tira } = gramaDasRecentes(recentesDaRegiao(d.mapa, d.vegetacao, DENSIDADE_SUB_BOSQUE_JOGO, (x, z) => alturaChao(d.mapa.relevo!, x, z, s), []));
      const cartoes = (x: DadosJanelaPreparados): number => x.gramaChunks.reduce((n, g) => n + g.lote.beira, 0);
      const tiradas: PlantaBeira[] = [];
      d.floras!.forEach((f) => {
        for (const p of arbustosDoChunk(f.cx, f.cz, s)) {
          const abriga = f.abrigos!.some((a) => a.especie === 'moita_beira' && a.x === p.x && a.z === p.z);
          expect(abriga).toBe(!tira(p.x, p.z, 0));
          if (abriga) fora++; else tiradas.push(p);
        }
      });
      naCova += tiradas.length;
      if (!tiradas.length) continue;
      // Na grama saem os cartões delas, e só eles.
      ARVORE_CAIDA.nova = false;
      const antes = cartoes(prepararJanela(j[1], j[2], s, chunksDaJanela(j[1], j[2])));
      ARVORE_CAIDA.nova = true;
      expect(antes - cartoes(d)).toBe(cartoesDaBeira(tiradas).length);
    }
    expect(naCova).toBeGreaterThan(0);
    expect(fora).toBeGreaterThan(20);
  }, 90_000);
});
