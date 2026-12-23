import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import climaJson from '../../dados/clima.json';
import calendarioJson from '../../dados/calendario.json';
import folhagemJson from '../../dados/folhagem.json';
import mapaJson from '../../dados/mapa_testes.json';
import revisaoJson from '../../dados/revisao.json';
import superficieJson from '../../dados/superficie.json';
import { Clima, opcoesDeForcar } from '../src/sim/clima';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { lugaresDaMontanha } from '../src/sim/mapa/lugares_montanha';
import { PARADAS_DA_SERRA } from '../src/sim/mapa/lugares_serra';
import { cantoDaJanela, cenaVizinha, filaDaRevisao, opcoesDaCena, pacoteSeguinte, type CenaRevisao, type ConfigRevisao } from '../src/sim/revisao';
import { Superficie } from '../src/sim/superficie';
import { superficieDepoisDe } from '../src/sim/superficie_volta';
import { Tempo } from '../src/sim/tempo';
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';
import { CENAS_MAX, PACOTES_MAX, errosDaRevisao, type NomesDoJogo } from './apoio/revisao';

const cfg = revisaoJson as ConfigRevisao;
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const lugaresBox = html.slice(html.indexOf('id="lugaresBox"'), html.indexOf('id="momentosBox"'));
// A água da montanha (cachoeira, lago, travessia) só existe com a opção ligada.
const semMontanha: string[] = lugaresDaMontanha(cfg.semente).map((l) => l.nome);
MONTANHA.ligada = true;
const paradas: string[] = lugaresDaMontanha(cfg.semente).map((l) => l.nome);
MONTANHA.ligada = false;
const jogo: NomesDoJogo = {
  opcoes: TESTES_LIGA_DESLIGA.map((t) => t.param),
  estacoes: mapaJson.estacoes.map((e) => e.id),
  lugares: [...lugaresBox.matchAll(/<button id="(\w+)"/g)].map((m) => m[1]),
  climas: opcoesDeForcar(climaJson as never).map((o) => o.id),
  paradas,
  paradasDaSerra: PARADAS_DA_SERRA,
  paradasDaMontanha: paradas.filter((p) => !semMontanha.includes(p)),
};
const cena = (o: Partial<CenaRevisao> = {}): CenaRevisao => ({ nome: 'c', olhe: 'o', estacao: 'mata', clima: 'limpo', ...o });
const com = (...cenas: CenaRevisao[]): ConfigRevisao => ({ semente: 1, pacotes: [{ nome: 'P', opcoes: ['montanha'], cenas }] });

describe('LC4: os pacotes à espera', () => {
  it('os dados de hoje valem: no máximo 3 pacotes, 6 cenas, e tudo o que citam existe', () => {
    expect([PACOTES_MAX, CENAS_MAX]).toEqual([3, 6]);
    expect(errosDaRevisao(cfg, jogo)).toEqual([]);
  });

  it('o quarto pacote e a sétima cena reprovam', () => {
    const p = (o: string) => ({ nome: o, opcoes: [o], cenas: [cena()] });
    const tres = { semente: 1, pacotes: ['montanha', 'urze', 'aguaAcertos'].map(p) };
    expect(errosDaRevisao(tres, jogo)).toEqual([]);
    expect(errosDaRevisao({ ...tres, pacotes: [...tres.pacotes, p('boiaReage')] }, jogo)[0]).toMatch(/^4 pacotes à espera/);
    expect(errosDaRevisao(com(...Array.from({ length: 6 }, () => cena())), jogo)).toEqual([]);
    expect(errosDaRevisao(com(...Array.from({ length: 7 }, () => cena())), jogo)).toEqual(['P: 7 cenas (1 a 6)']);
    expect(errosDaRevisao(com(), jogo)).toEqual(['P: 0 cenas (1 a 6)']);
  });

  it('opção, lugar ou clima que não existe, lugar em dobro e texto que falta reprovam', () => {
    const erro = (c: CenaRevisao): string[] => errosDaRevisao(com(c), jogo);
    expect(erro(cena({ estacao: 'x' }))).toEqual(['P › c: o lugar x não existe']);
    expect(erro(cena({ estacao: undefined, lugar: 'x' }))).toEqual(['P › c: o lugar x não existe']);
    expect(erro(cena({ estacao: undefined, montanha: 'x' }))).toEqual(['P › c: o lugar x não existe']);
    expect(erro(cena({ estacao: undefined, serra: 'x' }))).toEqual(['P › c: o lugar x não existe']);
    expect(erro(cena({ estacao: undefined, serra: 'topo' }))).toEqual([]);
    expect(erro(cena({ montanha: 'cume' }))).toEqual(['P › c: um lugar só (estacao, lugar, montanha ou serra)']);
    expect(erro(cena({ estacao: undefined }))).toHaveLength(1);
    expect(erro(cena({ clima: 'x' }))).toEqual(['P › c: o clima x não existe']);
    expect(erro(cena({ olhe: '' }))).toHaveLength(1);
    expect(erro(cena({ olhe: 'o'.repeat(63) }))).toEqual([]);
    expect(erro(cena({ olhe: 'o'.repeat(64) }))[0]).toMatch(/texto longo demais/);
    const p = com(cena()).pacotes[0];
    // A opção fixa existe e não é a julgada; a água da montanha pede a montanha, julgada ou fixa.
    const lago = { nome: 'P', opcoes: ['chaoPedras'], cenas: [cena({ estacao: undefined, montanha: 'lago' })] };
    const erroDe = (o: object): string[] => errosDaRevisao({ semente: 1, pacotes: [{ ...lago, ...o }] }, jogo);
    expect(erroDe({})).toEqual(['P › c: lago só existe com a opção montanha']);
    expect(erroDe({ fixas: ['montanha'] })).toEqual([]);
    expect(erroDe({ fixas: ['montanha', 'x', 'chaoPedras'] })).toEqual(['P: a opção x não existe', 'P: a opção chaoPedras é julgada e fixa']);
    expect(erro(cena({ mes: 4, dia: -1, hora: 24, zoom: 99 }))).toHaveLength(4);
    expect(erro(cena({ mes: 3, dia: 14, hora: 0, zoom: 6 }))).toEqual([]);
    expect(errosDaRevisao({ semente: 1, pacotes: [{ ...p, opcoes: ['x'] }] }, jogo)).toEqual(['P: a opção x não existe']);
    expect(errosDaRevisao({ semente: 1, pacotes: [p, p] }, jogo)).toEqual(['P: a opção montanha está em dois pacotes']);
    expect(errosDaRevisao({ semente: 0.5, pacotes: [{ nome: '', opcoes: [], cenas: [cena()] }] }, jogo)).toEqual(['semente', 'pacote sem nome', ': sem opção']);
  });
});

