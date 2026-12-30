#!/usr/bin/env node
// Guardião do código: o que o compilador não acusa. Offline; usa o TypeScript e o knip de web/node_modules.
//   node tools/codigo.mjs [raiz]
//   node tools/codigo.mjs --utilitarios   (o que as contas comuns oferecem: olhar antes de escrever)
//   node tools/codigo.mjs --divida REGRA  (onde está a dívida de uma regra do padrão de sistema)
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { copias, numerosRepetidos, oferta, semCapa } from './copias.mjs';
import { REGRAS, conferir, medir } from './padrao.mjs';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const daWeb = createRequire(path.join(RAIZ, 'web/package.json'));
const ts = daWeb('typescript');
const K = ts.SyntaxKind;

/**
 * Quantas exceções existem, por marca. O número é exato: marca nova sobe o teto
 * aqui, e a que sai o baixa, então toda mudança aparece no diff.
 */
export const TETO = { soTeste: 49, impuro: 1, copia: 6 };
/** O que cada marca isenta (`@marca motivo`, no JSDoc da própria declaração). */
const MARCAS = { soTeste: 'só teste usa', impuro: 'a simulação usa algo de fora dela', copia: 'a conta se repete' };
/** Marcas que o knip entende como "não acusar": calariam a regra sem motivo nem teto. */
const MARCAS_PROIBIDAS = ['public', 'internal', 'beta', 'alias'];
/** O objeto das chaves de otimização: aqui a que nasce desligada diz por que existe. */
const CHAVEIROS = ['OTIM'];
/** O que a simulação não pode tocar: tela, rede, relógio de parede, armazenamento e sorteio solto. */
const DE_FORA = new Set(['document', 'window', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'location', 'history',
  'screen', 'self', 'globalThis', 'process', 'crypto', 'performance', 'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'console',
  'alert', 'requestIdleCallback', 'matchMedia', 'addEventListener', 'OffscreenCanvas', 'caches', 'requestAnimationFrame', 'setTimeout', 'setInterval', 'queueMicrotask', 'Image', 'Audio', 'AudioContext', 'HTMLElement']);

const linhaEm = (texto, pos) => texto.slice(0, pos).split('\n').length;
const ehDoc = t => /^\/\*\*(?![*/])/.test(t);
const ehTs = f => /\.(?:ts|mjs|js)$/.test(f);

/** Lê um arquivo uma vez só: árvore, comentários do TypeScript e comentários do GLSL dentro das strings. */
export function abrir(arquivo, texto) {
  const sf = ts.createSourceFile(arquivo, texto, ts.ScriptTarget.Latest, true);
  const literais = [], nos = [];
  const visita = n => {
    nos.push(n);
    if (ts.isStringLiteralLike(n) || ts.isTemplateLiteralToken(n) || n.kind === K.RegularExpressionLiteral) literais.push([n.getStart(sf), n.end]);
    ts.forEachChild(n, visita);
  };
  visita(sf);
  literais.sort((a, b) => a[0] - b[0]);
  const comentarios = [], glsl = [];
  const achar = (de, ate, lista) => {
    for (const m of texto.slice(de, ate).matchAll(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g)) lista.push({ pos: de + m.index, fim: de + m.index + m[0].length, texto: m[0] });
  };
  let p = 0;
  for (const [a, b] of literais) {
    if (a < p) continue;
    achar(p, a, comentarios);
    if (texto[a] !== "'" && texto[a] !== '"' && texto[a] !== '/') achar(a, b, glsl);
    p = b;
  }
  achar(p, texto.length, comentarios);
  return { arquivo, texto, sf, nos, comentarios, glsl };
}

/** O JSDoc colado na declaração (sobe até a instrução: a marca fica acima do `export const`). */
const docDe = n => noDoc(n)?.getText() ?? '';
function noDoc(n) {
  for (let x = n; x && !ts.isSourceFile(x); x = x.parent) {
    if (x.jsDoc?.length) return x.jsDoc.at(-1);
    if (ts.isStatement(x) || ts.isClassElement(x)) break;
  }
  return null;
}
const marca = (doc, nome) => new RegExp(String.raw`(?:^|[\s*])@${nome}(?![\w-])`).test(doc);

// ---------------------------------------------------------------------------

