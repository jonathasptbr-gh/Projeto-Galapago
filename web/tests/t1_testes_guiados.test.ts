import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LUGARES_GUIADOS, MOMENTOS_GUIADOS, chaveDoPasso, chaveDoTeste, lerEntregues, lerSessao, marcar,
  markdownResultado, montarSessao, nomeDoArquivo, passoParaRetomar, pendentes, respondido, rotuloDaSessao,
  rotuloDoComecar, sessaoComecada, testesDaSessao, textoResultado, validarTeste,
  type TesteGuiado,
} from '../src/testes_guiados';
import { aparelhoDoUa, testesDosDados } from '../src/testes_guiados_view';
import { Necessidades, amparar, type DefsNecessidades } from '../src/sim/necessidades';
import defsJson from '../src/data/necessidades.json';

// T1 — testes guiados: o formato dos dados, o texto do resultado e a rede de segurança.
// T1b — a sessão única: todos os pendentes em sequência (por lugar) e um resultado só.
const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const PASTA = path.join(RAIZ, 'dados/testes_guiados');
const HTML = fs.readFileSync(path.join(RAIZ, 'web/index.html'), 'utf8');
/** O ⚙ (de `#configPanel` até o cartão do teste, que mora fora dele). */
const PAINEL = HTML.slice(HTML.indexOf('id="configPanel"'), HTML.indexOf('id="guiadoCartao"'));
const arquivos = fs.readdirSync(PASTA).filter((f) => f.endsWith('.json'));
const lerArquivo = (f: string): TesteGuiado => JSON.parse(fs.readFileSync(path.join(PASTA, f), 'utf8')) as TesteGuiado;

const exemplo = (): TesteGuiado => ({
  lote: 'X9',
  titulo: 'exemplo',
  versao: '0.1.100',
  passos: [
    {
      id: 'um', lugar: 'rio-pedra', texto: 'Olhe a pedra no rio.', pergunta: 'Como ficou?',
      opcoes: [{ rotulo: 'Bom', descricao: 'certo', recomendada: true }, { rotulo: 'Ruim', descricao: 'errado' }],
    },
    {
      id: 'dois', momento: 'sons', multipla: true, texto: 'Ouça os sons em volta.', pergunta: 'Quais ficaram altos?',
      opcoes: [{ rotulo: 'Passos', descricao: 'p', recomendada: true }, { rotulo: 'Bichos', descricao: 'b' }, { rotulo: 'Água', descricao: 'a' }],
    },
  ],
});

/** Um segundo lote, com um passo sem lugar e outro no rio com pedra. */
const outro = (): TesteGuiado => ({
  lote: 'Y2',
  titulo: 'outro',
  versao: '0.1.120',
  passos: [
    {
      id: 'parado', hora: 10, texto: 'Olhe em volta onde está.', pergunta: 'Viu?',
      opcoes: [{ rotulo: 'Sim', descricao: 's', recomendada: true }, { rotulo: 'Não', descricao: 'n' }],
    },
    {
      id: 'rio', lugar: 'rio-pedra', texto: 'De novo a pedra no rio.', pergunta: 'E agora?',
      opcoes: [{ rotulo: 'Bom', descricao: 'b', recomendada: true }, { rotulo: 'Ruim', descricao: 'r' }],
    },
    {
      id: 'depois', texto: 'Ainda no rio, olhe a beira.', pergunta: 'A beira?',
      opcoes: [{ rotulo: 'Ok', descricao: 'o', recomendada: true }, { rotulo: 'Não', descricao: 'n' }],
    },
  ],
});

