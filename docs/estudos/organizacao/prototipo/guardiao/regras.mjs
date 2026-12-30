// As regras do padrão de sistema que o guardião cobra. Só leem texto e árvore: sem git, sem disco.
// No repositório vira parte de `tools/codigo.mjs`; aqui importa dele.
import path from 'node:path';
import { createRequire } from 'node:module';
const RAIZ = process.env.GALAPAGO ?? '/home/user/Projeto-Galapago/';
const { abrir } = await import(`${RAIZ}tools/codigo.mjs`);
const ts = createRequire(`${RAIZ}web/package.json`)('typescript');
const K = ts.SyntaxKind;

/** Quantos arquivos do jogo um arquivo importa antes de virar um centro. Hoje seis passam: main 202, mundo_chunks 58… */
const LEQUE = 30;
const MAIN = 'web/src/main.ts', SISTEMAS = 'web/src/sistemas/', LISTA = `${SISTEMAS}lista.ts`;
const GANCHOS = ['aquecer', 'rebase', 'troca', 'mudou', 'tela', 'gravar'];
const MUTAM = new Set(['set', 'add', 'delete', 'clear', 'push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copy']);
const GLOBAIS = new Set(['window', 'globalThis', 'self', 'top', 'parent']);

/** O que cada regra que tem dívida herdada mede e o que fazer. A dívida só desce (`divida.mjs`). */
export const REGRAS = {
  CENTRAL: 'o main.ts só monta e percorre a lista: ponha o estado, a função ou o campo no arquivo de ligação do sistema dono (web/src/sistemas/<nome>.ts)',
  ESTADO: 'estado novo não mora solto no topo de um arquivo: feche-o na fábrica do sistema dono; se é só memória de conta, guarde-a num `const` com `Map` ou `WeakMap`',
  DONO: 'só o arquivo dono muda o seu estado: exporte dele uma função que faça a mudança e chame-a daqui',
  GLOBAL: 'o objeto da janela do navegador não é caminho entre sistemas: receba o valor pela fábrica ou peça ao dono',
  LEQUE: `arquivo que importa mais de ${LEQUE} do jogo vira um segundo main.ts: leve parte dele ao sistema dono, ou receba o que falta por parâmetro`,
  CICLO: 'esta importação fecha um círculo entre arquivos: leve o que os dois usam para um terceiro arquivo, ou receba a função por parâmetro',
  ESPECIE: 'o sistema não pergunta o nome do bicho: leia um campo do dado (`voa`, `da_agua`) ou chame a peça da tabela por código',
  TESTE: 'nome de teste diz o comportamento, não o lote: tire o código do começo do título ou do nome do arquivo (o git guarda o lote)',
  TEXTO: 'o teste lê o texto do código em vez de exercitar o comportamento: importe a função e chame-a; se ela é privada do main.ts, leve-a ao sistema dono',
};

