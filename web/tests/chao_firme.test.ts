import { describe, expect, it } from 'vitest';
import terrenosJson from '../../dados/terrenos.json';
import { chaoFirmePerto } from '../src/sim/chao_firme';
import { LARGURA_JANELA, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { origemDaJanela } from '../src/sim/mapa/gerenciador';
import { formacoesDaMontanha, noPeDaFormacao } from '../src/sim/mapa/formacoes_montanha';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { dentroDeRochedo, pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { naCoroaDaSerra } from '../src/sim/mapa/pedras_serra';
import { RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { VERSAO_GERADOR } from '../src/sim/mapa/save';
import { SUPERFICIE } from '../src/sim/mundo';
import { lerVida, posicaoNaJanela, serializarVida } from '../src/sim/salvar_vida';
import { celulaInicial, mundoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { inicioDoMundo } from '../src/sim/mapa/inicio';

const PX = 32;
/** O canto da janela com o ponto no meio dela. */
const canto = (x: number, z: number): [number, number] =>
  origemDaJanela(Math.floor((x - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK, Math.floor((z - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK);
/** Uma vida como a gravou a versão 0.1.374, sem a versão do gerador. */
const vidaAntiga = (semente: number, x: number, z: number): string => JSON.stringify({
  versao: 1, sobrevivencia: { necessidades: { fome: 0.2, sede: 0.9, sono: 0.4, vida: 1, venenoS: 0, queimaduraS: 0, apagada: false },
    ciclo: { idadeDias: 7, luas: 1, dia: {}, semana: {}, adulto: {}, pesos: {}, escolhas: [], mudancas: [], lembrar: [], viuDia: true, viuNoite: false, relatorioAberto: false, opcoes: [] },
    afinidade: 0.5, recusas: {}, dormindo: false, molhado: 0 },
  relogioS: 810691.5, posicao: { semente, origemX: canto(x, z)[0], origemZ: canto(x, z)[1], x, z, olharX: 1, olharZ: 0 },
});

/** O boot com o texto guardado: a janela em volta dela e onde ela volta. */
function volta(texto: string) {
  const { vida } = lerVida(texto), p = vida!.posicao!, mapa = gerarJanela(p.origemX, p.origemZ, p.semente);
  const mundo = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never), ali = posicaoNaJanela(p, p.semente, mapa.origem, mapa.largura, mapa.altura)!;
  const [ox, oz] = mapa.origem, pos = { x: ali.x * PX, y: ali.z * PX };
  const agua = (q: { x: number; y: number }): boolean => !!aguaFixaEm(ox + q.x / PX, oz + q.y / PX, p.semente);
  const tapado = (q: { x: number; y: number }): boolean => naCoroaDaSerra(ox + q.x / PX, oz + q.y / PX, p.semente, 0.3) || noPeDaFormacao(ox + q.x / PX, oz + q.y / PX, p.semente) || dentroDeRochedo(ox + q.x / PX, oz + q.y / PX, p.semente, (x, z) => alturaJogoEm(x, z, p.semente));
  return { vida: vida!, mundo, pos, agua, tapado, foi: chaoFirmePerto(mundo, pos, { agua, tapado }, mapa.largura, mapa.altura) };
}

describe('a volta de uma vida guardada em outro chão', () => {
  it.each([[42, -209, -222.4], [7, -246.4, -295]])('semente %i: entre os blocos altos da coroa da serra, volta ao lado dela', (semente, x, z) => {
    const { pos, foi, tapado } = volta(vidaAntiga(semente, x, z));
    expect(tapado(pos)).toBe(true);
    expect(tapado(foi!)).toBe(false);
    expect(Math.hypot(foi!.x - pos.x, foi!.y - pos.y) / PX).toBeLessThan(8);
  });

  it.each([42, 7, 1234])('semente %i: em parede, pé de formação ou recanto ela volta no chão firme mais perto; no chão bom, onde estava', (semente) => {
    let mudou = 0, ficou = 0;
    {
      const m = primeiraMontanha(semente), pontos = [0.7, 2.6, 4.4].flatMap((a) => [40, 120, 220].map((d) => [m.x + Math.cos(a) * d, m.z + Math.sin(a) * d]));
      const pe = formacoesDaMontanha(semente)[0].pes[0];
      for (const [x, z] of [...pontos, [pe.x, pe.z]]) {
        const { mundo, pos, foi, agua, tapado } = volta(vidaAntiga(semente, x, z));
        expect(foi, `semente ${semente} em ${x},${z}`).not.toBeNull();
        expect(mundo.bloqueio(mundo.celulaDe(foi!), SUPERFICIE)).not.toBe('terreno');
        expect(tapado(foi!)).toBe(false);
        if (!agua(foi!)) expect([mundo.falesiaEm(foi!), mundo.noRecanto(foi!)]).toEqual([false, false]);
        if (foi === pos) ficou++;
        else {
          mudou++;
          expect(agua(foi!)).toBe(false);
          // Perto: a parede e o pé acabam a poucos metros.
          expect(Math.hypot(foi!.x - pos.x, foi!.y - pos.y) / PX).toBeLessThan(30);
        }
      }
    }
    expect(mudou).toBeGreaterThan(0);
    expect(ficou).toBeGreaterThan(0);
  }, 60_000);

  it('quem ficou dentro de um rochedo sai para o lado dele', () => {
    let casos = 0;
    for (const semente of [42, 7]) {
      const m = primeiraMontanha(semente), chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
      const x0 = Math.floor(m.x) + 20, z0 = Math.floor(m.z) + 20, rochedos = pedrasDaMontanha(x0, z0, x0 + 70, z0 + 70, semente, chao).filter((p) => p.barra && !p.pes && p.escala > 1).slice(0, 4);
      for (const r of rochedos) {
        const { mundo, pos, foi } = volta(vidaAntiga(semente, r.x, r.z)), [ox, oz] = canto(r.x, r.z);
        casos++;
        expect(foi).not.toBe(pos);
        expect(dentroDeRochedo(ox + foi!.x / PX, oz + foi!.y / PX, semente, chao)).toBe(false);
        expect(mundo.noRecanto(foi!)).toBe(false);
        expect(Math.hypot(foi!.x - pos.x, foi!.y - pos.y) / PX).toBeLessThan(12);
      }
    }
    expect(casos).toBeGreaterThan(4);
  }, 40_000);

  it('um começo novo nasce fora da montanha, em chão firme, seco e aberto', () => {
    for (const semente of [1, 7, 42, 99, 1234, 2024, 20261130, 555]) {
      const [x, z] = inicioDoMundo(semente), m = primeiraMontanha(semente), mapa = gerarJanela(...origemDoSelo(semente), semente);
      expect(Math.hypot(x - m.x, z - m.z), `semente ${semente}`).toBeGreaterThan(RAIO_MACICO);
      const mundo = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never), p = mundo.centro(celulaInicial(mapa, mundo, semente));
      expect([mundo.falesiaEm(p), mundo.noRecanto(p), !!aguaFixaEm(mapa.origem[0] + p.x / PX, mapa.origem[1] + p.y / PX, semente)], `semente ${semente}`).toEqual([false, false, false]);
      expect(mundo.inclinacaoNo(p), `semente ${semente}`).toBeLessThan(20);
    }
  }, 60_000);

  it('a vida antiga volta inteira, e a gravada agora leva a versão do gerador', () => {
    const { vida } = lerVida(vidaAntiga(42, 167.5, -76.5));
    expect(vida!.sobrevivencia.ciclo.idadeDias).toBe(7);
    expect(vida!.relogioS).toBe(810691.5);
    expect(vida!.posicao!.gerador).toBeUndefined();
    const nova = lerVida(serializarVida({ ...vida!, posicao: { ...vida!.posicao!, gerador: VERSAO_GERADOR } })).vida!;
    expect(nova.posicao!.gerador).toBe(VERSAO_GERADOR);
  });
});
