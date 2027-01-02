import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BIOMAS_DO_TELEPORTE } from '../src/sim/mapa/lugares_bioma';
import {
  CHAVES_APOSENTADAS,
  apagarChavesAposentadas,
} from '../src/testes_versao';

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
  it('TELEPORTE é uma seção própria (LUGARES e MOMENTOS) e as entregas aprovadas saíram', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const corte = (de: string, ate: string): string => html.slice(html.indexOf(de), html.indexOf(ate));
    const teleporte = corte('<details class="grupo" id="grupoTeleporte">', '<details class="grupo" id="grupoMedicao">');
    expect(teleporte).toContain('<summary>TELEPORTE</summary>');
    const ids = (trecho: string): string[] => [...trecho.matchAll(/<button id="(\w+)"/g)].map((m) => m[1]);
    // Um botão por bioma da regra, na ordem dela: o que falta na tela não tem como ser tocado.
    expect(ids(corte('id="lugaresBox"', 'id="momentosBox"'))).toEqual(BIOMAS_DO_TELEPORTE.map((b) => `ir_${b}`));
    expect(ids(corte('id="momentosBox"', '<details class="grupo" id="grupoMedicao">'))).toEqual([
      'testePorDoSol', 'testeNoiteVagalumes', 'testeLuaCheia', 'testeMeiaLua', 'testeLuaNova', 'testePrimavera', 'testeVirada', 'testeRajada', 'testeSoproPulo', 'testeCorte', 'testeIncendio', 'testeArvoreEmChamas', 'testeCadaPlanta', 'testeQueimada', 'testeSons',
    ]);
    // TESTES DA VERSÃO: só escolhas abertas e entregas ainda não vistas.
    expect(ids(corte('id="testesBox"', 'id="fpsTela"'))).toEqual(['testeAnimal', 'frutosMaduros', 'frutosApodrecer', 'frutosDevolver', 'testeToque', 'testeGolpes', 'testeCamuflagem', 'chamarMicro']);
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

  it('os aposentados: a escolha guardada some, ninguém mais a lê, e o save e as escolhas vivas ficam', () => {
    const guardado = new Map<string, string>(CHAVES_APOSENTADAS.map((c) => [c, '0']));
    const vivas = ['galapago-save-42', 'galapago-camera-auto'];
    for (const c of vivas) guardado.set(c, 'x');
    const url = '?nitidez=0&fxaaAlta=0&laminaMinima=0&cartaoAjustado=0&cartaoAjustadoCopas=1&ordemOpacos=0&mediump=0&subBosque=1&tetoSombra=8&contornoLinha=1&espumaCorrenteza=0&rastroV=0&contrasteCriatura=0&aguaAcertos=0&pocaNaGrama=0&boiaReage=0&cameraProxima=0'
      + '&arvoreCaida=0&folhaEspecie=0&folhasChao=0&cameraFrente=0&furoCopas=0&contatoCorrida=0&tremor=0&urze=0&somAmbiente=0&ventoVisivel=0&pocasPorMudanca=0&reflexoEnxuto=0';
    apagarChavesAposentadas((c) => guardado.delete(c));
    expect([...guardado.keys()].sort()).toEqual([...vivas].sort());
    // Ninguém mais lê a chave nem o parâmetro, e o boot apaga.
    const raiz = new URL('../src/', import.meta.url);
    const fontes = readdirSync(raiz, { recursive: true, encoding: 'utf8' }).filter((a) => a.endsWith('.ts') && a !== 'testes_versao.ts')
      .map((a) => [a, readFileSync(new URL(a, raiz), 'utf8')] as const);
    const params = [...new URLSearchParams(url).keys(), 'atributosCompactos', 'copaCaida', 'destaqueMaduro', 'perf'];
    for (const [a, texto] of fontes) {
      for (const c of CHAVES_APOSENTADAS) expect(texto.includes(`'${c}'`), `${a}: ${c}`).toBe(false);
      for (const p of params) expect(texto.includes(`get('${p}')`), `${a}: ${p}`).toBe(false);
    }
    expect(readFileSync(new URL('main.ts', raiz), 'utf8')).toContain('if (!ENSAIO) apagarChavesAposentadas();\n');
  });

  it('a guarda das preferências vê a chamada quebrada em linhas e o leitor passado adiante', () => {
    expect(leiturasDePreferencia("import {\n  lerPreferencia,\n} from './armazenamento';\n// lerPreferencia('nota')\n/* lerPreferencia('bloco') */\n")).toEqual([]);
    expect(leiturasDePreferencia("const a = lerPreferencia('x');")).toEqual(["lerPreferencia('x')"]);
    expect(leiturasDePreferencia("const a = lerPreferencia(\n  'x',\n);")).toEqual(["lerPreferencia('x')"]);
    expect(leiturasDePreferencia("const a = lerPreferencia\n  ('x');")).toEqual(["lerPreferencia('x')"]);
    expect(leiturasDePreferencia('f(\n  lerPreferencia,\n);')).toEqual(['(lerPreferencia']);
    expect(leiturasDePreferencia('const ler =\n  lerPreferencia;')).toEqual(['= lerPreferencia;']);
  });

  it('nenhum módulo lê preferência nova sem passar pelo ensaio', () => {
    // Toda leitura direta de preferência em web/src foi pensada para o ensaio: as escolhas
    // visuais e de jogo por `lerEscolhaDoJogador`; as daqui são desligadas, fixas ou
    // puladas no ensaio (save), ou não mudam o quadro (som).
    const permitidas = new Set([
      // O ensaio desliga a CÂMERA AUTO, e com ela o GIRO AUTOMÁTICO.
      'main.ts: lerPreferencia(CHAVE_MODO)', "sistemas/camera.ts: lerPreferencia('galapago-camera-auto')", 'sistemas/camera.ts: lerPreferencia(CHAVE_GIRO_AUTO)',
      "main.ts: lerPreferencia('galapago-velocidade')", 'sistemas/caminho.ts: lerPreferencia(CHAVE_SENSIBILIDADE)',
      'main.ts: lerPreferencia(chaveSave(semente)', 'main.ts: lerPreferencia(chave)',
      // Com que dedo se joga: o ensaio a leva pelos comandos, sem dedo.
      'sistemas/caminho.ts: lerPreferencia(CHAVE_CONTROLE)', 'sistemas/caminho.ts: lerPreferencia(CHAVE_SENSIBILIDADE_JOYSTICK)', 'sistemas/entrada.ts: lerPreferencia(CHAVE_GIRO)',
      // Só para gravar, e o ensaio não grava (conferido abaixo).
      'main.ts: lerPreferencia(chaveSave(gerente.semente)',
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
      // Leitor passado adiante: o som (não muda o quadro).
      'audio/som_jogo.ts: = lerPreferencia,',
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
    // O ensaio abre sem selos nem queimada: se gravasse ao sair da frente, apagaria os do jogador.
    const main = readFileSync(new URL('main.ts', raiz), 'utf8');
    expect(main).toContain('let saveProtegido = !!ENSAIO;');
    expect(main).toMatch(/function salvarEdicoesRelevo\(\): void \{\s*if \([^\n]*\bsaveProtegido\b[^\n]*\) return;/);
    expect(main).toMatch(/function carregarEdicoesRelevo\([^\n]*\{\s*if \(ENSAIO\) return \[\];/);
  });
});