describe('T1: os dados de dados/testes_guiados/', () => {
  it('há testes, um por lote', () => {
    expect(arquivos.length).toBeGreaterThanOrEqual(1);
    const lotes = arquivos.map((f) => lerArquivo(f).lote);
    expect(new Set(lotes).size).toBe(lotes.length);
  });

  it.each(arquivos)('%s é válido', (f) => {
    expect(validarTeste(lerArquivo(f))).toEqual([]);
  });

  it('o jogo carrega todos (cópia em web/src/data)', () => {
    expect(testesDosDados().map((t) => t.lote).sort()).toEqual(arquivos.map((f) => lerArquivo(f).lote).sort());
  });

  it('T1b: os testes aprovados saíram (AU1b, R17, as escolhas do T1) e os passos aprovados também', () => {
    const lotes = testesDosDados().map((t) => t.lote);
    // RT1: os do TG1 aplicados (B45c, R14b, B49, R15b, AC13) saíram. RT2: os do TG2 também (RT1, AC15); o RT2 traz os retoques.
    for (const l of ['AU1b', 'R17', 'T1', 'B45c', 'R14b', 'B49', 'R15b', 'AC13', 'RT1', 'AC15']) expect(lotes).not.toContain(l);
    expect(lotes).toContain('RT2');
  });

  it.each(arquivos)('%s: os botões citados existem em ⚙ (qualquer seção)', (f) => {
    for (const p of lerArquivo(f).passos) for (const id of p.botoes ?? []) expect(PAINEL, `${f} › ${p.id} › ${id}`).toContain(`id="${id}"`);
  });

  it('o RT2 cita a SOBREVIVÊNCIA (outra seção de ⚙) no passo da barra e a COPA CAÍDA no da copa', () => {
    const rt2 = testesDosDados().find((t) => t.lote === 'RT2');
    expect(rt2?.passos.find((p) => p.id === 'barra-maior')?.botoes).toContain('sobrevivencia');
    expect(rt2?.passos.find((p) => p.id === 'copa-caida-50')?.botoes).toContain('testeCopaCaida');
  });
});

describe('T1: os registros apontam para botões que existem', () => {
  it.each(Object.entries(LUGARES_GUIADOS))('lugar %s', (_id, l) => {
    expect(HTML).toContain(`id="${l.botao}"`);
  });
  it.each(Object.entries(MOMENTOS_GUIADOS))('momento %s', (_id, m) => {
    expect(HTML).toContain(`id="${m.botao}"`);
  });
  it('a seção, o cartão, a folha e o resumo estão no index.html', () => {
    for (const id of ['grupoGuiados', 'guiadosLista', 'guiadoCartao', 'guiadoFolha', 'guiadoResumo']) expect(HTML).toContain(`id="${id}"`);
  });
});

describe('T1: validarTeste', () => {
  it('aceita o exemplo', () => {
    expect(validarTeste(exemplo())).toEqual([]);
    expect(validarTeste(outro())).toEqual([]);
  });
  it('recusa o que quebraria o formulário', () => {
    const casos: [string, (t: TesteGuiado) => void][] = [
      ['versao', (t) => { t.versao = '1.2'; }],
      ['lugar desconhecido', (t) => { t.passos[0].lugar = 'lua'; }],
      ['momento desconhecido', (t) => { t.passos[0].momento = 'eclipse'; }],
      ['de 2 a 4 opções', (t) => { t.passos[0].opcoes = t.passos[0].opcoes.slice(0, 1); }],
      ['de 2 a 4 opções', (t) => { t.passos[1].opcoes.push({ rotulo: 'a', descricao: 'a' }, { rotulo: 'b', descricao: 'b' }); }],
      ['exatamente uma opção recomendada', (t) => { t.passos[0].opcoes[1].recomendada = true; }],
      ['exatamente uma opção recomendada', (t) => { t.passos[0].opcoes[0].recomendada = false; }],
      ['termina em "?"', (t) => { t.passos[0].pergunta = 'Como ficou'; }],
      ['id repetido', (t) => { t.passos[1].id = 'um'; }],
      ['texto longo', (t) => { t.passos[0].texto = 'x'.repeat(421); }],
      ['id de botão inválido', (t) => { t.passos[0].botoes = ['dois botões']; }],
      ['hora de 0 a 24', (t) => { t.passos[0].hora = 25; }],
      ['dia sem estação', (t) => { t.passos[0].dia = 3; }],
    ];
    for (const [msg, estraga] of casos) {
      const t = exemplo();
      estraga(t);
      expect(validarTeste(t).join(' | '), msg).toContain(msg);
    }
  });
  it('T1b: aceita botão de qualquer seção de ⚙', () => {
    const t = exemplo();
    t.passos[0].botoes = ['sobrevivencia', 'testeGpu'];
    expect(validarTeste(t)).toEqual([]);
  });
});

