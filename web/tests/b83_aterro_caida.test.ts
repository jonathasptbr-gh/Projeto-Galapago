import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planejarFlora, recentesDaRegiao, resumoDaFlora } from '../src/sim/flora_plano';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { SELO_RELEVO, deltaEm, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { DENSIDADE_SUB_BOSQUE_JOGO, chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { floraDoJogo } from './apoio/flora';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';

/** B83 — o aterro no pé, no meio ou na ponta de uma árvore caída não a tira do lugar nem traz outra. */
const RESUMO = resumoDaFlora(floraDoJogo({ estilo: false }));
const lugar = (i: { x: number; z: number }): string => `${i.x.toFixed(3)},${i.z.toFixed(3)}`;

describe('B83: o aterro perto de um tronco caído', () => {
  // Uma malha de aterros sobre a janela inteira, em dois encaixes: cada tronco, também o que não nasceu por ser ponte, fica com um no pé, no meio ou na ponta.
  it.each(JANELAS_4_SEMENTES.flatMap((j) => [0, 3].map((anda) => [...j, anda] as const)))('semente %i, janela %i,%i, aterros a partir de %i: ficam os mesmos troncos, no desenho e na cova da grama', (s, x, z, anda) => {
    const { mapa, veg } = janelaComVegetacao(s, x, z), base = (px: number, pz: number): number => alturaJogoEm(px, pz, s);
    const troncos = (selos: readonly EdicaoRelevo[]) => {
      const alturaChao = (px: number, pz: number): number => base(px, pz) + deltaEm(selos, px, pz);
      return {
        chao: planejarFlora(mapa, veg, RESUMO, { alturaChao, crateras: [], selosEmVolta: selos }).itens.filter((i) => i.tipo === 'tronco_caido'),
        grama: recentesDaRegiao(mapa, veg, DENSIDADE_SUB_BOSQUE_JOGO, alturaChao, selos).map(lugar),
      };
    };
    const antes = troncos([]);
    expect(antes.chao.length).toBeGreaterThan(0);
    const selos: EdicaoRelevo[] = [];
    for (let j = anda; j < mapa.altura; j += 6) for (let i = anda; i < mapa.largura; i += 6) selos.push({ x: mapa.origem[0] + i, z: mapa.origem[1] + j, ...SELO_RELEVO.aterro });
    const depois = troncos(selos);
    expect(depois.chao.map(lugar)).toEqual(antes.chao.map(lugar));
    expect(depois.grama).toEqual(antes.grama);
  });

  // O caminho do jogo: o preparo do Worker, no chão de malha.
  it.each(JANELAS_4_SEMENTES)('semente %i, janela %i,%i: o preparo da janela entrega os mesmos troncos', (s, x, z) => {
    const preparo = (edicoes: readonly EdicaoRelevo[]): string[] =>
      prepararJanela(x, z, s, chunksDaJanela(x, z), edicoes, RESUMO, { semGrama: true }).floras!.flatMap((f) => (f.caidas ?? []).map((c) => lugar({ x: c.x0, z: c.z0 }))).sort();
    const antes = preparo([]), selos: EdicaoRelevo[] = [];
    expect(antes.length).toBeGreaterThan(0);
    for (let j = 0; j < 80; j += 6) for (let i = 0; i < 80; i += 6) selos.push({ x: x + i, z: z + j, ...SELO_RELEVO.aterro });
    expect(preparo(selos)).toEqual(antes);
  });

  it('a cena sem o Worker e a cova da grama leem os mesmos selos do chão', () => {
    const fonte = (nome: string): string => readFileSync(new URL(`../src/${nome}.ts`, import.meta.url), 'utf8');
    // A cena chama a conta do Worker com o relevo do chunk, e é ela que lê os selos dele.
    expect(fonte('mundo_chunks')).toContain('floraDoChunkAosPoucos(cx, cz, mapaJanela, regiao, relevoChunk, ');
    expect(fonte('mundo_chunks')).not.toContain('planejarFlora(');
    expect(fonte('sim/mapa/preparo')).toContain('selosEmVolta: (relevo.campo as CampoEditavel).selos,');
    expect(fonte('sim/mapa/grama_chunk')).toContain('chaoDoChunk({ campo, semente }), (campo as CampoEditavel).selos ?? [])');
  });
});