/** COMENTARIO: o `/** … *​/` tem de estar colado em alguma coisa. */
function comentarioSolto({ arquivo, texto, comentarios }, erro) {
  const primeiro = comentarios.find(c => ehDoc(c.texto));
  for (const c of comentarios) {
    if (!ehDoc(c.texto)) continue;
    // Nota simples no meio não o cola em nada.
    let q = c.fim;
    for (const d of comentarios) if (d.pos >= q && !ehDoc(d.texto) && !texto.slice(q, d.pos).trim()) q = d.fim;
    if (!/^\s*(?:\/\*\*(?![*/])|[}\]]|$)/.test(texto.slice(q))) continue;
    // O cabeçalho do arquivo não descreve uma declaração: só importações vêm antes dele.
    const antes = c === primeiro && texto.slice(0, c.pos).replace(/^#!.*|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/import\b[^'"]*?['"][^'"]*['"];?/g, '');
    if (antes !== false && !antes.trim()) continue;
    erro('COMENTARIO', arquivo, linhaEm(texto, c.pos), 'comentário `/** … */` solto: não descreve o que vem depois. Ponha-o colado na declaração dele, junte-o ao seguinte ou apague-o');
  }
}

const MAIUSCULA = "[A-ZÀ-Ý0-9][A-ZÀ-Ý0-9'%-]*";
const NOME_BOTAO = `${MAIUSCULA}(?:[ /]${MAIUSCULA})*`;
const CITA_BOTAO = /(?<!\p{L})[Bb]ot(ão|ões) (?:de |do |da |em |novo |novos )?/gu;
const UM_NOME = new RegExp(String.raw`["'‘“\x60«*]*(${NOME_BOTAO})(?!\p{Ll})["'’”\x60»*]*`, 'uy');
/** Maiúscula de ênfase, tecla, sigla ou botão do mouse: a frase não está citando um rótulo. */
const NAO_E_ROTULO = new Set(['NÃO', 'NUNCA', 'SEMPRE', 'SÓ', 'JÁ', 'AINDA', 'TAMBÉM', 'LIGA', 'DESLIGA', 'TROCA', 'MUDA', 'ABRE', 'FECHA',
  'DIREITO', 'ESQUERDO', 'ESC', 'PWA', 'HUD', 'GPU', 'CPU', 'HTML', 'DOM', 'CSS']);
/** Os nomes que a frase cita: "o botão A", "A e B", "os botões A, B ou C". */
function* nomesCitados(frase, existe) {
  for (const m of frase.matchAll(CITA_BOTAO)) {
    const separa = m[1] === 'ões' ? /(?:, (?:e |ou )?| e | ou )(?:o |a )?/uy : /(?: e | ou )(?:o |a )?/uy;
    for (let p = m.index + m[0].length; ;) {
      UM_NOME.lastIndex = p;
      const nome = UM_NOME.exec(frase);
      if (!nome) break;
      // "o botão VENTO NÃO muda": o nome acaba onde começa a ênfase, se não é parte do rótulo.
      const palavras = nome[1].split(' '), enfase = palavras.findIndex(x => NAO_E_ROTULO.has(x));
      if (enfase === 0) break;
      const corta = enfase > 0 && !existe(nome[1]);
      yield { nome: corta ? palavras.slice(0, enfase).join(' ') : nome[1], pos: m.index };
      if (corta) break;
      separa.lastIndex = UM_NOME.lastIndex;
      if (!separa.test(frase)) break;
      p = separa.lastIndex;
    }
  }
}

/** Os rótulos da tela: o HTML e as strings do jogo, onde um nome de botão aparece inteiro. */
function rotulos(html, fontes) {
  const partes = [html.replace(/<!--[\s\S]*?-->/g, '')];
  for (const f of fontes) for (const n of f.nos) if (ts.isStringLiteralLike(n) || ts.isTemplateLiteralToken(n)) partes.push(`'${n.text}'`);
  const tela = partes.join('\n').normalize('NFC').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/> | </g, m => m.trim());
  const memo = new Map();
  return nome => {
    if (!memo.has(nome)) memo.set(nome, new RegExp(String.raw`(?:["'\`>]|› )${nome.replace(/[.*+?^${'$'}{}()|[\]\\]/g, '\\$&')}(?: ?[:<"'\`$·(…])`).test(tela));
    return memo.get(nome);
  };
}

/** As linhas `//` seguidas são um comentário só: a frase continua de uma para a outra. */
function juntar(comentarios, texto) {
  const juntos = [];
  for (const c of comentarios) {
    const antes = juntos.at(-1);
    if (antes && c.texto.startsWith('//') && antes.texto.startsWith('//') && /^\n[ \t]*$/.test(texto.slice(antes.fim, c.pos))) {
      juntos[juntos.length - 1] = { pos: antes.pos, fim: c.fim, texto: texto.slice(antes.pos, c.fim) };
    } else juntos.push(c);
  }
  return juntos;
}

