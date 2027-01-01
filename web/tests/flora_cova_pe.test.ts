import { describe, expect, it } from 'vitest';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { DENSIDADE_SUB_BOSQUE_JOGO, prepararJanela } from '../src/sim/mapa/preparo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { FOLGA_NO_PE, noPeDaFormacao } from '../src/sim/mapa/formacoes_montanha';
import { arbustosDoChunk } from '../src/sim/mapa/mancha_contato';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { regiaoDaGrama } from '../src/sim/mapa/regiao';
import { regraDaRegiao } from '../src/sim/mapa/regra_grama';
import { chaoDoChunk } from '../src/sim/mapa/relevo_chunk';
import { covasDaRegiao } from '../src/sim/mapa/tiradas_grama';
import { floraDoJogo } from './apoio/flora';

/** Onde a planta de chão não nasce: a cova da árvore caída e o pé da formação de pedra. */
const RESUMO = resumoDaFlora(floraDoJogo());
const PLANTA = /^(Samambaias|Sub_bosque|F2_|Frio_|Urz|Giesta)/;
type Chunk = readonly [semente: number, cx: number, cz: number];

/** O chunk como o Worker o entrega ao jogo, e as plantas de pé nele. */
function chunk([s, cx, cz]: Chunk) {
  const d = prepararJanela((cx - 2) * TAMANHO_CHUNK, (cz - 2) * TAMANHO_CHUNK, s, [[cx, cz]], [], RESUMO, { semGrama: true }), { flora, abrigos } = d.floras![0];
  const plantas = flora.grupos.filter((g) => PLANTA.test(g.malha))
    .flatMap((g) => Array.from({ length: g.quantidade }, (_, i) => ({ malha: g.malha, x: flora.matrizes[(g.inicio + i) * 16 + 12], z: flora.matrizes[(g.inicio + i) * 16 + 14] })));
  return { d, plantas, abrigos: abrigos! };
}

describe('a urze não nasce na cova da árvore caída', () => {
  const naRegiao = ([s, cx, cz]: Chunk, { mapa, vegetacao }: ReturnType<typeof chunk>['d']) => {
    const regiao = regiaoDaGrama(cx, cz, cx, cz, s), chao = chaoDoChunk({ campo: mapa.relevo!, semente: s });
    const covas = covasDaRegiao(regiao, s, mapa.relevo!, { vegetacao, densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO })!;
    const plano = (naCova: typeof covas.tira) => planejarFlora(regiao, { ...vegetacao, arvores: [] }, RESUMO, { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: chao, naCova }).itens;
    const sem = plano(() => false);
    return { regiao, chao, covas, plano, sem, dentro: sem.filter((i) => PLANTA.test(i.malha) && covas.tira(i.x, i.z, 0)) };
  };

  // Nos dois últimos a cova é da árvore do chunk vizinho.
  const casos: readonly Chunk[] = [[7, 11, 1], [31, 13, 17], [113, -14, 18], [14, -5, -11], [14, -4, -11], [97, -1, -5]];
  it.each(casos)('semente %i, chunk %i,%i: sai a da cova, e nada mais muda de lugar', (...c) => {
    const { d, plantas } = chunk(c), { covas, plano, sem, dentro } = naRegiao(c, d);
    expect(plantas.some((p) => p.malha.startsWith('Urz'))).toBe(true);
    expect(plantas.filter((p) => covas.tira(p.x, p.z, -0.01))).toEqual([]);
    // O mesmo plano sem cova nenhuma: a diferença é só o que nascia dentro dela.
    expect(dentro.some((i) => i.tipo === 'urze')).toBe(true);
    expect(plano(covas.tira)).toEqual(sem.filter((i) => !dentro.includes(i)));
  });

  it.each([casos[2], casos[3]])('semente %i, chunk %i,%i: no lote do jogo, em volta da cova volta a cerda que a urze escondia', (...c) => {
    const [s, cx, cz] = c, { d } = chunk(c), { regiao, chao, covas } = naRegiao(c, d);
    const sob = (k?: typeof covas) => regraDaRegiao(regiao, s, undefined, chao, k).sobPlanta!, com = sob(covas), antes = sob();
    const { lote } = gramaDosChunks([[cx, cz]], s, undefined, d.mapa.relevo, undefined, { vegetacao: d.vegetacao, densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO })[0];
    const voltou = Array.from({ length: lote.tufos }, (_, i) => [lote.matrizesTufos[i * 16 + 12], lote.matrizesTufos[i * 16 + 14]] as const)
      // Os tufos da touceira da árvore nascem de qualquer jeito.
      .filter(([x, z]) => antes(x, z) && !com(x, z) && !covas.tufos.some((q) => Math.hypot(q.x - x, q.z - z) < 1e-3));
    expect(voltou.length).toBeGreaterThan(0);
  });
});

describe('a moita não nasce no pé da formação de pedra', () => {
  const casos: readonly Chunk[] = [[2, -48, 14], [5, -46, -17], [7, 29, 58], [10, 46, 19]];
  it.each(casos)('semente %i, chunk %i,%i: nem a de fruto nem a de esconder', (...c) => {
    const [s, cx, cz] = c, { plantas, abrigos } = chunk(c);
    const moitas = [...plantas.filter((p) => !p.malha.startsWith('Urz')), ...abrigos, ...arbustosDoChunk(cx, cz, s)];
    expect(moitas.filter((p) => noPeDaFormacao(p.x, p.z, s, FOLGA_NO_PE - 0.01))).toEqual([]);
    expect(moitas.some((p) => noPeDaFormacao(p.x, p.z, s, 7))).toBe(true);
  }, 60_000);
});
