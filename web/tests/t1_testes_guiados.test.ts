import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BOTOES_DA_VERSAO, LUGARES_GUIADOS, MOMENTOS_GUIADOS, chaveDoTeste, lerAndamentos, lerEntregues, marcar,
  markdownResultado, nomeDoArquivo, pendentes, respondido, rotuloDaLista, textoResultado, validarTeste,
  type TesteGuiado,
} from '../src/testes_guiados';
import { aparelhoDoUa, testesDosDados } from '../src/testes_guiados_view';
import { Necessidades, amparar, type DefsNecessidades } from '../src/sim/necessidades';
import defsJson from '../src/data/necessidades.json';

// T1 — testes guiados: o formato dos dados, o texto do resultado e a rede de segurança.
const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const PASTA = path.join(RAIZ, 'dados/testes_guiados');
const HTML = fs.readFileSync(path.join(RAIZ, 'web/index.html'), 'utf8');
const arquivos = fs.readdirSync(PASTA).filter((f) => f.endsWith('.json'));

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

describe('T1: os dados de dados/testes_guiados/', () => {
  it('há testes, um por lote', () => {
    expect(arquivos.length).toBeGreaterThanOrEqual(5);
    const lotes = arquivos.map((f) => JSON.parse(fs.readFileSync(path.join(PASTA, f), 'utf8')).lote);
    expect(new Set(lotes).size).toBe(lotes.length);
  });

  it.each(arquivos)('%s é válido', (f) => {
    expect(validarTeste(JSON.parse(fs.readFileSync(path.join(PASTA, f), 'utf8')))).toEqual([]);
  });

  it('o jogo carrega todos (cópia em web/src/data)', () => {
    expect(testesDosDados().map((t) => t.lote).sort()).toEqual(
      arquivos.map((f) => JSON.parse(fs.readFileSync(path.join(PASTA, f), 'utf8')).lote).sort());
  });

  it('os primeiros lotes migrados estão lá', () => {
    const lotes = testesDosDados().map((t) => t.lote);
    for (const l of ['B45c', 'R14', 'AU1b', 'B49', 'T1']) expect(lotes).toContain(l);
  });
});

describe('T1: os registros apontam para botões que existem', () => {
  it.each(Object.entries(LUGARES_GUIADOS))('lugar %s', (_id, l) => {
    expect(HTML).toContain(`id="${l.botao}"`);
  });
  it.each(Object.entries(MOMENTOS_GUIADOS))('momento %s', (_id, m) => {
    expect(HTML).toContain(`id="${m.botao}"`);
  });
  it.each(BOTOES_DA_VERSAO)('botão %s', (id) => {
    expect(HTML).toContain(`id="${id}"`);
  });
  it('a seção, o cartão, a folha e o resumo estão no index.html', () => {
    for (const id of ['grupoGuiados', 'guiadosLista', 'guiadoCartao', 'guiadoFolha', 'guiadoResumo']) expect(HTML).toContain(`id="${id}"`);
  });
});

describe('T1: validarTeste', () => {
  it('aceita o exemplo', () => {
    expect(validarTeste(exemplo())).toEqual([]);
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
      ['fora de TESTES DA VERSÃO', (t) => { t.passos[0].botoes = ['testeGpu']; }],
      ['hora de 0 a 24', (t) => { t.passos[0].hora = 25; }],
      ['dia sem estação', (t) => { t.passos[0].dia = 3; }],
    ];
    for (const [msg, estraga] of casos) {
      const t = exemplo();
      estraga(t);
      expect(validarTeste(t).join(' | '), msg).toContain(msg);
    }
  });
});

describe('T1: respostas, pendentes e o resultado', () => {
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

  it('pendentes: some quando o resultado sai; volta com a versão nova do teste', () => {
    const t = exemplo();
    expect(pendentes([t], [])).toEqual([t]);
    expect(pendentes([t], [chaveDoTeste(t)])).toEqual([]);
    expect(pendentes([{ ...t, versao: '0.1.101' }], [chaveDoTeste(t)])).toHaveLength(1);
  });

  it('o armazenamento estragado não derruba nada', () => {
    expect(lerAndamentos('{nada')).toEqual({});
    expect(lerAndamentos('[1,2]')).toEqual({});
    expect(lerEntregues('"x"')).toEqual([]);
    expect(lerEntregues('["a",2,"b"]')).toEqual(['a', 'b']);
    const a = lerAndamentos(JSON.stringify({ 'X9@0.1.100': { passo: 1.7, respostas: { um: { escolhas: [0, 'x'], texto: 3 } } } }));
    expect(a['X9@0.1.100']).toEqual({ chave: 'X9@0.1.100', passo: 1, respostas: { um: { escolhas: [0], texto: '' } } });
  });

  it('texto do resultado: versão, lote, cada pergunta, a resposta e o escrito', () => {
    const t = exemplo();
    const txt = textoResultado(t, { um: { escolhas: [1], texto: 'espuma\n do lado errado' }, dois: { escolhas: [0, 2], texto: '' } },
      { versaoJogo: '0.1.140', data: '2026-12-17 14:03' });
    expect(txt).toBe([
      'TESTE GUIADO X9 — exemplo',
      'versão 0.1.140 (teste da 0.1.100) · 2026-12-17 14:03',
      '1. Como ficou?',
      '   → Ruim',
      '   ✎ espuma / do lado errado',
      '2. Quais ficaram altos?',
      '   → Passos (recomendada) + Água',
    ].join('\n'));
  });

  it('passo pulado diz qual era a recomendada', () => {
    const txt = textoResultado(exemplo(), {}, { versaoJogo: '0.1.100', data: 'd' });
    expect(txt).toContain('versão 0.1.100 · d');
    expect(txt).toContain('   → sem escolha\n   (pulado; recomendada era Bom)');
  });

  it('o arquivo .md leva aparelho, renderizador e data', () => {
    const md = markdownResultado(exemplo(), { um: { escolhas: [0], texto: '' } },
      { versaoJogo: '0.1.140', data: '2026-12-17 14:03', aparelho: 'Android 14; SM-S921B', renderizador: 'Adreno (TM) 750' });
    expect(md).toContain('# Teste guiado X9 — exemplo');
    expect(md).toContain('- aparelho: Android 14; SM-S921B');
    expect(md).toContain('- renderizador: Adreno (TM) 750');
    expect(md).toContain('- data: 2026-12-17 14:03');
    expect(md).toContain('1. **Como ficou?**\n   → Bom (recomendada)');
    expect(nomeDoArquivo({ lote: 'B45b' }, '2026-12-17 14:03')).toBe('galapago-teste-guiado-B45b-2026-12-17.md');
  });

  it('rótulo da lista conta os respondidos', () => {
    const t = exemplo();
    expect(rotuloDaLista(t)).toBe('X9 · EXEMPLO · 2 PASSOS');
    expect(rotuloDaLista(t, { chave: 'k', passo: 1, respostas: { um: { escolhas: [0], texto: '' } } })).toBe('X9 · EXEMPLO · 1/2 RESPONDIDOS');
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
