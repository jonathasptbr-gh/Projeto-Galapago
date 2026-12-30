import { describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { celulaInicial, mundoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import terrenosJson from '../../dados/terrenos.json';
import { POI_INICIO_RAIO } from '../src/sim/mapa/clareiras';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { abrigoDePlantasEm, plantasDeAbrigo } from '../src/sim/mapa/mancha_contato';
import { moitasDaMataDoRelevo } from '../src/sim/mapa/moitas_mata';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { entradaFloraDoChunk, planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { floraDoJogo } from './apoio/flora';
import { janelaComVegetacao } from './apoio/janelas_flora';
import { montagemDeTeste } from './apoio/montagem_node';

const RESUMO = resumoDaFlora(floraDoJogo());
const BAIXAS = new Set(['samambaia', 'sub_bosque', 'arbusto', 'urze']);
/** Até onde ia o círculo limpo (u), do raio da clareira. */
const CIRCULO = POI_INICIO_RAIO + 0.8;

/** A janela (80 u) com o início no meio. */
const origem = (v: number): number => Math.floor((v - 40) / TAMANHO_CHUNK) * TAMANHO_CHUNK;

describe('CB7 — onde ela nasce não há marca', () => {
  const casos = [42, 7, 1234, 5, 9001, 77, 123, 2024, 31, 640, 73, 107, 174, 244, 31337].map((semente) => {
    const [ix, iz] = inicioDoMundo(semente), x = ix + 0.5, z = iz + 0.5;
    const { mapa, veg } = janelaComVegetacao(semente, origem(ix), origem(iz), DENSIDADE_ARVORES_JOGO);
    const plano = planejarFlora(mapa, veg, RESUMO, { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: (a, b) => alturaJogoEm(a, b, semente) });
    return { semente, x, z, veg, itens: plano.itens.map((i) => ({ ...i, d: Math.hypot(i.x - x, i.z - z) })) };
  });

  it('ela nasce fora da montanha, em chão firme, seco e aberto', () => {
    for (const semente of [1, 7, 42, 99, 1234, 2024, 20261130, 555]) {
      const [x, z] = inicioDoMundo(semente), m = primeiraMontanha(semente), mapa = gerarJanela(...origemDoSelo(semente), semente);
      expect(Math.hypot(x - m.x, z - m.z), `semente ${semente}`).toBeGreaterThan(RAIO_MACICO);
      const mundo = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never), p = mundo.centro(celulaInicial(mapa, mundo, semente));
      expect([mundo.falesiaEm(p), mundo.noRecanto(p), !!aguaFixaEm(mapa.origem[0] + p.x / 32, mapa.origem[1] + p.y / 32, semente)], `semente ${semente}`).toEqual([false, false, false]);
      expect(mundo.inclinacaoNo(p), `semente ${semente}`).toBeLessThan(20);
    }
  }, 60_000);

  it('a clareira do início continua valendo para a flora do chunk dela', () => {
    for (const { semente, x, z, veg } of casos) {
      const inicio = veg.pois.find((p) => p.tipo === 'inicio');
      expect(inicio, `semente ${semente}`).toMatchObject({ x, z });
      expect(entradaFloraDoChunk(Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK), TAMANHO_CHUNK, veg).vegetacao.pois).toContain(inicio);
    }
  });

  it('nenhuma clareira é desenhada no chão: o chunk do início só tem o que os outros têm', () => {
    const { semente, x, z, veg } = casos[0], chunk = montagemDeTeste()(Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK), { mapa: gerarJanela(origem(x), origem(z), semente), vegetacao: veg }, new Map());
    while (!chunk.passoJob());
    const conhecidos = ['terreno_gerado', 'relevo', 'lago_rio', 'flora_detalhada', 'sombra-moita-beira', 'grama'];
    expect(chunk.grupo.children.map((c) => c.name).filter((n) => !conhecidos.includes(n))).toEqual([]);
    expect(chunk.grupo.children.length).toBeGreaterThan(3);
  }, 60_000);

  it('as plantas baixas nascem ali como em volta, menos em cima dela', () => {
    let dentro = 0, volta = 0;
    for (const { semente, itens } of casos) {
      const baixas = itens.filter((i) => BAIXAS.has(i.tipo));
      expect(baixas.filter((i) => i.d <= 2), `semente ${semente}`).toEqual([]);
      dentro += baixas.filter((i) => i.d < CIRCULO).length;
      volta += baixas.filter((i) => i.d >= CIRCULO && i.d < 12).length;
    }
    const razao = (dentro / (CIRCULO ** 2 - 2 ** 2)) / (volta / (12 ** 2 - CIRCULO ** 2));
    console.log(`CB7 início: ${dentro} plantas baixas dentro do círculo, ${volta} em volta (até 12 u); densidade ${razao.toFixed(2)} da de volta`);
    expect(razao).toBeGreaterThan(0.6);
    expect(razao).toBeLessThan(1.6);
  });

  it('nada que a prenda nem a esconda: sem árvore, pedra, tronco nem moita de esconder', () => {
    for (const { semente, x, z, veg, itens } of casos) {
      // nem a amora mais larga (nas cinco últimas sementes ela cairia a menos de 1,5 u)
      expect(abrigoDePlantasEm(plantasDeAbrigo(itens), x, z), `semente ${semente}`).toBe(0);
      for (const a of veg.arvores) expect(Math.hypot(a.x - x, a.z - z), `semente ${semente}`).toBeGreaterThan(POI_INICIO_RAIO);
      expect(itens.filter((i) => ['rocha', 'tronco_caido', 'galho'].includes(i.tipo) && i.d <= CIRCULO), `semente ${semente}`).toEqual([]);
      expect(moitasDaMataDoRelevo(x - CIRCULO, z - CIRCULO, x + CIRCULO, z + CIRCULO, semente).filter((m) => Math.hypot(m.x - x, m.z - z) < CIRCULO), `semente ${semente}`).toEqual([]);
    }
  });
});