/** BOTAO: o botão que o comentário (ou o `_leia` do JSON) cita existe com esse nome. */
function botaoCitado(arquivo, texto, trechos, existe, erro) {
  for (const t of trechos) {
    // Uma linha só, com o mesmo tamanho: o nome partido entre linhas se lê inteiro e a posição vale.
    const plano = t.texto.replace(/\n[ \t]*(?:\*(?!\/)|\/\/)?/g, m => ' '.repeat(m.length));
    const curto = [], onde = [];
    for (let i = 0; i < plano.length; i++) if (plano[i] !== ' ' || curto.at(-1) !== ' ') { curto.push(plano[i]); onde.push(i); }
    for (const { nome, pos } of nomesCitados(curto.join(''), existe)) {
      const limpo = nome.replace(/[ '-]+$/, '');
      if ((limpo.match(/[A-ZÀ-Ý]/g) ?? []).length < 3 || existe(limpo)) continue;
      erro('BOTAO', arquivo, linhaEm(texto, t.pos + onde[pos]), `cita o botão ${limpo}, que não existe na tela (web/index.html e os rótulos de web/src): use o nome atual ou tire a frase; se é só ênfase, use minúsculas`);
    }
  }
}

const ehAtribuicao = n => ts.isBinaryExpression(n.parent) && n.parent.left === n
  && n.parent.operatorToken.kind >= K.FirstAssignment && n.parent.operatorToken.kind <= K.LastAssignment;

/** CHAVE: interruptor que ninguém troca; chave desligada que não diz por que existe. */
function chaves(fontes, ferramentas, erro) {
  const achadas = new Map(); // "OBJ.campo" → { arquivo, linha, doc, trocada }
  for (const f of fontes) {
    for (const st of f.sf.statements) {
      if (!ts.isVariableStatement(st) || !st.modifiers?.some(m => m.kind === K.ExportKeyword)) continue;
      for (const d of st.declarationList.declarations) {
        const obj = semCapa(d.initializer);
        if (!obj || !ts.isObjectLiteralExpression(obj) || !ts.isIdentifier(d.name)) continue;
        if (/\bas const\b/.test(d.initializer.getText().slice(obj.getText().length)) || /^Readonly\b/.test(d.type?.getText() ?? '')) continue;
        for (const p of obj.properties) {
          if (!ts.isPropertyAssignment(p) || (p.initializer.kind !== K.TrueKeyword && p.initializer.kind !== K.FalseKeyword)) continue;
          const doc = p.jsDoc?.at(-1)?.getText() ?? '', objeto = d.name.text;
          const linha = linhaEm(f.texto, p.getStart());
          achadas.set(`${objeto}.${p.name.getText()}`, { arquivo: f.arquivo, linha, doc, trocada: false });
          if (CHAVEIROS.includes(objeto) && !/\[reserva\b/.test(doc) && !/\[decisão:[\s*]*[^\]…\s*][^\]…]*\]/.test(doc)
            && (p.initializer.kind === K.FalseKeyword || /\[escolha\b/.test(doc))) {
            erro('CHAVE', f.arquivo, linha, `${objeto}.${p.name.getText()} espera decisão e não diz qual: ponha \`[decisão: B12]\` (o número da linha do roadmap, ou o título em §Decisões pendentes), ou \`[reserva]\` se é um caminho guardado de propósito`);
          }
        }
      }
    }
  }
  const trocar = nome => { const c = achadas.get(nome); if (c) c.trocada = true; };
  for (const f of fontes) {
    for (const n of f.nos) {
      if (ts.isPropertyAccessExpression(n) && ehAtribuicao(n)) trocar(n.getText().replace(/\s/g, '').split('.').slice(-2).join('.'));
      if (ts.isElementAccessExpression(n) && ehAtribuicao(n)) {
        const obj = n.expression.getText();
        if (ts.isStringLiteralLike(n.argumentExpression)) trocar(`${obj}.${n.argumentExpression.text}`);
        else if (!CHAVEIROS.includes(obj)) for (const k of achadas.keys()) if (k.startsWith(obj + '.')) trocar(k);
      }
      // `Object.assign(OTIM, …)` com uma variável troca qualquer uma; com o objeto escrito ali, só as que ele cita.
      const alvo = ts.isCallExpression(n) && (n.expression.getText() === 'Object.assign' ? n.arguments[0]?.getText()
        : n.expression.getText() === 'trocarOtim' ? 'OTIM' : null);
      if (!alvo) continue;
      const ramos = a => { const x = semCapa(a); return ts.isConditionalExpression(x) ? [...ramos(x.whenTrue), ...ramos(x.whenFalse)] : [x]; };
      for (const a of n.arguments.flatMap(ramos)) {
        if (ts.isObjectLiteralExpression(a)) for (const p of a.properties) trocar(`${alvo}.${p.name?.getText()}`);
        else if (a.getText() !== alvo && !CHAVEIROS.includes(alvo)) for (const k of achadas.keys()) if (k.startsWith(alvo + '.')) trocar(k);
      }
    }
  }
  // Ferramentas mexem no jogo aberto (`__GALAPAGO__.otim`), pelo nome da chave.
  for (const f of ferramentas) {
    if (!/\botim\b/.test(f.texto)) continue;
    for (const n of f.nos) {
      if (ts.isStringLiteral(n)) trocar(`OTIM.${n.text}`);
      else if (ts.isPropertyAccessExpression(n) && ehAtribuicao(n) && /(?:^|\.)otim$/.test(n.expression.getText())) trocar(`OTIM.${n.name.text}`);
    }
  }
  for (const [nome, c] of achadas) {
    if (c.trocada === marca(c.doc, 'soTeste')) {
      erro('CHAVE', c.arquivo, c.linha, c.trocada
        ? `${nome} tem \`@soTeste\`, mas o jogo a troca: tire a marca`
        : `${nome} nunca muda no jogo nem nas ferramentas: deixe só o caminho em uso e apague a chave e o outro caminho, ou, se só um teste a troca, marque \`@soTeste motivo\`. Tabela de constantes leva \`as const\`; se o jogo a troca por outro nome, escreva \`${nome} = …\``);
    }
  }
}

const abreEscopo = n => ts.isFunctionLike(n) || ts.isBlock(n) || ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)
  || ts.isCatchClause(n) || ts.isSourceFile(n);
/** Os nomes que o arquivo declara (parâmetro, variável, importação…) e o trecho onde cada um vale. */
function declarados(nos) {
  const lista = new Map();
  for (const n of nos) {
    if (!(ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n) || ts.isImportSpecifier(n) || ts.isImportClause(n)
      || ts.isNamespaceImport(n) || ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isClassLike(n) || ts.isInterfaceDeclaration(n)
      || ts.isTypeAliasDeclaration(n) || ts.isEnumDeclaration(n)) || !n.name || !ts.isIdentifier(n.name) || !DE_FORA.has(n.name.text)) continue;
    let escopo = n.parent;
    while (!abreEscopo(escopo)) escopo = escopo.parent;
    lista.set(n.name.text, [...(lista.get(n.name.text) ?? []), escopo]);
  }
  return n => (lista.get(n.text) ?? []).some(e => n.pos >= e.pos && n.end <= e.end);
}
/** `@impuro performance, Date: motivo` → os nomes que a marca libera. */
const liberados = (doc, m) => (new RegExp(String.raw`@${m}\s+([\w./@-]+(?:\s*,\s*[\w./@-]+)*)\s*:`).exec(doc)?.[1] ?? '').split(/\s*,\s*/).filter(Boolean);
/** A marca com nome (`@impuro`, `@copia`) na própria declaração ou numa que a contém; guarda em `usadas` o que isentou. */
const comNome = (m, usadas) => (n, nome) => {
  for (let x = n; x; x = x.parent) {
    const doc = docDe(x);
    if (!marca(doc, m) || !liberados(doc, m).includes(nome)) continue;
    usadas.add(`${noDoc(x).pos} ${nome}`);
    return true;
  }
  return false;
};
/** O que a marca libera e ninguém usou: a exceção morreu e o nome (ou a marca) tem de sair. */
function sobraNaMarca({ arquivo, texto, nos }, m, usadas, exemplo, erro) {
  for (const n of nos) for (const d of n.jsDoc ?? []) {
    if (!marca(d.getText(), m)) continue;
    const nomes = liberados(d.getText(), m);
    if (!nomes.length) erro('EXCECAO', arquivo, linhaEm(texto, d.pos), `\`@${m}\` não diz o que libera: escreva \`@${m} ${exemplo}: motivo\``);
    for (const nome of nomes) if (!usadas.has(`${d.pos} ${nome}`)) erro('EXCECAO', arquivo, linhaEm(texto, d.pos), `\`@${m}\` libera ${nome}, que ${m === 'impuro' ? 'a função não usa' : 'aqui não se repete'}: tire o nome ou a marca`);
  }
}

