import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { NITIDEZ_PADRAO } from '../src/nitidez';
import { OTIM } from '../src/otim';
import {
  CHAVE_NITIDEZ,
  ESTILO_FAIXA_JUNCO,
  FAIXAS_JUNCO,
  TESTES_LIGA_DESLIGA,
  faixaJuncoInicial,
  proximaFaixaJunco,
  rotuloFaixaJunco,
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

  it('B40: a FAIXA DO JUNCO cicla A → B → C → A; a URL vence o guardado, padrão A', () => {
    expect(proximaFaixaJunco('A').nome).toBe('B');
    expect(proximaFaixaJunco('C').nome).toBe('A');
    expect(proximaFaixaJunco('x').nome).toBe('A');
    // B43: a padrão é 0,6 · 0,9 u.
    expect(rotuloFaixaJunco('A')).toBe('FAIXA DO JUNCO: A (0,6 · 0,9 u)');
    expect(rotuloFaixaJunco('B')).toBe('FAIXA DO JUNCO: B (0,75 · 0,9 u)');
    expect(rotuloFaixaJunco('C')).toBe('FAIXA DO JUNCO: C (0,6 · 1,2 u)');
    expect(faixaJuncoInicial('?faixaJunco=c', 'B').nome).toBe('C');
    expect(faixaJuncoInicial('', 'B').nome).toBe('B');
    expect(faixaJuncoInicial('', 'lixo')).toBe(FAIXAS_JUNCO[0]);
    const antes = { ...ESTILO_FAIXA_JUNCO };
    aplicarTestesIniciais({ nitidez: 1, fxaaForcado: true }, '?faixaJunco=B', () => null);
    expect(ESTILO_FAIXA_JUNCO).toMatchObject({ nome: 'B', forca: 0.75, largura: 0.9 });
    Object.assign(ESTILO_FAIXA_JUNCO, antes);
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
      'testeRioPedra', 'testeTroncoAgua', 'testeNadaRio', 'testeNadaLago', 'testeCaidaRecente', 'testeCaidaAntiga',
      'testePonte', 'testeLevarMoita', 'testeAguaPeixes', 'testeLevarBichos', 'testeCorrerArvore', 'testeSalgueiro',
    ]);
    expect(ids(corte('id="momentosBox"', '<details class="grupo" id="grupoMedicao">'))).toEqual([
      'testeNoiteVagalumes', 'testePrimavera', 'testeVirada', 'testeRajada', 'testeSoproPulo', 'testeSons',
    ]);
    // TESTES DA VERSÃO: só desempenho, escolhas visuais abertas e entregas ainda não vistas.
    expect(ids(corte('id="testesBox"', 'id="sombraBox"'))).toEqual([
      'testeSomMistura', 'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas',
      'testeOrdemOpacos', 'testeMediump', 'testeAtributosCompactos', 'testeCaminhoContorno', 'testeCorCaminho',
      'testeFaixaJunco', 'testeSoproBote', 'testeIntensidadeRastro', 'testeRastroAgua', 'testeSombraArbusto',
      'testeManchaContato',
    ]);
    for (const id of ['testeCaminhoPorCima', 'testeJuncoLonge', 'testeSombraJunco', 'testeCenarioVivo', 'testePuloAuto',
      'testeContato', 'testeCacadores', 'testeVagalume', 'testeBorboleta', 'testeLibelula', 'testeFloresNaGrama',
      'testeFloresVento', 'testeVentoVisivel', 'testeFrutosChao', 'testeVentoPulo', 'testeCaidas']) {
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
});
