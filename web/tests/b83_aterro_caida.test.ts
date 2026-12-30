import { describe, expect, it } from 'vitest';
import { NOMES_JOBS } from '../src/registro_desempenho';
import type { FormaCaida } from '../src/sim/caidas';
import { planejarFlora, recentesDaRegiao, resumoDaFlora } from '../src/sim/flora_plano';
import { alturaJogoEm, campoDoJogo } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { SELO_RELEVO, aplicarEdicoes, deltaEm, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { DENSIDADE_SUB_BOSQUE_JOGO, chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { janelaDeTeste } from './apoio/cena_node';
import { floraDoJogo } from './apoio/flora';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';
import { montagemDeTeste } from './apoio/montagem_node';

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

  // A cova da grama lê os selos do campo em que o chunk nasce: as touceiras são as dos troncos que os aterros não tiraram.
  it.each([[42, 176, -96, 3], [1234, 160, -160, 0], [5, 64, 64, 3]])('semente %i, janela %i,%i, aterros a partir de %i: a grama do chunk guarda as touceiras dos mesmos troncos', (s, x, z, anda) => {
    const { mapa, veg } = janelaComVegetacao(s, x, z), flora = { vegetacao: veg, densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO, densidadeArvores: 1 };
    const doChunk = (v: number): number => Math.floor(v / TAMANHO_CHUNK), selos: EdicaoRelevo[] = [];
    const antes = recentesDaRegiao(mapa, veg, DENSIDADE_SUB_BOSQUE_JOGO, (px, pz) => alturaJogoEm(px, pz, s), []);
    for (let j = anda; j < mapa.altura; j += 6) for (let i = anda; i < mapa.largura; i += 6) selos.push({ x: x + i, z: z + j, ...SELO_RELEVO.aterro });
    const campo = campoDoJogo(x, z, mapa.largura, mapa.altura, s);
    aplicarEdicoes(campo, selos);
    const chunks = [...new Map(antes.map((t) => [`${doChunk(t.x)},${doChunk(t.z)}`, [doChunk(t.x), doChunk(t.z)] as const])).values()].slice(0, 3);
    expect(chunks.length).toBeGreaterThan(0);
    for (const g of gramaDosChunks(chunks, s, undefined, campo, undefined, flora)) {
      const tufos = [...(g.lote.touceiras ?? [])].map((t) => t.split(',').map(Number));
      for (const t of antes.filter((q) => doChunk(q.x) === g.cx && doChunk(q.z) === g.cz)) {
        expect(tufos.some(([tx, tz]) => Math.hypot(tx - t.x, tz - t.z) < 2.5), `tronco em ${lugar(t)}`).toBe(true);
      }
    }
  });

  it('a cena sem o Worker lê os selos do chão: os mesmos troncos que ele entrega, com e sem os aterros', () => {
    const [s, x, z] = JANELAS_4_SEMENTES[0], selos: EdicaoRelevo[] = [];
    for (let j = 0; j < 80; j += 6) for (let i = 0; i < 80; i += 6) selos.push({ x: x + i, z: z + j, ...SELO_RELEVO.aterro });
    const doWorker = (edicoes: readonly EdicaoRelevo[]) =>
      prepararJanela(x, z, s, chunksDaJanela(x, z), edicoes, RESUMO, { semGrama: true }).floras!.filter((f) => f.caidas?.length).slice(0, 3);
    const comAterros = doWorker(selos), { mapa, vegetacao } = janelaDeTeste(x, z, s, selos), criar = montagemDeTeste(selos);
    expect(comAterros.length).toBe(3);
    const daCena = comAterros.map((f) => {
      const chunk = criar(f.cx, f.cz, { mapa, vegetacao }, new Map());
      while (NOMES_JOBS[chunk.proximoJob] !== 'plantio') chunk.passoJob();
      return chunk.caidas;
    });
    expect(daCena).toEqual(comAterros.map((f) => f.caidas));
    const troncos = (l: readonly (readonly FormaCaida[])[]) => l.flat().map((c) => lugar({ x: c.x0, z: c.z0 }));
    expect(troncos(daCena)).toEqual(troncos(doWorker([]).map((f) => f.caidas!)));
  });
});
