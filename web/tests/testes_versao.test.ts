import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { OTIM } from '../src/otim';
import { CHAVE_VIDA } from '../src/sim/salvar_vida';
import {
  CHAVES_APOSENTADAS,
  TESTES_LIGA_DESLIGA,
  apagarChavesAposentadas,
  aplicarTestesIniciais,
  estadoDosTestes,
  ligadoInicial,
  rotuloLigaDesliga,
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
  });

  it('cada botão existe no index.html com o rótulo do padrão', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const caixa = html.slice(html.indexOf('id="testesBox"'), html.indexOf('id="necessidades"'));
    expect(caixa.match(/<button id="\w+">[^<]*: [^<]*<\/button>/g) ?? [])
      .toEqual(TESTES_LIGA_DESLIGA.map((t) => `<button id="${t.botao}">${rotuloLigaDesliga(t, t.ler())}</button>`));
  });

  it('R19: TELEPORTE é uma seção própria (LUGARES e MOMENTOS) e as entregas aprovadas saíram', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const corte = (de: string, ate: string): string => html.slice(html.indexOf(de), html.indexOf(ate));
    const teleporte = corte('<details class="grupo" id="grupoTeleporte">', '<details class="grupo" id="grupoMedicao">');
    expect(teleporte).toContain('<summary>TELEPORTE</summary>');
    const ids = (trecho: string): string[] => [...trecho.matchAll(/<button id="(\w+)"/g)].map((m) => m[1]);
    expect(ids(corte('id="lugaresBox"', 'id="momentosBox"'))).toEqual([
      'ir_campo', 'ir_mata', 'ir_serra', 'ir_montanha', 'ir_cachoeira', 'ir_pantano', 'ir_rio', 'ir_lago', 'ir_colina', 'ir_ravina',
    ]);
    expect(ids(corte('id="momentosBox"', '<details class="grupo" id="grupoMedicao">'))).toEqual([
      'testeNoiteVagalumes', 'testeLuaCheia', 'testeMeiaLua', 'testeLuaNova', 'testePrimavera', 'testeVirada', 'testeRajada', 'testeSoproPulo', 'testeSons',
    ]);
    // TESTES DA VERSÃO: só escolhas abertas e entregas ainda não vistas.
    expect(ids(corte('id="testesBox"', 'id="necessidades"'))).toEqual([]);
    // Sem botão, o subgrupo inteiro some, com o título.
    expect(readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')).toContain('#testesBox:not(:has(button)) { display: none; }');
    // T1b: o aprovado no teste guiado sai com o liga/desliga (RT1: AC13, B45c, R14b, R14c; RT2: AC15).
    for (const id of ['testeParedoesNovos', 'testeCopaSombra', 'testeEsmaecerSombra', 'testeRastroAgua', 'testeSombraArbusto', 'testeManchaContato', 'testeSomMistura', 'testeCaminhoContorno', 'testeCorCaminho', 'testeFaixaJunco', 'testeSoproBote',
      'testeCaminhoPorCima', 'testeJuncoLonge', 'testeSombraJunco', 'testeCenarioVivo', 'testePuloAuto',
      'testeContato', 'testeCacadores', 'testeVagalume', 'testeBorboleta', 'testeLibelula', 'testeFloresNaGrama',
      'testeFloresVento', 'testeVentoVisivel', 'testeFrutosChao', 'testeVentoPulo', 'testeCaidas', 'testeIntensidadeRastro',
      'testeReflexo', 'testeSemR8B45', 'testeAneisChuva', 'testeCopaT3Compacta',
      'testeCausticaNova', 'testeBaixada', 'testeBeiraCheia', 'testeJuncoCheia', 'testeLagoaNoAr',
      'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas', 'testeOrdemOpacos', 'testeMediump',
      'testeAtributosCompactos', 'testeCopaCaida', 'testeSubBosque', 'sombraGrade', 'sombraGuardada', 'tetoSombra',
      'testeCameraProxima', 'testeBoiaReage', 'testeMontanha', 'testeChaoPedras', 'testeRelevoNovo', 'testeMargemNoChao', 'testeMargemFirme',
      'testeSolTroca', 'frutosDestaque', 'contadorComida', 'vidaRecarregar',
      'testeArvoreCaida', 'testeFolhaEspecie', 'testeFolhasChao', 'testeCameraFrente', 'testeFuroCopas', 'testeContatoCorrida', 'testeTremor', 'testeUrze', 'testeSomAmbiente', 'testeArVento',
      'testePocasMudanca', 'testeReflexoEnxuto', 'testeAssustar']) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it('aplica URL e guardado nas chaves', () => {
    const antes = estadoDosTestes();
    for (const t of TESTES_LIGA_DESLIGA) {
      const outro = !antes[t.param], valor = outro ? '1' : '0';
      for (const [url, guardado] of [[`?${t.param}=${valor}`, null], ['', valor]] as const) {
        aplicarTestesIniciais(url, (k) => (k === t.chave ? guardado : null));
        expect(estadoDosTestes()).toEqual({ ...antes, [t.param]: outro });
        t.escrever(antes[t.param]);
      }
    }
    // Sem nada, as chaves ficam no padrão do código.
    aplicarTestesIniciais('', () => null);
    expect(estadoDosTestes()).toEqual(antes);
  });

  it('AC21: no ensaio TODA chave de TESTES DA VERSÃO (as novas também) fica no padrão e vai no estado', () => {
    aplicarTestesIniciais('', () => null);
    const padrao = estadoDosTestes();
    expect(Object.keys(padrao).sort()).toEqual(TESTES_LIGA_DESLIGA.map((t) => t.param).sort());
    // O jogador com o contrário de cada uma guardado: toda chave passa pelo leitor.
    const jogador: Record<string, string> = Object.fromEntries(TESTES_LIGA_DESLIGA.map((t) => [t.chave, padrao[t.param] ? '0' : '1']));
    aplicarTestesIniciais('', (k) => jogador[k] ?? null);
    const doJogador = estadoDosTestes();
    for (const t of TESTES_LIGA_DESLIGA) expect([t.param, doJogador[t.param]]).toEqual([t.param, !padrao[t.param]]);
    // De volta ao padrão do código.
    for (const t of TESTES_LIGA_DESLIGA) t.escrever(padrao[t.param]);
    // O main passa no ensaio um leitor que só devolve as opções do mapa (`opcaoDoEnsaio`).
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/if \(ENSAIO\) \{\s*aplicarTestesIniciais\('', opcaoDoEnsaio\);\s*definirFatorChaoMata\(CONFIG_MAPA\.sub_bosque\);/);
  });

  it('os aposentados: a escolha guardada some, não muda nada, e o save e as escolhas vivas ficam', () => {
    const guardado = new Map<string, string>(CHAVES_APOSENTADAS.map((c) => [c, '0']));
    const vivas = [CHAVE_VIDA, 'galapago-save-42', 'galapago-camera-auto', ...TESTES_LIGA_DESLIGA.map((t) => t.chave)];
    for (const c of vivas) guardado.set(c, 'x');
    const antes = { ...OTIM };
    const url = '?nitidez=0&fxaaAlta=0&laminaMinima=0&cartaoAjustado=0&cartaoAjustadoCopas=1&ordemOpacos=0&mediump=0&subBosque=1&tetoSombra=8&contornoLinha=1&espumaCorrenteza=0&rastroV=0&contrasteCriatura=0&aguaAcertos=0&pocaNaGrama=0&boiaReage=0&cameraProxima=0'
      + '&arvoreCaida=0&folhaEspecie=0&folhasChao=0&cameraFrente=0&furoCopas=0&contatoCorrida=0&tremor=0&urze=0&somAmbiente=0&ventoVisivel=0&pocasPorMudanca=0&reflexoEnxuto=0';
    aplicarTestesIniciais(url, (k) => guardado.get(k) ?? null);
    expect(OTIM).toEqual(antes);
    apagarChavesAposentadas((c) => guardado.delete(c));
    expect([...guardado.keys()].sort()).toEqual([...vivas].sort());
    // Ninguém mais lê a chave nem o parâmetro, e o boot apaga.
    const raiz = new URL('../src/', import.meta.url);
    const fontes = readdirSync(raiz, { recursive: true, encoding: 'utf8' }).filter((a) => a.endsWith('.ts') && a !== 'testes_versao.ts')
      .map((a) => [a, readFileSync(new URL(a, raiz), 'utf8')] as const);
    const params = [...new URLSearchParams(url).keys(), 'atributosCompactos', 'copaCaida', 'destaqueMaduro'];
    for (const [a, texto] of fontes) {
      for (const c of CHAVES_APOSENTADAS) expect(texto.includes(`'${c}'`), `${a}: ${c}`).toBe(false);
      for (const p of params) expect(texto.includes(`get('${p}')`), `${a}: ${p}`).toBe(false);
    }
    expect(readFileSync(new URL('main.ts', raiz), 'utf8')).toContain('  apagarChavesAposentadas();\n');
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
    // configuração de teste passa pelo leitor de `aplicarTestesIniciais`, as escolhas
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
      // O começo do mundo já calculado: conta pura do build e da semente, igual com ou sem a chave.
      'janela_guardada.ts: lerPreferencia(CHAVE_INICIO)',
      // EM PÉ vale também no ensaio: a tela não vira no meio da medição.
      'tela_gira.ts: lerPreferencia(CHAVE)',
      // O LIMITE DE QUADROS vale também no ensaio: o mapa mede no ritmo em que se joga, e o diz em `configuracao`.
      'main.ts: lerPreferencia(CHAVE_LIMITE_QUADROS)',
      // A ÁGUA também: o mapa mede a que se joga, e o diz em `configuracao`.
      'main.ts: lerPreferencia(CHAVE_AGUA)',
      // Leitor passado adiante: o som (não muda o quadro) e a tabela dos testes (no ensaio o main passa outro leitor).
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
});