const capa = e => { while (ts.isAsExpression(e) || ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e) || ts.isTypeAssertionExpression(e)) e = e.expression; return e; };
/** `a.b[c].d` → o nome `a` e o primeiro campo. */
function raiz(e) {
  let campo = null;
  for (e = capa(e); ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e); e = capa(e.expression)) campo = ts.isPropertyAccessExpression(e) ? e.name.text : '[]';
  return ts.isIdentifier(e) ? { nome: e, campo } : null;
}
/** Os lugares onde o código muda um campo de algo: `=`, `+=`, `++`, `delete`, `Object.assign` e, com `metodos`, `.set()`, `.push()`… */
function* escritas(nos, metodos) {
  for (const n of nos) {
    let alvo = null;
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= K.FirstAssignment && n.operatorToken.kind <= K.LastAssignment) alvo = n.left;
    else if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && [K.PlusPlusToken, K.MinusMinusToken].includes(n.operator)) alvo = n.operand;
    else if (ts.isDeleteExpression(n)) alvo = n.expression;
    else if (ts.isCallExpression(n) && n.expression.getText() === 'Object.assign' && n.arguments[0]) alvo = n.arguments[0];
    else if (metodos && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && MUTAM.has(n.expression.name.text)) alvo = n.expression.expression;
    const r = alvo && raiz(alvo);
    if (r && (r.campo || !ts.isIdentifier(capa(alvo)) || ts.isCallExpression(n))) yield { n, ...r };
  }
}
/** `{ value: 0 }`, ou um punhado deles: é a entrada de um shader, que nasce solta em todo o projeto. */
const uniformes = o => o.properties.length > 0 && o.properties.every(p => p.name?.getText() === 'value' || (ts.isPropertyAssignment(p) && ts.isObjectLiteralExpression(capa(p.initializer)) && capa(p.initializer).properties.some(q => q.name?.getText() === 'value')));
const nomesDe = b => ts.isIdentifier(b) ? [b] : b.elements.flatMap(e => e.name ? nomesDe(e.name) : []);
const escopo = n => { let x = n.parent; while (!(ts.isFunctionLike(x) || ts.isBlock(x) || ts.isForStatement(x) || ts.isForOfStatement(x) || ts.isForInStatement(x) || ts.isCatchClause(x) || ts.isSourceFile(x))) x = x.parent; return x; };
/** Os nomes importados de arquivos do jogo, e a pergunta "este identificador é ele, e não um local com o mesmo nome?". */
function importados({ sf, nos }) {
  const nomes = new Map();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause || !st.moduleSpecifier.text.startsWith('.')) continue;
    const { name, namedBindings: b } = st.importClause, de = st.moduleSpecifier.text;
    if (name) nomes.set(name.text, { de, nome: name.text });
    if (b && ts.isNamespaceImport(b)) nomes.set(b.name.text, { de, nome: '*' });
    else for (const e of b?.elements ?? []) nomes.set(e.name.text, { de, nome: (e.propertyName ?? e.name).text });
  }
  const locais = [], apelidos = [];
  for (const n of nos) {
    if (!(ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n)) || !ts.isIdentifier(n.name)) continue;
    if (nomes.has(n.name.text)) locais.push([n.name.text, escopo(n)]);
    // `const o = OTIM;` é o mesmo objeto com outro nome.
    const v = n.initializer && capa(n.initializer);
    if (v && ts.isVariableDeclaration(n) && ts.isIdentifier(v) && nomes.has(v.text)) apelidos.push([n.name.text, escopo(n), nomes.get(v.text)]);
  }
  const dentro = (id, e) => id.pos >= e.pos && id.end <= e.end;
  return id => apelidos.find(([t, e]) => t === id.text && dentro(id, e))?.[2]
    ?? (locais.some(([t, e]) => t === id.text && dentro(id, e)) ? null : nomes.get(id.text));
}
/** As importações: arquivo de destino e se é só de tipo. */
function importacoes({ arquivo, sf, nos }) {
  const saida = [];
  for (const n of nos) {
    let m = null, tipo = false;
    if (ts.isImportDeclaration(n)) {
      const c = n.importClause, b = c?.namedBindings;
      m = n.moduleSpecifier; tipo = !!c && (c.isTypeOnly || (!c.name && !!b && ts.isNamedImports(b) && b.elements.length > 0 && b.elements.every(e => e.isTypeOnly)));
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier) { m = n.moduleSpecifier; tipo = n.isTypeOnly; }
    else if (ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword) m = n.arguments[0];
    if (!m || !ts.isStringLiteralLike(m) || !m.text.startsWith('.')) continue;
    const alvo = path.posix.join(path.posix.dirname(arquivo), m.text.replace(/\?.*/, ''));
    saida.push({ alvo: /\.\w+$/.test(alvo) ? alvo : `${alvo}.ts`, tipo, linha: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1 });
  }
  return saida;
}