describe('LC4: por onde se passa', () => {
  const a = { nome: 'A', opcoes: ['x', 'y'], cenas: [cena(), cena()] }, b = { nome: 'B', opcoes: ['z'], cenas: [cena()] };
  const fila = filaDaRevisao({ semente: 1, pacotes: [a, b] });

  it('cada cena tem letra e número, e a volta passa por todas', () => {
    expect(fila.map((f) => f.codigo)).toEqual(['A1', 'A2', 'B1']);
    expect([0, 1, 2].map((i) => cenaVizinha(3, i, 1))).toEqual([1, 2, 0]);
    expect([0, 1, 2].map((i) => cenaVizinha(3, i, -1))).toEqual([2, 0, 1]);
    expect([0, 1, 2].map((i) => pacoteSeguinte(fila, i))).toEqual([2, 2, 0]);
  });

  it('ANTES e DEPOIS só mexem nas opções do pacote; as outras ficam no padrão do código', () => {
    const padrao = { x: false, y: false, z: false, w: true };
    expect(opcoesDaCena(padrao, a, true)).toEqual({ x: true, y: true, z: false, w: true });
    expect(opcoesDaCena(padrao, a, false)).toEqual(padrao);
    expect(opcoesDaCena(padrao, b, true)).toEqual({ x: false, y: false, z: true, w: true });
    // A fixa vale dos dois lados.
    expect([true, false].map((d) => opcoesDaCena(padrao, { ...b, fixas: ['x'] }, d))).toEqual([{ x: true, y: false, z: true, w: true }, { x: true, y: false, z: false, w: true }]);
    // Opção que já nasce ligada: o ANTES a desliga.
    expect(opcoesDaCena(padrao, { ...b, opcoes: ['w'] }, false).w).toBe(false);
  });

  it('a janela da recarga nasce na grade dos chunks com o ponto longe da borda', () => {
    for (const v of [-888.5, -0.1, 0, 7.9, 63.3, 599.1]) {
      const [x] = cantoDaJanela(v, 0, 80);
      expect(Math.abs(x % 16)).toBe(0);
      expect(v - x).toBeGreaterThanOrEqual(32);
      expect(v - x).toBeLessThanOrEqual(48);
    }
    expect(cantoDaJanela(40, 72, 80)).toEqual([0, 32]);
  });
});

it('LC4: o chão da cena pega o clima dela: neve cobre, chuva molha, sol seca', () => {
  const chao = (id: string): { neve: number; umidade: number; copa: number } => {
    const op = opcoesDeForcar(climaJson as never).find((o) => o.id === id)!;
    const clima = new Clima(climaJson as never), tempo = new Tempo(calendarioJson as never);
    clima.forcar(op.estado, op.frioC);
    tempo.pularPara({ estacao: op.estacao, diaDaEstacao: 14, hora: op.hora });
    const s = new Superficie(superficieJson as never, { largura: 4, altura: 4, celulas: [] });
    const copa = superficieDepoisDe(s, clima.atualizar(tempo.estado()), op.estacao, 24, folhagemJson as never);
    const { neve, umidade } = s.amostrar(superficieJson.origem.x0 + 1, superficieJson.origem.z0 + 1);
    return { neve, umidade, copa };
  };
  const neve = chao('neve'), chuva = chao('chuva'), limpo = chao('limpo');
  expect(neve.neve).toBeGreaterThan(0.8);
  expect(neve.copa).toBeGreaterThan(0.8);
  expect(chuva.umidade).toBeGreaterThan(limpo.umidade + 0.3);
  expect([limpo.neve, limpo.copa, chuva.neve]).toEqual([0, 0, 0]);
});