/** PURO: a simulação não importa de fora dela nem usa tela, relógio de parede ou sorteio solto. */
function pureza({ arquivo, texto, nos }, erro) {
  const usadas = new Set(), isenta = comNome('impuro', usadas), proprio = declarados(nos);
  const acusa = (n, que, nome = que) => {
    if (isenta(n, nome)) return;
    erro('PURO', arquivo, linhaEm(texto, n.getStart()), `a simulação (web/src/sim) usa ${que}: receba o valor de quem chama ou mova para web/src; se for medição sem efeito no jogo, marque a função com \`@impuro ${nome}: motivo\``);
  };
  for (const n of nos) {
    const modulo = (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) ? n.moduleSpecifier
      : ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword ? n.arguments[0]
        : ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) ? n.argument.literal : null;
    if (modulo && ts.isStringLiteralLike(modulo)) {
      const alvo = path.posix.join(path.posix.dirname(arquivo), modulo.text);
      if (!modulo.text.startsWith('.')) acusa(n, `o pacote ${modulo.text}`, modulo.text);
      else if (!alvo.startsWith('web/src/sim/') && !/^dados\/.+\.json$/.test(alvo)) acusa(n, `${modulo.text}, que é de fora dela`, modulo.text);
    }
    const campo = ts.isPropertyAccessExpression(n) ? n.name.text
      : ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression) ? n.argumentExpression.text : null;
    if (campo && ['Math.random', 'Date.now'].includes(`${n.expression.getText()}.${campo}`)) acusa(n, `${n.expression.getText()}.${campo}`);
    if (ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && ['Math', 'Date'].includes(n.initializer?.getText())) {
      for (const b of n.name.elements) if (['random', 'now'].includes((b.propertyName ?? b.name).getText())) acusa(b, `${n.initializer.getText()}.${(b.propertyName ?? b.name).getText()}`);
    }
    if (n.expression?.getText() === 'Date' && (ts.isCallExpression(n) || (ts.isNewExpression(n) && !n.arguments?.length))) acusa(n, 'a data de agora', 'Date');
    if (!ts.isIdentifier(n) || !DE_FORA.has(n.text)) continue;
    const p = n.parent;
    // Nome de campo, de parâmetro ou de variável própria não é o objeto do navegador.
    if ((p.name === n && !ts.isShorthandPropertyAssignment(p)) || (ts.isQualifiedName(p) && p.right === n)) continue;
    if (p.propertyName === n || proprio(n)) continue;
    acusa(n, n.text);
  }
  sobraNaMarca({ arquivo, texto, nos }, 'impuro', usadas, 'performance', erro);
}