const CODIGO = String.raw`(?:[A-Z]{1,4}\d+[a-z]?\d?(?:\.[A-Z]?\d+[a-z]?)?|[A-Z]{2,4}-[A-Z]?\d+)`;
const ROTULO = new RegExp(String.raw`^\s*(?:(?:[Ll]ote|[Ii]tem)\s+\w+|${CODIGO})(?:(?:\s*[/+,e]\s*|–|-)${CODIGO})*(?:\s+\([^)]*\)|\s+(?:etapa|passo|parte|item|§)\s*[\w.]+)?\s*(?::|—|–)`, 'u');
/** T3 é a copa e F1/F2 são modelos: nome de coisa do jogo, não de lote. */
const NAO_E_LOTE = /^\s*(?:T3|F[12])\b/, NOME_LOTE = /(?:^|_)(?!t3(?=[_.])|f[12](?=[_.]))[a-z]{1,3}\d+[a-z]?\d*(?=[_.])/;

/** Os nomes de bicho, das chaves `especies` dos dados: a lista cresce sozinha com o bicho novo. */
export function vocabulario(arquivos) {
  const nomes = new Set();
  for (const f of ['microfauna', 'cenario_vivo']) for (const k of Object.keys(JSON.parse(arquivos.get(`dados/${f}.json`) ?? '{}').especies ?? {})) if (k[0] !== '_') nomes.add(k);
  return nomes;
}