describe('T1b: a sessão única', () => {
  it('junta todos os pendentes e agrupa por lugar: primeiro o que fica onde está', () => {
    const s = montarSessao([exemplo(), outro()]);
    expect(s.map((p) => p.chave)).toEqual([
      // sem lugar: fica onde está
      'Y2@0.1.120/parado',
      // rio com pedra: os do X9 (o "dois" herda o lugar do "um") e os do Y2
      'X9@0.1.100/um', 'X9@0.1.100/dois', 'Y2@0.1.120/rio', 'Y2@0.1.120/depois',
    ]);
    expect(s.map((p) => p.lugar)).toEqual(['', 'rio-pedra', 'rio-pedra', 'rio-pedra', 'rio-pedra']);
    // O resultado sai por lote, na ordem dos dados.
    expect(testesDaSessao(s).map((t) => t.lote)).toEqual(['X9', 'Y2']);
    expect(rotuloDaSessao(s)).toBe('2 LOTES · 5 PASSOS: X9, Y2');
  });

  it('os dados de hoje andam menos: cada lugar aparece num bloco só (fora os do fim, `ultimo`)', () => {
    const s = montarSessao(testesDosDados());
    const blocos = s.filter((p) => !p.passo.ultimo).map((p) => p.lugar).filter((l, i, a) => i === 0 || a[i - 1] !== l);
    expect(new Set(blocos).size).toBe(blocos.length);
    expect(s).toHaveLength(testesDosDados().reduce((n, t) => n + t.passos.length, 0));
  });

  it('AC21: o passo `ultimo` (recarrega o jogo) vai para o fim da sessão', () => {
    const fim = { ...outro(), lote: 'Z1', passos: [{ ...outro().passos[0], id: 'mapa', lugar: undefined, ultimo: true }] };
    const s = montarSessao([fim, exemplo(), outro()]);
    expect(s.at(-1)?.chave).toBe('Z1@0.1.120/mapa');
    expect(s.slice(0, -1).map((p) => p.chave)).toEqual(montarSessao([exemplo(), outro()]).map((p) => p.chave));
    expect(validarTeste({ ...fim, passos: [{ ...fim.passos[0], ultimo: 'sim' as unknown as boolean }] })).toContain('passo 1: ultimo é true ou false');
  });

  it('COMEÇAR, SAIR e CONTINUAR: retoma no passo guardado; sem ele, no primeiro sem resposta', () => {
    const s = montarSessao([exemplo(), outro()]);
    const vazio = lerSessao(null);
    expect(sessaoComecada(s, vazio)).toBe(false);
    expect(rotuloDoComecar(s, vazio)).toBe('COMEÇAR (5 PASSOS)');
    expect(passoParaRetomar(s, vazio)).toBe(0);
    const guardado = lerSessao(JSON.stringify({ atual: 'X9@0.1.100/dois', respostas: { 'Y2@0.1.120/parado': { escolhas: [0], texto: '' } } }));
    expect(sessaoComecada(s, guardado)).toBe(true);
    expect(passoParaRetomar(s, guardado)).toBe(2);
    expect(rotuloDoComecar(s, guardado)).toBe('CONTINUAR · PASSO 3 DE 5');
    // O passo guardado saiu (versão nova do teste): o primeiro sem resposta.
    const sumiu = lerSessao(JSON.stringify({ atual: 'Z1@0.1.1/x', respostas: { 'Y2@0.1.120/parado': { escolhas: [0], texto: '' } } }));
    expect(passoParaRetomar(s, sumiu)).toBe(1);
  });

  it('o armazenamento estragado não derruba nada', () => {
    expect(lerSessao('{nada')).toEqual({ atual: null, respostas: {} });
    expect(lerSessao('[1,2]')).toEqual({ atual: null, respostas: {} });
    expect(lerEntregues('"x"')).toEqual([]);
    expect(lerEntregues('["a",2,"b"]')).toEqual(['a', 'b']);
    expect(lerSessao(JSON.stringify({ atual: 3, respostas: { 'X9@0.1.100/um': { escolhas: [0, 'x'], texto: 3 }, ruim: null } })))
      .toEqual({ atual: null, respostas: { 'X9@0.1.100/um': { escolhas: [0], texto: '' } } });
  });

  it('pendentes: some quando o resultado sai; volta com a versão nova do teste', () => {
    const t = exemplo();
    expect(pendentes([t], [])).toEqual([t]);
    expect(pendentes([t], [chaveDoTeste(t)])).toEqual([]);
    expect(pendentes([{ ...t, versao: '0.1.101' }], [chaveDoTeste(t)])).toHaveLength(1);
  });
});