/** COPIA: a conta que já existe em outro lugar (`tools/copias.mjs`), com o dono dela. */
function repetidas(fontes, erro) {
  const usadas = new Map(fontes.map(f => [f, new Set()]));
  for (const { f, n, nome, mensagem } of copias(fontes, (f, n, nome) => comNome('copia', usadas.get(f))(n, nome))) {
    erro('COPIA', f.arquivo, linhaEm(f.texto, n.getStart()), `${mensagem}. Se juntar muda número, imagem ou custo por quadro, marque \`@copia ${nome}: motivo\` na declaração`);
  }
  for (const f of fontes) sobraNaMarca(f, 'copia', usadas.get(f), 'smoothstep', erro);
}

/** As marcas de exceção, com motivo, só onde valem; devolve quantas há de cada e os nomes `@soTeste`. */
function excecoes(fontes, erro) {
  const total = Object.fromEntries(Object.keys(MARCAS).map(m => [m, 0]));
  const soTeste = new Map(); // "arquivo:nome" → linha
  for (const f of fontes) {
    // Onde `@soTeste` vale: na declaração do topo do arquivo e no interruptor.
    const valem = new Set();
    for (const n of f.nos) if (n.jsDoc?.length && (n.parent === f.sf || (ts.isPropertyAssignment(n) && [K.TrueKeyword, K.FalseKeyword].includes(n.initializer.kind)))) valem.add(n.jsDoc.at(-1).pos);
    for (const c of f.comentarios) {
      for (const nome of MARCAS_PROIBIDAS) {
        if (c.texto.startsWith('/**') && marca(c.texto, nome)) erro('EXCECAO', f.arquivo, linhaEm(f.texto, c.pos), `\`@${nome}\` cala o knip sem motivo nem teto: use \`@soTeste motivo\``);
      }
      for (const nome of Object.keys(MARCAS)) {
        if (!c.texto.startsWith('/*') || !marca(c.texto, nome)) continue;
        total[nome]++;
        if (nome === 'soTeste' ? !valem.has(c.pos) : nome === 'impuro' && !f.arquivo.startsWith('web/src/sim/')) {
          erro('EXCECAO', f.arquivo, linhaEm(f.texto, c.pos), `\`@${nome}\` aqui não isenta nada: ${nome === 'soTeste' ? 'ela vale na declaração exportada do arquivo ou no interruptor' : 'fora de web/src/sim tudo é permitido'}`);
        }
        const motivo = c.texto.split(new RegExp(String.raw`@${nome}(?![\w-])`))[1].replace(/\*\/$/, '').replace(/\n\s*\*/g, ' ').replace(nome === 'soTeste' ? '' : /^[\s\w.,/@-]*:/, '').trim();
        if (motivo.split(/\s+/).length < 3) erro('EXCECAO', f.arquivo, linhaEm(f.texto, c.pos), `\`@${nome}\` sem motivo: escreva por que ${MARCAS[nome]} e mesmo assim fica`);
      }
    }
    for (const st of f.sf.statements) {
      if (!st.jsDoc?.length || !marca(st.jsDoc.at(-1).getText(), 'soTeste')) continue;
      const nomes = ts.isVariableStatement(st) ? st.declarationList.declarations.map(d => d.name.getText()) : [st.name?.getText()];
      for (const n of nomes) if (n) soTeste.set(`${f.arquivo}:${n}`, linhaEm(f.texto, st.getStart()));
    }
  }
  return { total, soTeste };
}