/** Tudo o que se tira de UM arquivo: guardado por conteúdo, para o commit de comparação só abrir o que mudou. */
export function doArquivo(arquivo, texto, bichos) {
  const f = abrir(arquivo, texto), { sf, nos } = f, achados = [];
  const linha = n => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const achar = (regra, n, chave) => achados.push({ regra, arquivo, linha: linha(n), chave });
  // Na simulação o `let` solto é quase todo memória de conta por semente, e a pureza já é cobrada lá.
  const noJogo = arquivo.startsWith('web/src/'), casco = noJogo && arquivo !== MAIN && !arquivo.startsWith('web/src/sim/');
  if (noJogo) {
    for (const st of sf.statements) {
      if (arquivo === MAIN) {
        if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
          for (const n of nomesDe(d.name)) achar('CENTRAL', n, n.text);
          // Campo de objeto do topo é estado ou adaptador do mesmo jeito: `const estado = { a, b }` conta 3.
          const o = d.initializer && capa(d.initializer);
          if (o && ts.isObjectLiteralExpression(o)) for (const p of o.properties) achar('CENTRAL', p, `${d.name.getText()}.${p.name?.getText() ?? '…'}`);
        } else if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) achar('CENTRAL', st, st.name?.text ?? '(sem nome)');
        else if (!ts.isImportDeclaration(st) && !ts.isInterfaceDeclaration(st) && !ts.isTypeAliasDeclaration(st)) achar('CENTRAL', st, `instrução solta: ${st.getText().slice(0, 40).replace(/\s+/g, ' ')}`);
      } else if (casco && ts.isVariableStatement(st) && st.declarationList.flags & ts.NodeFlags.Let) for (const d of st.declarationList.declarations) for (const n of nomesDe(d.name)) achar('ESTADO', n, n.text);
    }
    if (casco) {
      // `const estado = { v: 0 }` com um campo trocado no próprio arquivo é o mesmo `let`, com outra roupa. (`_x` é rascunho de conta.)
      const trocados = new Set([...escritas(nos, false)].map(e => e.nome.text));
      for (const st of sf.statements) if (ts.isVariableStatement(st) && !(st.declarationList.flags & ts.NodeFlags.Let)) for (const d of st.declarationList.declarations) {
        if (d.initializer && ts.isObjectLiteralExpression(capa(d.initializer)) && trocados.has(d.name.getText()) && !/^_/.test(d.name.getText()) && !uniformes(capa(d.initializer))) achar('ESTADO', d, d.name.getText());
      }
    }
    const veioDe = importados(f);
    for (const { n, nome, campo } of escritas(nos, false)) {
      const de = veioDe(nome);
      if (de) achar('DONO', n, `${de.nome === '*' ? nome.text : de.nome}${campo ? `.${campo}` : ''}`);
      else if (GLOBAIS.has(nome.text) && !/^on[a-z]+$|^location$/.test(campo ?? '')) achar('GLOBAL', n, `${nome.text}.${campo ?? '…'}`);
    }
    for (const n of nos) {
      if (!ts.isStringLiteralLike(n) || !bichos.has(n.text)) continue;
      const p = n.parent;
      if ((ts.isBinaryExpression(p) && [K.EqualsEqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsToken].includes(p.operatorToken.kind)) || ts.isCaseClause(p)
        || (ts.isArrayLiteralExpression(p) && ts.isPropertyAccessExpression(p.parent) && p.parent.name.text === 'includes')
        // O nome guardado numa constante ou num `Set` é a mesma pergunta adiada.
        || (ts.isVariableDeclaration(p) && /^[A-Z][A-Z0-9_]*$/.test(p.name.getText())) || (ts.isArrayLiteralExpression(p) && ts.isNewExpression(p.parent))) achar('ESPECIE', n, n.text);
    }
  } else if (/^web\/tests\/.*\.ts$/.test(arquivo)) {
    if (/\.test\.ts$/.test(arquivo) && NOME_LOTE.test(path.posix.basename(arquivo))) achados.push({ regra: 'TESTE', arquivo, linha: 1, chave: 'nome do arquivo' });
    for (const n of nos) {
      if (ts.isCallExpression(n) && /^(?:describe|it|test)\b/.test(n.expression.getText()) && n.arguments.length > 1) {
        const t = capa(n.arguments[0]), titulo = ts.isStringLiteralLike(t) ? t.text : ts.isTemplateExpression(t) ? t.head.text : '';
        if (ROTULO.test(titulo) && !NAO_E_LOTE.test(titulo)) achar('TESTE', n, titulo.slice(0, 60));
      }
    }
    // Cada caminho para o código do jogo num teste que lê arquivo; `?raw` conta mesmo na importação.
    if (/readFileSync|readFile\(|\?raw|import\.meta\.glob/.test(texto)) for (const n of nos) {
      const junta = ts.isStringLiteralLike(n) && n.text === 'src' && ts.isCallExpression(n.parent) && /(?:^|\.)(?:join|resolve)$/.test(n.parent.expression.getText());
      if (!junta && (!(ts.isStringLiteralLike(n) || n.kind === K.TemplateHead) || !/(?:^|\/)src\/(?:[\w/*.]*\.ts(?:\?raw)?)?$/.test(n.text))) continue;
      const p = n.parent, importa = ts.isImportDeclaration(p) || (ts.isCallExpression(p) && /^(?:import$|vi\.)/.test(p.expression.getText()));
      if (!importa || n.text.endsWith('?raw')) achar('TEXTO', n, `${path.posix.basename(arquivo)} lê ${n.text}`);
    }
  }
  return { achados, liga: noJogo ? importacoes(f) : [], f: arquivo.startsWith(SISTEMAS) ? f : null };
}

/** As importações de valor entre arquivos do mesmo círculo (componentes fortes, Tarjan). */
export function ciclos(lidos) {
  const vai = new Map([...lidos].map(([a, l]) => [a, l.liga.filter(x => !x.tipo && lidos.has(x.alvo))]));
  const num = new Map(), baixo = new Map(), pilha = [], grupo = new Map();
  const visita = u => {
    num.set(u, num.size); baixo.set(u, num.get(u)); pilha.push(u);
    for (const { alvo } of vai.get(u)) {
      if (!num.has(alvo)) visita(alvo);
      if (!grupo.has(alvo)) baixo.set(u, Math.min(baixo.get(u), baixo.get(alvo)));
    }
    if (baixo.get(u) === num.get(u)) for (let w; w !== u;) grupo.set(w = pilha.pop(), u);
  };
  for (const u of vai.keys()) if (!num.has(u)) visita(u);
  const saida = [], vistos = new Set();
  for (const [a, xs] of vai) for (const x of xs) {
    if (grupo.get(a) !== grupo.get(x.alvo) || vistos.has(`${a}>${x.alvo}`)) continue;
    vistos.add(`${a}>${x.alvo}`);
    saida.push({ regra: 'CICLO', arquivo: a, linha: x.linha, chave: x.alvo.replace('web/src/', '') });
  }
  return saida;
}

/** SISTEMA: vale inteira desde o primeiro arquivo da pasta; não tem dívida. */
function sistemas(lidos, textos, erro) {
  for (const [arquivo, { f, liga }] of lidos) {
    if (!f) {
      for (const x of liga) if (arquivo !== MAIN && !x.tipo && x.alvo.startsWith(SISTEMAS)) erro(arquivo, x.linha, `só o main.ts e a lista importam sistema por valor: este arquivo serve de ponte para ${x.alvo.split('/').pop()}. Receba o sistema por parâmetro ou use \`import type\``);
      continue;
    }
    const linha = n => f.sf.getLineAndCharacterOfPosition(n.getStart(f.sf)).line + 1;
    if (arquivo === LISTA) {
      // A lista só cria e ordena: sem isto ela vira o main.ts novo.
      for (const x of liga) if (!x.tipo && !x.alvo.startsWith(SISTEMAS)) erro(arquivo, x.linha, `a lista só importa sistemas, e este é ${x.alvo.replace('web/src/', '')}: a ligação dele fica no arquivo do sistema`);
      for (const n of f.nos) if (ts.isIfStatement(n) || ts.isSwitchStatement(n) || (ts.isVariableDeclarationList(n) && n.flags & ts.NodeFlags.Let)) erro(arquivo, linha(n), 'a lista só cria e ordena: a condição e o estado ficam no sistema, que decide o que fazer no próprio passo');
      continue;
    }
    for (const x of liga) if (!x.tipo && x.alvo.startsWith(SISTEMAS)) erro(arquivo, x.linha, `importa ${x.alvo.split('/').pop()} por valor: um sistema recebe o outro pela fábrica. Aqui só cabe \`import type\``);
    for (const st of f.sf.statements) {
      if (!ts.isVariableStatement(st)) continue;
      for (const d of st.declarationList.declarations) {
        const v = d.initializer && capa(d.initializer), txt = d.initializer?.getText() ?? '';
        const fixo = v && !(st.declarationList.flags & ts.NodeFlags.Let) && (ts.isArrowFunction(v) || ts.isFunctionExpression(v) || ts.isStringLiteralLike(v) || ts.isTemplateExpression(v) || ts.isNumericLiteral(v)
          || ts.isPrefixUnaryExpression(v) || ts.isBinaryExpression(v) || ts.isPropertyAccessExpression(v) || ts.isIdentifier(v) || [K.TrueKeyword, K.FalseKeyword].includes(v.kind) || /\bas const\b/.test(txt.slice(v.getText().length)) || /^(?:Readonly|readonly)/.test(d.type?.getText() ?? ''));
        if (!fixo) erro(arquivo, linha(d), `${d.name.getText()} é estado no topo do arquivo: mova-o para dentro da fábrica, para cada partida ter o seu; se é tabela fixa, escreva \`as const\``);
      }
    }
    for (const n of f.nos) {
      if (!ts.isFunctionDeclaration(n) || n.parent !== f.sf || !/^criar[A-Z]/.test(n.name?.text ?? '')) continue;
      const jogo = n.parameters[0], nomes = jogo ? nomesDe(jogo.name).map(x => x.text) : [];
      // `const { agua } = jogo` e `const a = jogo.agua` são o jogo com outro nome.
      for (const d of f.nos) if (ts.isVariableDeclaration(d) && d.initializer && d.pos >= n.pos && d.end <= n.end) { const v = capa(d.initializer), de = ts.isIdentifier(v) ? v : ts.isPropertyAccessExpression(v) ? raiz(v)?.nome : null; if (de && nomes.includes(de.text)) nomes.push(...nomesDe(d.name).map(x => x.text)); }
      for (const e of escritas(f.nos, true)) if (e.campo && nomes.includes(e.nome.text) && e.n.pos >= n.pos && e.n.end <= n.end) erro(arquivo, linha(e.n), `escreve em ${e.nome.text}.${e.campo}, que é de outro sistema: peça a mudança por um método do dono`);
    }
    // Momento que ninguém chama: o compilador aceita, e o sistema nasce sem andar.
    for (const n of f.nos) {
      if (!ts.isReturnStatement(n) || !n.expression || !ts.isObjectLiteralExpression(capa(n.expression))) continue;
      const fab = n.parent?.parent;
      if (!fab || !ts.isFunctionDeclaration(fab) || fab.parent !== f.sf || !/^criar[A-Z]/.test(fab.name?.text ?? '')) continue;
      const nome = fab.name.text[5].toLowerCase() + fab.name.text.slice(6);
      for (const p of capa(n.expression).properties) {
        const m = p.name?.getText();
        if (!m || m === 'nome' || GANCHOS.includes(m) || [...textos].some(([a, t]) => a !== arquivo && a.startsWith('web/src/') && new RegExp(String.raw`\b${nome}\??\.${m}\b`).test(t))) continue;
        erro(arquivo, linha(p), `ninguém chama ${nome}.${m}: ponha a linha dele em QUADRO (web/src/sistemas/lista.ts) ou apague-o`);
      }
    }
    for (const n of f.nos) {
      if (!ts.isPropertyAssignment(n) || !GANCHOS.includes(n.name.getText()) || !ts.isStringLiteralLike(n.initializer)) continue;
      const t = n.initializer.text.trim();
      if (t.split(/\s+/).length < 3 || /\b(?:TODO|depois|pendente|fazer)\b/i.test(t)) erro(arquivo, linha(n), `o gancho \`${n.name.getText()}\` não diz por que não existe: escreva o motivo ("nada vai ao save") ou a função`);
    }
  }
}

/** As linhas de código do main.ts: sem comentário nem linha em branco, para ninguém apagar explicação por causa do teto. */
export function linhasDeCodigo(texto) {
  const f = abrir(MAIN, texto);
  let limpo = texto;
  for (const c of [...f.comentarios].reverse()) limpo = limpo.slice(0, c.pos) + c.texto.replace(/[^\n]/g, '') + limpo.slice(c.fim);
  return limpo.split('\n').filter(l => l.trim()).length;
}

const memo = new Map();
/** Lê `arquivos` (Map caminho → texto); devolve os achados com dívida e os erros sem ela. */
export function medir(arquivos) {
  const bichos = vocabulario(arquivos), sal = [...bichos].join(), lidos = new Map(), erros = [];
  for (const [a, t] of arquivos) {
    if (!/^web\/(?:src|tests)\/.*\.ts$/.test(a)) continue;
    const c = `${a}\0${sal}\0${t}`;
    if (!memo.has(c)) memo.set(c, doArquivo(a, t, bichos));
    lidos.set(a, memo.get(c));
  }
  sistemas(lidos, arquivos, (arquivo, linha, mensagem) => erros.push({ regra: 'SISTEMA', arquivo, linha, mensagem }));
  const jogo = new Map([...lidos].filter(([a]) => a.startsWith('web/src/')));
  const achados = [...[...lidos.values()].flatMap(l => l.achados), ...ciclos(jogo)], ligas = new Set();
  for (const [a, l] of jogo) {
    const alvos = new Map(l.liga.filter(x => !x.tipo).map(x => [x.alvo, x.linha]));
    for (const x of alvos.keys()) ligas.add(`${a}>${x.replace('web/src/', '')}`);
    for (const [alvo, linha] of [...alvos].slice(LEQUE)) achados.push({ regra: 'LEQUE', arquivo: a, linha, chave: `${a.replace('web/src/', '')} > ${alvo.replace('web/src/', '')}` });
  }
  return { achados, erros, ligas };
}
