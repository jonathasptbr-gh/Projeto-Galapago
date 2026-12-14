#!/usr/bin/env node
// Guardião offline. Só lê arquivos; sem dependências npm nem acesso ao cofre.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Preserva linhas para os diagnósticos e ignora exemplos em blocos de código.
export function semBlocos(texto) {
  let bloco = null;
  return texto.split('\n').map(linha => {
    const cerca = linha.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (!bloco && cerca) {
      bloco = cerca[1];
      return '';
    }
    if (bloco) {
      if (cerca && cerca[1][0] === bloco[0] && cerca[1].length >= bloco.length && !cerca[2].trim()) bloco = null;
      return '';
    }
    return linha;
  }).join('\n');
}

function semCodigo(texto) {
  return semBlocos(texto).replace(/(`+)(.*?)\1(?!`)/g, m => ' '.repeat(m.length));
}

// Texto de link: pode quebrar linha (a prosa é quebrada em ~78 colunas), mas
// não atravessa parágrafo, e aceita um nível de colchete aninhado (RV-B B23).
const TEXTO_LINK = String.raw`\[(?:[^\[\]\n]|\n(?![ \t]*\n)|\[[^\[\]\n]*\])*\]`;
const INLINE = new RegExp(String.raw`!?${TEXTO_LINK}\((?:<([^>\n]+)>|((?:[^()\s]|\([^()\n]*\))+))(?:\s+"[^"\n]*")?\)`, 'g');
const DEFINICAO = /^ {0,3}\[([^\]\n]+)\]:[ \t]*(?:<([^>\n]+)>|(\S+))/gm;
const REFERENCIA = new RegExp(String.raw`!?${TEXTO_LINK}\[([^\[\]\n]*)\]`, 'g');
const HREF = /<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

const rotulo = r => r.trim().replace(/\s+/g, ' ').toLowerCase();

function links(texto) {
  // Inline; <destino> permite espaços e parênteses arbitrariamente aninhados.
  // Também as definições de referência (`[r]: alvo`) e o `<a href>`.
  const limpo = semCodigo(texto);
  const linhaDe = i => limpo.slice(0, i).split('\n').length;
  return [
    ...[...limpo.matchAll(INLINE)].map(m => ({ destino: m[1] ?? m[2], linha: linhaDe(m.index) })),
    ...[...limpo.matchAll(DEFINICAO)].map(m => ({ destino: m[2] ?? m[3], linha: linhaDe(m.index) })),
    ...[...limpo.matchAll(HREF)].map(m => ({ destino: m[1] ?? m[2], linha: linhaDe(m.index) })),
  ];
}

/** Links de referência (`[x][r]`, `[r][]`) cujo rótulo não tem definição. */
function referenciasSoltas(texto) {
  const limpo = semCodigo(texto);
  const definidos = new Set([...limpo.matchAll(DEFINICAO)].map(m => rotulo(m[1])));
  const soltas = [];
  for (const m of limpo.matchAll(REFERENCIA)) {
    const r = rotulo(m[1] || m[0].replace(/^!?\[([\s\S]*)\]\[\]$/, '$1'));
    if (!definidos.has(r)) soltas.push({ rotulo: r, linha: limpo.slice(0, m.index).split('\n').length });
  }
  return soltas;
}

function ancora(titulo) {
  return titulo.toLowerCase().replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, '').replace(/\s/g, '-');
}

function ancoras(texto) {
  const resultado = new Set();
  for (const m of semBlocos(texto).matchAll(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm)) {
    const base = ancora(m[1]);
    let id = base;
    let sufixo = 0;
    while (resultado.has(id)) id = `${base}-${++sufixo}`;
    resultado.add(id);
  }
  return resultado;
}