/**
 * As regras que só leem texto. `arquivos`: Map caminho → texto (`web/src`, `web/tests`,
 * `web/index.html`, `dados`, `tools`). Devolve os erros e as marcas, para o `morto`.
 */
export function verificar(arquivos, teto = TETO) {
  const erros = [];
  const erro = (regra, arquivo, linha, mensagem) => erros.push({ regra, arquivo, linha, mensagem });
  const abertos = [...arquivos].filter(([f]) => ehTs(f)).map(([f, t]) => abrir(f, t));
  const fontes = abertos.filter(f => f.arquivo.startsWith('web/src/'));
  const comTexto = abertos.filter(f => /^web\/(?:src|tests)\//.test(f.arquivo));
  const existe = rotulos(arquivos.get('web/index.html') ?? '', fontes);
  for (const f of comTexto) {
    comentarioSolto(f, erro);
    botaoCitado(f.arquivo, f.texto, [...juntar(f.comentarios, f.texto), ...juntar(f.glsl, f.texto)], existe, erro);
  }
  for (const [f, texto] of arquivos) {
    if (!/^dados\/.+\.json$/.test(f)) continue;
    const textos = [...texto.matchAll(/"_\w*"\s*:\s*("(?:[^"\\]|\\.)*"|\[[^\]]*\])/g)].map(m => ({ pos: m.index, texto: m[0] }));
    botaoCitado(f, texto, textos, existe, erro);
  }
  chaves(fontes, abertos.filter(f => f.arquivo.startsWith('tools/')), erro);
  for (const f of fontes) if (f.arquivo.startsWith('web/src/sim/')) pureza(f, erro);
  repetidas(fontes, erro);
  const { total, soTeste } = excecoes(fontes, erro);
  for (const m of Object.keys(MARCAS)) {
    if (total[m] === teto[m]) continue;
    erro('TETO', 'tools/codigo.mjs', 1, `${total[m]} exceções \`@${m}\`, teto ${teto[m]}: ${total[m] > teto[m]
      ? 'tire a exceção nova, ou suba o TETO para o diff mostrar' : 'baixe o TETO para o total de agora'}`);
  }
  return { erros, soTeste, total, repetidos: numerosRepetidos(fontes) };
}

/**
 * MORTO: junta as duas voltas do knip (`semLeitor`: nem teste usa; `semJogo`: o jogo
 * não usa) com as marcas `@soTeste`. As listas são de `{ arquivo, linha, nome }`.
 */
export function morto(semLeitor, semJogo, soTeste) {
  const erros = [];
  const erro = (x, mensagem) => erros.push({ regra: 'MORTO', arquivo: x.arquivo, linha: x.linha, mensagem });
  const chave = x => `${x.arquivo}:${x.nome}`;
  const ninguem = new Set(semLeitor.map(chave)), jogoNao = new Set(semJogo.map(chave));
  for (const x of semLeitor) {
    erro(x, x.nome ? `${x.nome} não tem leitor, nem em teste: apague-o (ou tire o \`export\`, se o próprio arquivo o usa)` : 'ninguém importa este arquivo: apague-o');
  }
  for (const x of semJogo) {
    if (ninguem.has(chave(x)) || soTeste.has(chave(x))) continue;
    erro(x, x.nome ? `nada no jogo usa ${x.nome}, só teste: apague-o com o teste dele, faça o teste importar do módulo de origem (reexportação) ou marque \`@soTeste motivo\` na declaração`
      : 'nada no jogo importa este arquivo, só teste ou o build: mova-o para web/tests ou web/build, ou apague-o');
  }
  for (const [c, linha] of soTeste) {
    const [arquivo, nome] = c.split(':');
    if (!jogoNao.has(c)) erro({ arquivo, linha }, `${nome} tem \`@soTeste\`, mas o jogo o usa (ou ele nem é exportado): tire a marca`);
  }
  return erros;
}

/**
 * O próprio arquivo usa o nome fora da declaração dele? A chamada a si mesma não é
 * leitor, então o knip lista tudo o que só o arquivo usa e quem decide é esta conta.
 */
export function usoInterno({ nos, sf }, nome) {
  // Reexportação: o arquivo usa o original que importou, não o nome que reexporta.
  if (nos.some(n => (ts.isImportSpecifier(n) && n.name.text === nome) || (ts.isExportSpecifier(n) && n.name.text === nome && n.parent.parent.moduleSpecifier))) return false;
  // A declaração do topo do arquivo em que ele está.
  const dono = n => {
    let x = n, variavel = null;
    while (x.parent && x.parent !== sf) { if (ts.isVariableDeclaration(x)) variavel = x; x = x.parent; }
    return ts.isVariableStatement(x) && variavel ? variavel : x;
  };
  return nos.some(n => {
    if (!ts.isIdentifier(n) || n.text !== nome || ts.isExportSpecifier(n.parent) || ts.isImportSpecifier(n.parent)) return false;
    // Campo, método, parâmetro ou variável com o mesmo nome não é leitor.
    if ((n.parent.name === n && !ts.isShorthandPropertyAssignment(n.parent)) || n.parent.propertyName === n) return false;
    const d = dono(n);
    return !(d.name && ts.isIdentifier(d.name) && d.name.text === nome);
  });
}

/** Uma volta do knip em `<raiz>/web`; devolve `{ arquivo, linha, nome }` de cada sobra. */
export async function knip(raiz, producao) {
  const bin = path.join(RAIZ, 'web/node_modules/knip/bin/knip.js');
  const args = [bin, '--directory', path.join(raiz, 'web'), '--config', path.join(raiz, 'web/knip.json'),
    '--include', 'files,exports,types', '--reporter', 'json', '--no-config-hints', '--no-progress', ...(producao ? ['--production'] : [])];
  const { codigo, saida, falha } = await new Promise(ok => {
    execFile(process.execPath, args, { cwd: path.join(raiz, 'web'), maxBuffer: 1 << 26 }, (e, saida, falha) => ok({ codigo: e ? e.code : 0, saida, falha }));
  });
  // 0: nada; 1: achou sobras. O resto é o knip que não rodou, e gate calado não é gate verde.
  if (codigo !== 0 && codigo !== 1) throw new Error(`o knip falhou (código ${codigo}): ${falha || saida}`);
  const sobras = [];
  for (const i of JSON.parse(saida).issues) {
    const arquivo = `web/${i.file}`;
    if (i.files?.length) sobras.push({ arquivo, linha: 1, nome: null });
    for (const x of [...(i.exports ?? []), ...(i.types ?? [])]) sobras.push({ arquivo, linha: x.line, nome: x.name });
  }
  const lidos = new Map();
  return sobras.filter(({ arquivo, nome }) => {
    if (!nome) return true;
    if (!lidos.has(arquivo)) lidos.set(arquivo, abrir(arquivo, fs.readFileSync(path.join(raiz, arquivo), 'utf8')));
    return !usoInterno(lidos.get(arquivo), nome);
  });
}

/** O knip não pode ser calado pela configuração: só pela marca, que tem motivo e teto. */
export function configDoKnip(texto, nomes) {
  const erros = [];
  const erro = (arquivo, mensagem) => erros.push({ regra: 'EXCECAO', arquivo, linha: 1, mensagem });
  const proibidas = Object.keys(JSON.parse(texto)).filter(k => /^ignore/.test(k) || ['tags', 'rules', 'exclude', 'include', 'workspaces'].includes(k));
  for (const k of proibidas) erro('web/knip.json', `\`${k}\` cala o knip sem motivo nem teto: use \`@soTeste motivo\` na declaração`);
  // Arquivo de entrada não tem os exports conferidos: só os dois programas do jogo.
  for (const f of JSON.parse(texto).entry ?? []) {
    if (/^(?:\.\/)?src\//.test(f) && !['src/main.ts!', 'src/prefetch_worker.ts!'].includes(f)) erro('web/knip.json', `${f} em \`entry\` deixa de ser conferido: tire-o, ou some-o aqui se é um programa novo do jogo`);
  }
  for (const n of nomes) if (/^knip-suppressions.*\.json$/.test(n)) erro(`web/${n}`, 'lista de exceções do knip: use `@soTeste motivo` na declaração');
  return erros;
}

export function carregar(raiz) {
  const arquivos = new Map();
  const andar = d => {
    if (!fs.existsSync(path.join(raiz, d))) return;
    for (const e of fs.readdirSync(path.join(raiz, d), { withFileTypes: true })) {
      const f = `${d}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'candidates') andar(f); }
      else if (/\.(?:ts|mjs)$/.test(f) || /^dados\/.+\.json$/.test(f)) {
        // O guardião e os testes das ferramentas citam nomes como exemplo.
        if (f !== 'tools/codigo.mjs' && !/^tools\/.*\.test\.mjs$/.test(f)) arquivos.set(f, fs.readFileSync(path.join(raiz, f), 'utf8'));
      }
    }
  };
  for (const d of ['web/src', 'web/tests', 'dados', 'tools']) andar(d);
  arquivos.set('web/index.html', fs.readFileSync(path.join(raiz, 'web/index.html'), 'utf8'));
  return arquivos;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [alvo, qual] = process.argv.slice(2), estranha = process.argv.slice(2).find((x, i) => x.startsWith('-') && (i > 0 || !['--utilitarios', '--divida'].includes(x)));
    if (estranha) throw new Error(`não conheço \`${estranha}\` aí: use --utilitarios ou --divida REGRA, sozinhos`);
    // Num pipe, sair antes de escrever tudo corta a lista.
    const dizer = linhas => new Promise(pronto => { process.stdout.write(`${linhas.join('\n')}\n`, pronto); });
    const raiz = path.resolve(alvo && !alvo.startsWith('--') ? alvo : RAIZ);
    if (alvo === '--utilitarios') {
      const fontes = [...carregar(raiz)].filter(([f]) => /^web\/src\/.*\.ts$/.test(f)).map(([f, t]) => abrir(f, t));
      await dizer([...oferta(fontes), '', 'números compridos em mais de um arquivo (só aviso):', ...numerosRepetidos(fontes).map(({ valor, onde }) => `  ${valor}: ${onde.join(', ')}`)]);
      process.exit(0);
    }
    if (alvo === '--divida') {
      if (!Object.hasOwn(REGRAS, qual ?? '')) throw new Error(`\`--divida\` pede uma regra: ${Object.keys(REGRAS).join(', ')}`);
      const { achados } = medir(carregar(raiz), abrir);
      await dizer(achados.filter(x => x.regra === qual).map(x => `${x.arquivo}:${x.linha} ${x.chave}`));
      process.exit(0);
    }
    const voltas = Promise.all([knip(raiz, false), knip(raiz, true)]);
    voltas.catch(() => {}); // Rejeição tratada no `await`, abaixo; aqui só não derruba antes.
    const arquivos = carregar(raiz);
    const { erros, soTeste, total, repetidos } = verificar(arquivos);
    const padrao = conferir(raiz, arquivos, abrir);
    erros.push(...padrao.erros);
    erros.push(...configDoKnip(fs.readFileSync(path.join(raiz, 'web/knip.json'), 'utf8'), fs.readdirSync(path.join(raiz, 'web'))));
    erros.push(...morto(...await voltas, soTeste));
    for (const e of padrao.avisos) console.warn(`aviso (revert): ${e}`);
    for (const e of erros) console.error(`${e.arquivo}:${e.linha}: [${e.regra}] ${e.mensagem}`);
    console.log(`código: ${erros.length} erro(s); exceções: ${Object.entries(total).map(([m, n]) => `@${m} ${n}`).join(', ')}; aviso: ${repetidos.length} números de hash repetidos (\`--utilitarios\` os lista)`);
    console.log(`padrão de sistema, contra ${padrao.regua}: ${padrao.placar.join(', ')} (\`--divida REGRA\` diz onde)`);
    process.exitCode = erros.length ? 1 : 0;
  } catch (e) {
    console.error(`código: não foi possível verificar: ${e.message}`);
    process.exitCode = 1;
  }
}
