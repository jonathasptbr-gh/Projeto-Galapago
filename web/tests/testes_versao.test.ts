import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { NITIDEZ_PADRAO } from '../src/nitidez';
import { OTIM } from '../src/otim';
import { ATRIBUTOS_COMPACTOS } from '../src/atributos_compactos';
import { CHAO_MATA, CHAVE_CHAO_MATA, FATOR_CHAO_MATA_PADRAO, definirFatorChaoMata } from '../src/sim/chao_mata';
import {
  CHAVE_NITIDEZ,
  TESTES_LIGA_DESLIGA,
  aplicarTestesIniciais,
  estadoDosTestes,
  leitorDoEnsaio,
  ligadoInicial,
  nitidezInicial,
  proximaNitidez,
  rotuloLigaDesliga,
  rotuloNitidez,
  type AlvoTestes,
} from '../src/testes_versao';

const OTIM_ANTES = { ...OTIM };
afterEach(() => Object.assign(OTIM, OTIM_ANTES));

/**
 * As leituras diretas de preferência de um módulo, sem importação nem comentário e com a quebra de linha desfeita.
 * Até o primeiro ')': `lerPreferencia(chaveSave(semente)` fica assim; sem parêntese, é o leitor passado adiante.
 */
function leiturasDePreferencia(fonte: string): string[] {
  const codigo = fonte.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*/gm, ' ').replace(/^import\b[^;]*;/gm, ' ');
  const achadas = codigo.matchAll(/\blerPreferencia\s*\([^)]*\)|=\s*lerPreferencia\s*[,;)]|[(,]\s*lerPreferencia\b(?!\s*\()/g);
  return [...achadas].map((m) => m[0].replace(/\s+/g, ' ').replace(/ ?\( ?/g, '(').replace(/,? ?\)/g, ')'));
}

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
      'testeRioPedra', 'testeTroncoAgua', 'testePedraMeia', 'testePedraSubmersa', 'testeNadaRio', 'testeCorredeira', 'testeNadaLago', 'testeCaidaRecente', 'testeCaidaAntiga',
      'testePonte', 'testeLevarMoita', 'testeMoitaBeira', 'testeAguaPeixes', 'testePeixeRio', 'testeSapoLama', 'testeLevarBichos', 'testeBorboletas', 'testeEsquilo', 'testeCorrerArvore', 'testeSalgueiro', 'testeArvoreFrutos',
      'testeGramaAlta', 'testeMeioMata', 'testeBeiraMata', 'testeLagoArvores', 'testeRiachoLago', 'testePantano', 'testeVitoriaRegia', 'testePocaGramado', 'testePeMontanha', 'testeColina', 'testeBarranco', 'testeRavina', 'testeLaminaBeira',
    ]);
    expect(ids(corte('id="momentosBox"', '<details class="grupo" id="grupoMedicao">'))).toEqual([
      'testeNoiteVagalumes', 'testePrimavera', 'testeVirada', 'testeRajada', 'testeSoproPulo', 'testeSons', 'testeSolTroca',
    ]);
    // TESTES DA VERSÃO: só desempenho, escolhas visuais abertas e entregas ainda não vistas.
    expect(ids(corte('id="testesBox"', 'id="sombraBox"'))).toEqual([
      'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas',
      'testeOrdemOpacos', 'testeMediump', 'testeAtributosCompactos', 'testeCopaCaida', 'testeSubBosque', 'testeContornoLinha',
      'testeCameraFrente', 'testeFuroCopas', 'testeContatoCorrida', 'testeTremor', 'testeAguaAcertos',
      'testeEspumaCorrenteza', 'testeRastroV', 'testeBoiaReage', 'testePocaGrama', 'testeMontanha', 'testeUrze', 'testeRelevoNovo', 'testeMargemNoChao', 'testeMargemFirme', 'testeAssustar', 'testeSomAmbiente', 'testeArVento',
    ]);
    // T1b: o aprovado no teste guiado sai com o liga/desliga (RT1: AC13, B45c, R14b, R14c; RT2: AC15).
    for (const id of ['testeCopaSombra', 'testeEsmaecerSombra', 'testeRastroAgua', 'testeSombraArbusto', 'testeManchaContato', 'testeSomMistura', 'testeCaminhoContorno', 'testeCorCaminho', 'testeFaixaJunco', 'testeSoproBote',
      'testeCaminhoPorCima', 'testeJuncoLonge', 'testeSombraJunco', 'testeCenarioVivo', 'testePuloAuto',
      'testeContato', 'testeCacadores', 'testeVagalume', 'testeBorboleta', 'testeLibelula', 'testeFloresNaGrama',
      'testeFloresVento', 'testeVentoVisivel', 'testeFrutosChao', 'testeVentoPulo', 'testeCaidas', 'testeIntensidadeRastro',
      'testeReflexo', 'testeSemR8B45', 'testeAneisChuva', 'testeCopaT3Compacta',
      'testeCausticaNova', 'testeBaixada', 'testeBeiraCheia', 'testeJuncoCheia', 'testeLagoaNoAr']) {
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

  it('AC21: no ensaio TODA chave de TESTES DA VERSÃO (as novas também) fica no padrão e vai no estado', () => {
    const alvo: AlvoTestes = { nitidez: 1, fxaaForcado: false };
    aplicarTestesIniciais(alvo, '', () => null);
    const padrao = estadoDosTestes(alvo);
    expect(Object.keys(padrao.testes).sort()).toEqual(TESTES_LIGA_DESLIGA.map((t) => t.param).sort());
    // O jogador com o contrário de cada uma guardado: toda chave passa pelo leitor.
    const jogador: Record<string, string> = Object.fromEntries(TESTES_LIGA_DESLIGA.map((t) => [t.chave, padrao.testes[t.param] ? '0' : '1']));
    jogador[CHAVE_NITIDEZ] = '0.4';
    jogador[CHAVE_CHAO_MATA] = '1';
    aplicarTestesIniciais(alvo, '', (k) => jogador[k] ?? null);
    const doJogador = estadoDosTestes(alvo);
    for (const t of TESTES_LIGA_DESLIGA) expect([t.param, doJogador.testes[t.param]]).toEqual([t.param, !padrao.testes[t.param]]);
    expect(CHAO_MATA.fator).toBe(1);
    // De volta ao padrão (as trocas que não são OTIM também).
    for (const t of TESTES_LIGA_DESLIGA) t.escrever(alvo, padrao.testes[t.param]);
    // O ensaio não devolve nenhuma escolha guardada (cai no padrão do código), só o SUB-BOSQUE.
    const ensaio = leitorDoEnsaio(3);
    for (const k of [...TESTES_LIGA_DESLIGA.map((t) => t.chave), CHAVE_NITIDEZ, 'galapago-sombra-grade', 'galapago-sombra-guardada', 'galapago-teto-sombra']) {
      expect([k, ensaio(k)]).toEqual([k, null]);
    }
    aplicarTestesIniciais(alvo, '', ensaio);
    expect(estadoDosTestes(alvo)).toEqual(padrao);
    expect(CHAO_MATA.fator).toBe(3);
    expect(padrao.testes.contornoLinha).toBe(false); // AG1b: desligado por padrão
    expect(padrao.testes.aguaAcertos).toBe(false); // CB5: desligado até o operador aprovar
    for (const p of ['espumaCorrenteza', 'rastroV', 'boiaReage', 'pocaNaGrama']) expect([p, padrao.testes[p]]).toEqual([p, false]); // RT7: idem
    definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
  });

  it('a guarda das preferências vê a chamada quebrada em linhas e o leitor passado adiante', () => {
    expect(leiturasDePreferencia("import {\n  lerPreferencia,\n} from './armazenamento';\n// lerPreferencia('nota')\n/* lerPreferencia('bloco') */\n")).toEqual([]);
    expect(leiturasDePreferencia("const a = lerPreferencia('x');")).toEqual(["lerPreferencia('x')"]);
    expect(leiturasDePreferencia("const a = lerPreferencia(\n  'x',\n);")).toEqual(["lerPreferencia('x')"]);
    expect(leiturasDePreferencia("const a = lerPreferencia\n  ('x');")).toEqual(["lerPreferencia('x')"]);
    expect(leiturasDePreferencia('f(\n  lerPreferencia,\n);')).toEqual(['(lerPreferencia']);
    expect(leiturasDePreferencia('const ler =\n  lerPreferencia;')).toEqual(['= lerPreferencia;']);
  });

  it('AC21: nenhum módulo lê preferência nova sem passar pelo ensaio', () => {
    // Toda leitura direta de preferência em web/src foi pensada para o ensaio: a
    // configuração de teste passa por `lerConfigTeste`/`leitorDoEnsaio`, as escolhas
    // visuais e de jogo por `lerEscolhaDoJogador`; as daqui são desligadas, fixas ou
    // puladas no ensaio (save, vida), ou não mudam o quadro (som).
    const permitidas = new Set([
      'main.ts: lerPreferencia(CHAVE_MODO)', "main.ts: lerPreferencia('galapago-debug')", "main.ts: lerPreferencia('galapago-debug-gpu')",
      "main.ts: lerPreferencia('galapago-camera-auto')", "main.ts: lerPreferencia('galapago-velocidade')", "main.ts: lerPreferencia('galapago-sens-traco')",
      'main.ts: lerPreferencia(chaveSave(semente)', "main.ts: lerPreferencia('galapago-calib')", 'main.ts: lerPreferencia(chave)',
      'salvar_vida_view.ts: lerPreferencia(CHAVE_VIDA)',
      // A posse do save entre abas: o ensaio nem a toma.
      'dono_do_save.ts: lerPreferencia(CHAVE_DONO)',
      // A última semente só aparece na tela de abertura, que o ensaio pula.
      'abertura.ts: lerPreferencia(CHAVE_ULTIMA_SEMENTE)',
      // Leitor passado adiante: o som (não muda o quadro) e a tabela dos testes (o main passa `lerConfigTeste`).
      'audio/som_jogo.ts: = lerPreferencia,', 'testes_versao.ts: = lerPreferencia)',
    ]);
    const raiz = new URL('../src/', import.meta.url);
    const arquivos = (readdirSync(raiz, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.ts') && !f.endsWith('armazenamento.ts'));
    const achadas: string[] = [];
    for (const f of arquivos) {
      for (const l of leiturasDePreferencia(readFileSync(new URL(f, raiz), 'utf8'))) achadas.push(`${f.replaceAll('\\', '/')}: ${l}`);
    }
    expect(achadas.length).toBeGreaterThan(10);
    expect(achadas.filter((a) => !permitidas.has(a))).toEqual([]);
  });

  it('COPA T3 COMPACTA saiu: a preferência guardada e a URL antigas não mudam nada', () => {
    const antes = { ...ATRIBUTOS_COMPACTOS };
    for (const v of ['0', '1']) {
      aplicarTestesIniciais({ nitidez: 1, fxaaForcado: false }, `?copaT3Compacta=${v}`, (chave) => (chave.includes('copa-t3-compacta') ? v : null));
      expect(ATRIBUTOS_COMPACTOS).toEqual(antes);
    }
    expect(ATRIBUTOS_COMPACTOS).toEqual({ ligado: true });
    // O diagnóstico do pré-passe (descartado no S24) saiu.
    expect(TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testePrepasseCopas')).toBeUndefined();
  });
});