export function verificar(arquivos, caminhos) {
  const erros = [];
  const erro = (regra, arquivo, linha, mensagem) => erros.push({ regra, arquivo, linha, mensagem });
  const ler = arquivo => {
    if (!arquivos.has(arquivo)) erro('OBRIGATORIO', arquivo, 1, 'arquivo obrigatório ausente');
    return arquivos.get(arquivo) ?? '';
  };

  for (const [arquivo, texto] of arquivos) {
    if (!arquivo.endsWith('.md')) continue;
    for (const { rotulo: r, linha } of referenciasSoltas(texto)) {
      erro('LINK', arquivo, linha, `referência sem definição: [${r}]`);
    }
    for (const { destino, linha } of links(texto)) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(destino)) continue;
      let alvo, fragmento;
      try {
        const [nome, ...partes] = destino.split('#');
        alvo = nome ? path.posix.normalize(path.posix.join(path.posix.dirname(arquivo), decodeURIComponent(nome))).replace(/\/$/, '') : arquivo;
        fragmento = decodeURIComponent(partes.join('#'));
      } catch {
        erro('LINK', arquivo, linha, `URL local malformada: ${destino}`);
        continue;
      }
      if (!caminhos.has(alvo)) {
        erro('LINK', arquivo, linha, `destino local ausente: ${destino}`);
      } else if (fragmento && alvo.endsWith('.md') && arquivos.has(alvo) && !ancoras(arquivos.get(alvo)).has(fragmento)) {
        erro('ANCORA', arquivo, linha, `seção ausente: ${destino}`);
      }
    }
  }

  const contrato = 'AGENTS.md', agentes = ler(contrato);
  const mapa = semBlocos(agentes).match(/^### Mapa documental\n([\s\S]*?)(?=^#{1,3} |$(?![\s\S]))/m)?.[1] ?? '';
  if (!mapa) erro('MAPA', contrato, 1, 'seção ### Mapa documental ausente');
  const listados = links(mapa).map(l => {
    try { return path.posix.normalize(decodeURIComponent(l.destino.split('#')[0])); }
    catch { return l.destino; } // A regra LINK já explica o escape malformado.
  });
  const docs = [...arquivos.keys()].filter(f => f.startsWith('docs/') && f.endsWith('.md'));
  for (const arquivo of docs) {
    if (listados.filter(x => x === arquivo).length !== 1) erro('MAPA', contrato, 1, `${arquivo}: deve aparecer uma única vez no mapa documental`);
  }
  for (const arquivo of listados.filter(f => f.endsWith('.md'))) {
    if (!docs.includes(arquivo)) erro('MAPA', contrato, 1, `entrada não pertence ao inventário: ${arquivo}`);
  }
  const claude = ler('CLAUDE.md');
  if (!links(claude).some(l => l.destino === 'AGENTS.md')) erro('PONTEIRO', 'CLAUDE.md', 1, 'deve apontar para AGENTS.md');

  return erros;
}

export function carregar(raiz) {
  const nomes = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: raiz, encoding: 'utf8' }).split('\0').filter(Boolean);
  const arquivos = new Map(), caminhos = new Set();
  for (const nome of new Set(nomes)) {
    if (!fs.existsSync(path.join(raiz, nome))) continue;
    caminhos.add(nome);
    for (let pai = path.posix.dirname(nome); pai !== '.'; pai = path.posix.dirname(pai)) caminhos.add(pai);
    if (nome.endsWith('.md')) arquivos.set(nome, fs.readFileSync(path.join(raiz, nome), 'utf8'));
  }
  return { arquivos, caminhos };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const raiz = fileURLToPath(new URL('../', import.meta.url));
    const { arquivos, caminhos } = carregar(raiz);
    const erros = verificar(arquivos, caminhos);
    for (const e of erros) console.error(`${e.arquivo}:${e.linha}: [${e.regra}] ${e.mensagem}`);
    console.log(`docs: ${[...arquivos.keys()].filter(f => f.endsWith('.md')).length} Markdown, ${erros.length} erro(s)`);
    process.exitCode = erros.length ? 1 : 0;
  } catch (e) {
    console.error(`docs: não foi possível verificar: ${e.message}`);
    process.exitCode = 1;
  }
}