describe('T1: respostas e o resultado único', () => {
  it('marcar: única troca, múltipla alterna', () => {
    expect(marcar([], 1, false)).toEqual([1]);
    expect(marcar([1], 2, false)).toEqual([2]);
    expect(marcar([2], 2, false)).toEqual([]);
    expect(marcar([2], 0, true)).toEqual([0, 2]);
    expect(marcar([0, 2], 2, true)).toEqual([0]);
  });

  it('respondido: opção ou texto', () => {
    expect(respondido(undefined)).toBe(false);
    expect(respondido({ escolhas: [], texto: '  ' })).toBe(false);
    expect(respondido({ escolhas: [], texto: 'oi' })).toBe(true);
    expect(respondido({ escolhas: [0], texto: '' })).toBe(true);
  });

  it('um texto só, por lote: a versão EM JOGO no cabeçalho e a de cada lote ao lado dele', () => {
    const x = exemplo(), y = outro();
    const r = {
      [chaveDoPasso(x, x.passos[0])]: { escolhas: [1], texto: 'espuma\n do lado errado' },
      [chaveDoPasso(x, x.passos[1])]: { escolhas: [0, 2], texto: '' },
      [chaveDoPasso(y, y.passos[1])]: { escolhas: [0], texto: '' },
    };
    const txt = textoResultado([x, y], r, { versaoJogo: '0.1.145', data: '2026-12-17 14:03' });
    expect(txt).toBe([
      'TESTES GUIADOS — versão do jogo 0.1.145 · 2026-12-17 14:03',
      '2 lotes · 5 passos · 3 respondidos',
      '',
      '[X9] exemplo (lote publicado na 0.1.100)',
      '1. Como ficou?',
      '   → Ruim',
      '   ✎ espuma / do lado errado',
      '2. Quais ficaram altos?',
      '   → Passos (recomendada) + Água',
      '',
      '[Y2] outro (lote publicado na 0.1.120)',
      '1. Viu?',
      '   → sem escolha',
      '   (pulado; recomendada era Sim)',
      '2. E agora?',
      '   → Bom (recomendada)',
      '3. A beira?',
      '   → sem escolha',
      '   (pulado; recomendada era Ok)',
    ].join('\n'));
    // A versão do dado nunca aparece como a do jogo.
    expect(txt).not.toContain('versão do jogo 0.1.100');
  });

  it('o arquivo .md leva aparelho, renderizador, data e uma seção por lote', () => {
    const x = exemplo(), y = outro();
    const md = markdownResultado([x, y], { [chaveDoPasso(x, x.passos[0])]: { escolhas: [0], texto: '' } },
      { versaoJogo: '0.1.145', data: '2026-12-17 14:03', aparelho: 'Android 14; SM-S921B', renderizador: 'Adreno (TM) 750' });
    expect(md).toContain('# Testes guiados — versão 0.1.145');
    expect(md).toContain('- versão do jogo: 0.1.145');
    expect(md).toContain('- aparelho: Android 14; SM-S921B');
    expect(md).toContain('- renderizador: Adreno (TM) 750');
    expect(md).toContain('- data: 2026-12-17 14:03');
    expect(md).toContain('## X9 — exemplo\n\n_lote publicado na 0.1.100_\n\n1. **Como ficou?**\n   → Bom (recomendada)');
    expect(md).toContain('## Y2 — outro\n\n_lote publicado na 0.1.120_');
    expect(nomeDoArquivo('0.1.145', '2026-12-17 14:03')).toBe('galapago-testes-guiados-0.1.145-2026-12-17.md');
  });

  it('aparelho pelo user agent', () => {
    expect(aparelhoDoUa('Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'))
      .toBe('Android 14; SM-S921B · Chrome 131');
  });
});

describe('T1: a rede de segurança (amparar)', () => {
  const defs = defsJson as unknown as DefsNecessidades;
  it('desfaz a morte e segura a vida e os trechos no piso', () => {
    const n = new Necessidades(defs, 600);
    n.ferir(2, 'predador');
    expect(n.morta).toBe(true);
    expect(amparar(n, 0.15)).toBe(true);
    expect(n.morta).toBe(false);
    expect(n.causaDano).toBeNull();
    expect(n.vida).toBeCloseTo(0.15);
    for (const k of ['fome', 'sede', 'sono'] as const) expect(n[k]).toBeGreaterThanOrEqual(0.15 * 0.15 - 1e-9);
  });
  it('acima do piso não mexe', () => {
    const n = new Necessidades(defs, 600);
    n.fome = 0.5;
    expect(amparar(n)).toBe(false);
    expect(n.fome).toBe(0.5);
    expect(n.vida).toBe(1);
  });
  it('com o amparo a cada quadro, a fome zerada não mata', () => {
    const n = new Necessidades(defs, 60);
    for (let i = 0; i < 2000; i++) {
      amparar(n);
      n.passo(5, 'sprint');
    }
    amparar(n);
    expect(n.morta).toBe(false);
    expect(n.vida).toBeGreaterThan(0);
  });
});
