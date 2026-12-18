import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { NITIDEZ_PADRAO } from '../src/nitidez';
import { OTIM } from '../src/otim';
import { ATRIBUTOS_COMPACTOS, compactaNaCopaT3 } from '../src/atributos_compactos';
import {
  CHAVE_NITIDEZ,
  TESTES_LIGA_DESLIGA,
  aplicarTestesIniciais,
  ligadoInicial,
  nitidezInicial,
  proximaNitidez,
  rotuloLigaDesliga,
  rotuloNitidez,
  type AlvoTestes,
} from '../src/testes_versao';

const OTIM_ANTES = { ...OTIM };
afterEach(() => Object.assign(OTIM, OTIM_ANTES));

describe('testes da versão (⚙ MEDIÇÃO E TESTES)', () => {
  it('URL vence o guardado, que vence o padrão', () => {
    expect(ligadoInicial('?mediump=0', 'mediump', '1', true)).toBe(false);
    expect(ligadoInicial('?mediump=1', 'mediump', '0', false)).toBe(true);
    expect(ligadoInicial('', 'mediump', '0', true)).toBe(false);
    expect(ligadoInicial('?mediump=xyz', 'mediump', null, true)).toBe(true);
    expect(nitidezInicial('?nitidez=0.4', '1')).toBe(0.4);
    expect(nitidezInicial('', '0.8')).toBe(0.8);
    expect(nitidezInicial('', null)).toBe(NITIDEZ_PADRAO);
    expect(nitidezInicial('', 'lixo')).toBe(NITIDEZ_PADRAO);
  });

  it('a nitidez cicla 0 → 0,4 → 0,6 → 0,8 → 1 → 0, padrão 1', () => {
    const vistos = [NITIDEZ_PADRAO];
    for (let i = 0; i < 5; i++) vistos.push(proximaNitidez(vistos.at(-1)!));
    expect(vistos).toEqual([1, 0, 0.4, 0.6, 0.8, 1]);
    expect(proximaNitidez(0.35)).toBe(0.4);
    expect(rotuloNitidez(0.6)).toBe('0,6×');
    expect(rotuloNitidez(1)).toBe('1×');
  });

  it('cada botão existe no index.html com o rótulo do padrão', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    // O padrão do Pipeline: FXAA NA ALTA ligado (operador, 2026-12-17).
    const alvo: AlvoTestes = { nitidez: NITIDEZ_PADRAO, fxaaForcado: true };
    expect(html).toContain(`<button id="testeNitidez">NITIDEZ: ${rotuloNitidez(NITIDEZ_PADRAO)}</button>`);
    for (const t of TESTES_LIGA_DESLIGA) {
      expect(html).toContain(`<button id="${t.botao}">${rotuloLigaDesliga(t, t.ler(alvo))}</button>`);
    }
  });

  it('R19: TELEPORTE é uma seção própria (LUGARES e MOMENTOS) e as entregas aprovadas saíram', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const corte = (de: string, ate: string): string => html.slice(html.indexOf(de), html.indexOf(ate));
    const teleporte = corte('<details class="grupo" id="grupoTeleporte">', '<details class="grupo" id="grupoMedicao">');
    expect(teleporte).toContain('<summary>TELEPORTE</summary>');
    const ids = (trecho: string): string[] => [...trecho.matchAll(/<button id="(\w+)"/g)].map((m) => m[1]);
    expect(ids(corte('id="lugaresBox"', 'id="momentosBox"'))).toEqual([
      'testeRioPedra', 'testeTroncoAgua', 'testePedraMeia', 'testePedraSubmersa', 'testeNadaRio', 'testeNadaLago', 'testeCaidaRecente', 'testeCaidaAntiga',
      'testePonte', 'testeLevarMoita', 'testeMoitaBeira', 'testeAguaPeixes', 'testePeixeRio', 'testeSapoLama', 'testeLevarBichos', 'testeCorrerArvore', 'testeSalgueiro', 'testeArvoreFrutos',
      'testeMeioMata', 'testeBeiraMata', 'testeLagoArvores',
    ]);
    expect(ids(corte('id="momentosBox"', '<details class="grupo" id="grupoMedicao">'))).toEqual([
      'testeNoiteVagalumes', 'testePrimavera', 'testeVirada', 'testeRajada', 'testeSoproPulo', 'testeSons', 'testeSolTroca',
    ]);
    // TESTES DA VERSÃO: só desempenho, escolhas visuais abertas e entregas ainda não vistas.
    expect(ids(corte('id="testesBox"', 'id="sombraBox"'))).toEqual([
      'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas',
      'testeOrdemOpacos', 'testeMediump', 'testeAtributosCompactos', 'testeCopaT3Compacta', 'testeCausticaNova', 'testeCopaCaida', 'testeSubBosque', 'testeReflexo', 'testeSemR8B45', 'testeAneisChuva', 'testeContornoLinha',
    ]);
    // T1b: o aprovado no teste guiado sai com o liga/desliga (RT1: AC13, B45c, R14b, R14c; RT2: AC15).
    for (const id of ['testeCopaSombra', 'testeEsmaecerSombra', 'testeRastroAgua', 'testeSombraArbusto', 'testeManchaContato', 'testeSomMistura', 'testeCaminhoContorno', 'testeCorCaminho', 'testeFaixaJunco', 'testeSoproBote',
      'testeCaminhoPorCima', 'testeJuncoLonge', 'testeSombraJunco', 'testeCenarioVivo', 'testePuloAuto',
      'testeContato', 'testeCacadores', 'testeVagalume', 'testeBorboleta', 'testeLibelula', 'testeFloresNaGrama',
      'testeFloresVento', 'testeVentoVisivel', 'testeFrutosChao', 'testeVentoPulo', 'testeCaidas', 'testeIntensidadeRastro']) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it('aplica URL e guardado nas chaves (OTIM e o passe final)', () => {
    const alvo: AlvoTestes = { nitidez: 0, fxaaForcado: false };
    const guardado: Record<string, string> = {
      [CHAVE_NITIDEZ]: '0.8',
      'galapago-teste-fxaa-alta': '1',
      'galapago-teste-ordem-opacos': '0',
    };
    aplicarTestesIniciais(alvo, '?laminaMinima=0&mediump=0', (k) => guardado[k] ?? null);
    expect(alvo).toEqual({ nitidez: 0.8, fxaaForcado: true });
    expect(OTIM.laminaMinima).toBe(false);
    expect(OTIM.ordemOpacos).toBe(false);
    expect(OTIM.mediumpFragmento).toBe(false);
    // Sem nada, as chaves ficam no padrão do código.
    Object.assign(OTIM, OTIM_ANTES);
    const limpo: AlvoTestes = { nitidez: 0, fxaaForcado: true };
    aplicarTestesIniciais(limpo, '', () => null);
    expect(limpo).toEqual({ nitidez: 1, fxaaForcado: true });
    expect(OTIM).toEqual(OTIM_ANTES);
  });

  it('B53: COPA T3 COMPACTA desligada por padrão (a correção), recarrega, e só compacta com as duas chaves', () => {
    const t = TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testeCopaT3Compacta')!;
    expect(t.recarrega).toBe(true);
    expect(ATRIBUTOS_COMPACTOS.copaT3).toBe(false);
    expect(compactaNaCopaT3()).toBe(false);
    const alvo: AlvoTestes = { nitidez: 1, fxaaForcado: false };
    aplicarTestesIniciais(alvo, '?copaT3Compacta=1', () => null);
    expect(compactaNaCopaT3()).toBe(true);
    ATRIBUTOS_COMPACTOS.ligado = false;
    expect(compactaNaCopaT3()).toBe(false);
    Object.assign(ATRIBUTOS_COMPACTOS, { ligado: true, copaT3: false });
    // O diagnóstico do pré-passe (descartado no S24) saiu.
    expect(TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testePrepasseCopas')).toBeUndefined();
  });
});
