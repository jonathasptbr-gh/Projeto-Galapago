// O padrão de sistema (docs/guias/sistema.md) que dá para cobrar. Usado pelo guardião do código (`tools/codigo.mjs`).
// Duas partes: a dívida herdada, que só desce (`tools/divida.mjs`), e a pasta `web/src/sistemas/`, que vale inteira.
import path from 'node:path';
import { createRequire } from 'node:module';
import { arvore, comparar, licencas, mensagens, raizDoLote, reverts, tortas, ultimaEstavel } from './divida.mjs';

const ts = createRequire(new URL('../web/package.json', import.meta.url))('typescript');
const K = ts.SyntaxKind;

const MAIN = 'web/src/main.ts', SISTEMAS = 'web/src/sistemas/', LISTA = `${SISTEMAS}lista.ts`, TIPOS = `${SISTEMAS}tipos.ts`;
/** De onde a lista tira o número da fase (`fase(F.x)`), além dos sistemas. */
const FASES = 'web/src/registro_desempenho.ts';
/** Quantos arquivos do jogo um arquivo importa antes de virar um centro. */
const LEQUE = 30;
/** O teto do main.ts em linhas de código e a folga abaixo dele. Escrito à mão porque a régua que anda, com folga, o deixaria crescer um pouco por lote. */
export const CENTRAL_LINHAS = 3080;
const FOLGA = 150;
/** O que o avisador chama em todos os sistemas: a lista não os cita pelo nome. */
const AVISOS = new Set(['mudou', 'preparar', 'rebase', 'aquecer', 'tela', 'save']);
/** As partes de `jogo` que têm dono: só o arquivo dele escreve nelas. Parte nova ganha a sua linha na sessão que a migra. */
const DONO_DA_PARTE = { 'janela.agua': 'agua.ts', 'janela.fogo': 'fogo.ts', 'janela.mundo': 'chao.ts' };
/**
 * MUNDO: as contas por ponto (altura, inclinação, leito, lâmina, borda da água) que dão só um pedaço da resposta: a uma falta
 * a cratera, a outra a água da grade, a ponte ou a laje que está na cena. A que o jogo não desmente (serra, clareira,
 * turbidez) não entra: qualquer um a importa. Quem embrulha uma delas fora da simulação entra também, com o nome do embrulho.
 */
export const CONTAS_DO_CHAO = {
  'web/src/mundo_chunks.ts': ['alturaDoLeito', 'alturaDoPonto'],
  'web/src/sim/niveis.ts': ['alturaEm', 'chaoDaCelula', 'inclinacaoEm', 'normalDoVertice', 'normalEm'],
  'web/src/sim/mapa/altura_jogo.ts': ['alturaChao', 'alturaChaoGrampeada', 'alturaJogoEm', 'campoDoJogo', 'chaoMedioDaCelula', 'inclinacaoJogoEm'],
  'web/src/sim/mapa/relevo.ts': ['BASE_DAS_FORMAS', 'LONGE_DO_RELEVO', 'aguaComBordaEm', 'aguaFixaEm', 'alturaProcedural', 'baseJogo', 'beiraDoAltoDoRelevo', 'distanciaDaAguaDoRelevo', 'hidroDoRelevo', 'margemVivaDoRelevo', 'tetoAguaFixaEm'],
  'web/src/sim/mapa/relevo_formas.ts': ['chaoComFormas'],
  'web/src/sim/mapa/hidrografia.ts': ['aguaEm', 'aguaPertoEm', 'beiraDoAltoEm', 'distanciaDaAguaEm', 'foraDaAguaEm', 'hidroEm', 'margemVivaEm', 'ondaAltaEm', 'tetoNivelAguaEm'],
  'web/src/sim/mapa/habitat.ts': ['aguaDaCelula'],
  'web/src/sim/mapa/grupo_pedras.ts': ['aguaDaPedra'],
  'web/src/sim/mapa/estatico_janela.ts': ['alturaVisivel', 'alturaVisivelPeloTeto'],
  'web/src/sim/mapa/lajes_montanha.ts': ['alturaDaLajeEm', 'lajeSob', 'naLajeDaMontanha'],
};
const DONO_DO_CHAO = `${SISTEMAS}chao.ts`;
/** TELA: quem fala com a página do navegador. O sistema que nascer para a tela, o save ou a medição ganha a sua linha aqui. */
const DONOS_DA_PAGINA = new Set([`${SISTEMAS}entrada.ts`]);
export const DA_PAGINA = new Set(['window', 'document', 'globalThis', 'self', 'top', 'parent', 'navigator', 'screen', 'visualViewport', 'localStorage', 'sessionStorage', 'indexedDB', 'location', 'history',
  'innerWidth', 'innerHeight', 'outerWidth', 'outerHeight', 'scrollX', 'scrollY', 'devicePixelRatio', 'matchMedia', 'getComputedStyle', 'addEventListener', 'removeEventListener', 'requestAnimationFrame', 'requestIdleCallback', 'alert', 'ResizeObserver', 'IntersectionObserver', 'MutationObserver']);
/** O mesmo, alcançado por um objeto que veio de fora (`jogo.pipeline.renderer.domElement`). */
export const MEMBRO_DA_PAGINA = new Set(['domElement', 'ownerDocument', 'addEventListener', 'removeEventListener', 'clientWidth', 'clientHeight', 'offsetWidth', 'offsetHeight', 'getBoundingClientRect', 'querySelector', 'querySelectorAll', 'closest']);
/** Os avisos do three.js têm o mesmo método e não são da página. */
const EVENTOS_DO_THREE = new Set(['added', 'removed', 'childadded', 'childremoved', 'dispose']);
const MUTAM = new Set(['set', 'add', 'delete', 'clear', 'push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copy']);
const JANELA_DO_NAVEGADOR = new Set(['window', 'globalThis', 'self', 'top', 'parent']);
/** Onde moram os nomes de bicho nos dados (`especies` dos outros arquivos são plantas). */
const DADOS_DE_BICHO = {
  'dados/microfauna.json': d => Object.keys(d.especies), 'dados/cenario_vivo.json': d => Object.keys(d.especies),
};

/** TELA só vale na pasta dos sistemas, e por isso não tem dívida. */
const TELA = 'só a entrada fala com a página do navegador: o gesto e a tecla chegam prontos por ela, o tamanho e o MODO pelo momento `tela`, o relógio por `q.agora`, e o botão de ⚙ se pede por `testes`; o que se guarda passa por web/src/armazenamento.ts';
/** As regras com dívida herdada e o que fazer em cada uma. */
export const REGRAS = {
  CENTRAL: 'o main.ts só monta e percorre a lista: leve o estado, a função ou o campo ao arquivo de ligação do sistema dono (enquanto a pasta web/src/sistemas/ não existe, a um arquivo próprio em web/src/, fechado numa fábrica)',
  ESTADO: 'estado não mora solto no topo de um arquivo nem na janela do navegador: feche-o na fábrica do sistema dono; se é só memória de conta, guarde-a num `const` com `Map` ou `WeakMap`',
  DONO: 'só o arquivo dono muda o seu estado: exporte dele uma função que faça a mudança e chame-a daqui',
  CICLO: 'esta importação fecha um círculo entre arquivos: leve o que os dois usam para um terceiro arquivo, ou receba a função por parâmetro',
  LEQUE: `importa mais de ${LEQUE} arquivos do jogo e vira um segundo main.ts: leve parte dele ao sistema dono, ou receba o que falta por parâmetro`,
  MUNDO: 'esta conta é só um pedaço da resposta (falta a cratera, a água da grade, a ponte ou a laje): pergunte a `jogo.chao`, e, se falta a pergunta, ela nasce em web/src/sistemas/chao.ts, o único que importa a conta. Se você só quer outra coisa do arquivo, importe-a pelo nome',
  ESPECIE: 'o sistema não pergunta o nome do bicho: leia um campo do dado (`voa`, `da_agua`) ou chame a peça da tabela por código',
  TESTE: 'nome de teste diz o comportamento, não o lote: tire o código do título ou do nome do arquivo (o git guarda o lote)',
};

const capa = e => {
  while (ts.isAsExpression(e) || ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e) || ts.isTypeAssertionExpression(e)) e = e.expression;
  return e;
};
/** `lista.find(…)` devolve uma peça da lista; `lista.forEach(c => …)` entrega cada uma. */
const PEGAM = new Set(['find', 'findLast', 'at', 'get', 'values', 'entries']), COPIAM = new Set(['filter', 'slice', 'concat', 'toSorted', 'toReversed']), ENTREGAM = new Set(['forEach', 'map', 'flatMap', 'filter', 'some', 'every', 'find', 'findLast', 'findIndex']);
const metodoDe = n => (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : null);
/** `a.b[c].d` → o nome `a`, os campos (`b`, `[]`, `d`) e o primeiro deles. */
function raiz(e) {
  const campos = [];
  for (e = capa(e); ; e = capa(e.expression)) {
    if (ts.isPropertyAccessExpression(e)) campos.unshift(e.name.text);
    else if (ts.isElementAccessExpression(e)) campos.unshift('[]');
    else if (PEGAM.has(metodoDe(e))) { campos.unshift('[]'); e = e.expression; }
    else break;
  }
  return ts.isIdentifier(e) ? { nome: e, campos, campo: campos[0] ?? null } : null;
}
/** A lista copiada é outra, mas as peças são as mesmas. */
const semCopia = e => { while (COPIAM.has(metodoDe(e = capa(e)))) e = e.expression.expression; return e; };
/** Os valores possíveis: os dois lados de `a ?? b` e do ternário, e o direito de `a && b`. */
function fontes(e) {
  e = capa(e);
  if (ts.isConditionalExpression(e)) return [...fontes(e.whenTrue), ...fontes(e.whenFalse)];
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.AmpersandAmpersandToken) return fontes(e.right);
  if (ts.isBinaryExpression(e) && [K.QuestionQuestionToken, K.BarBarToken].includes(e.operatorToken.kind)) return [...fontes(e.left), ...fontes(e.right)];
  return [e];
}
/** A lista que o `forEach` percorre, visto do parâmetro que recebe cada peça. */
function percorrida(n) {
  const c = n.parent.parent;
  return n.parent.parameters[0] === n && c && ENTREGAM.has(metodoDe(c)) && c.arguments[0] === n.parent ? semCopia(c.expression.expression) : null;
}
/** Onde o código muda um campo de algo: `=`, `+=`, `++`, `delete`, `Object.assign` e, com `metodos`, `.set()`, `.push()`… */
function* escritas(nos, metodos) {
  for (const n of nos) {
    let alvo = null, chamada = false;
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= K.FirstAssignment && n.operatorToken.kind <= K.LastAssignment) alvo = n.left;
    else if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && [K.PlusPlusToken, K.MinusMinusToken].includes(n.operator)) alvo = n.operand;
    else if (ts.isDeleteExpression(n)) alvo = n.expression;
    else if (ts.isCallExpression(n)) {
      chamada = true;
      if (/^Object\.(?:assign|definePropert(?:y|ies))$/.test(n.expression.getText())) alvo = n.arguments[0];
      // Pôr e tirar da cena é o uso normal dela, que não é de um sistema só.
      else if (metodos && ts.isPropertyAccessExpression(n.expression) && MUTAM.has(n.expression.name.text) && !/(?:^|\.)(?:cena|palco)$/.test(n.expression.expression.getText())) alvo = n.expression.expression;
    }
    const r = alvo && raiz(alvo);
    if (r && (r.campo || chamada)) yield { n, ...r };
  }
}

const abreEscopo = n => ts.isFunctionLike(n) || ts.isBlock(n) || ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)
  || ts.isCatchClause(n) || ts.isSourceFile(n);
const nomesDe = b => ts.isIdentifier(b) ? [b] : b.elements.flatMap(e => e.name ? nomesDe(e.name) : []);
/** Os nomes de `{ a, b: { c } }` com o caminho de cada um; num `…resto` ou numa lista, o do todo. */
const caminhosDe = (b, caminho) => ts.isIdentifier(b) ? [{ nome: b.text, caminho }]
  : b.elements.flatMap(e => e.name ? caminhosDe(e.name, ts.isObjectBindingPattern(b) && !e.dotDotDotToken ? [...caminho, (e.propertyName ?? e.name).getText()] : caminho) : []);
/**
 * De onde veio um nome, também por apelido (`const o = OTIM`, `const { agua } = jogo`, `for (const c of jogo.corpos)`).
 * `semente`: nome solto → origem; `marcados`: nó da declaração ou do parâmetro → origem. Nome local que não veio de lá dá `null`.
 * A origem traz em `caminho` os campos percorridos até ali (`const { agua } = jogo.janela` → `janela`, `agua`).
 */
function origens(nos, semente, marcados = new Map()) {
  const locais = new Map(); // nome → [{ escopo, origem }]
  const ver = id => {
    const cabem = (locais.get(id.text) ?? []).filter(({ escopo: e }) => id.pos >= e.pos && id.end <= e.end);
    // O de dentro ganha: escopos que contêm o mesmo nome estão um dentro do outro.
    return cabem.length ? cabem.reduce((a, b) => (b.escopo.pos >= a.escopo.pos ? b : a)).origem : semente(id.text);
  };
  for (const n of nos) {
    if (!(ts.isParameter(n) || ts.isVariableDeclaration(n))) continue;
    const valor = ts.isParameter(n) ? percorrida(n) : n.initializer ?? (ts.isForOfStatement(n.parent.parent) ? semCopia(n.parent.parent.expression) : null);
    const r = valor && fontes(valor).map(raiz).find(x => x && ver(x.nome)), origem = marcados.get(n) ?? (r ? ver(r.nome) : null), ate = [...(origem?.caminho ?? []), ...(r ? r.campos : [])];
    let escopo = n.parent;
    while (!abreEscopo(escopo)) escopo = escopo.parent;
    for (const { nome, caminho } of caminhosDe(n.name, ate)) locais.set(nome, [...(locais.get(nome) ?? []), { escopo, origem: origem && { ...origem, caminho } }]);
  }
  return ver;
}
/** Os nomes de valor importados de arquivos do jogo: nome daqui → nome de lá (`*` é o arquivo inteiro). */
function importados(sf, serve = m => m.startsWith('.')) {
  const nomes = new Map();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause || st.importClause.isTypeOnly || !serve(st.moduleSpecifier.text)) continue;
    const { name, namedBindings: b } = st.importClause;
    if (name) nomes.set(name.text, name.text);
    if (b && ts.isNamespaceImport(b)) nomes.set(b.name.text, '*');
    else for (const e of b?.elements ?? []) if (!e.isTypeOnly) nomes.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  return nomes;
}
/** O arquivo a que `from '…'` leva. */
function alvoDe(arquivo, texto) {
  const alvo = path.posix.join(path.posix.dirname(arquivo), texto.replace(/\?.*/, '').replace(/\.js$/, ''));
  return /\.\w+$/.test(alvo) ? alvo : `${alvo}.ts`;
}
/** As importações do jogo: o arquivo de destino e se é só de tipo. */
function importacoes({ arquivo, sf, nos }) {
  const saida = [];
  for (const n of nos) {
    let m = null, tipo = false;
    if (ts.isImportDeclaration(n)) {
      const c = n.importClause, b = c?.namedBindings;
      m = n.moduleSpecifier;
      tipo = !!c && (c.isTypeOnly || (!c.name && !!b && ts.isNamedImports(b) && b.elements.length > 0 && b.elements.every(e => e.isTypeOnly)));
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier) { m = n.moduleSpecifier; tipo = n.isTypeOnly; }
    else if (ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword) m = n.arguments[0];
    if (!m || !ts.isStringLiteralLike(m) || !m.text.startsWith('.')) continue;
    saida.push({ alvo: alvoDe(arquivo, m.text), tipo, linha: linhaDe(sf, n) });
  }
  return saida;
}
const linhaDe = (sf, n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

const CODIGO = String.raw`(?:[A-Z]{1,4}\d+[a-z]?\d?(?:\.[A-Z]?\d+[a-z]?)?|[A-Z]{2,4}-[A-Z]?\d+)`;
const ROTULO = new RegExp(String.raw`^\s*[[(]?(?:[Bb]ug\s+)?(?:B\d+[a-z]?\s|(?:(?:[Ll]ote|[Ii]tem)\s+\w*\d\w*|${CODIGO})(?:(?:\s*[/+,e]\s*|–|-)${CODIGO})*(?:\s+\([^)]*\)|\s+(?:etapa|passo|parte|item|§)\s*[\w.]+)?\s*(?:[:—–\])]|[.-]\s))`, 'u');
/** Nome de coisa, não de lote: a copa T3, os modelos F1 e F2, os aparelhos S20 e S24, percentil, formato, licença, motor e as janelas W1 e W2 da fila. */
const COISA = String.raw`(?:T3|F[12]|F16|F32|S2\d|P[59]\d|LOD-?\d|RGB?A?\d+|UTF-\d+|GLSL\d|MP\d|CC0|V8|W[12]|UV\d)\b`;
const NAO_E_LOTE = new RegExp(String.raw`^\s*[[(]?${COISA}`), ARQUIVO_DE_LOTE = /(?:^|[_-])(?!(?:t3|f[12]|f16|f32|s2\d|p[59]\d|lod\d|mat\d|vec\d|rgba?\d)[_.-])(?:lote_?\d+|[a-z]{1,3}\d+[a-z]?\d*)(?=[_.-])/i;

/** O lote em qualquer ponto do título: `(B46)`, `o brilho do B45b`, `revisão do lote 4`, `(etapa 2)`, e a versão e a data dele. */
const LOTE_SOLTO = new RegExp(String.raw`\b(?!${COISA})[A-Z]{1,4}(?:\d+[a-z]?\d?|-\d+)\b|\b(?:[Ll]otes?|LOTE) \d+\b(?! (?:vezes|instâncias))|\([Ee]tapa \d|\b0\.\d+\.\d+\b|\b20\d\d-\d\d-\d\d\b`);

/** Os nomes de bicho, dos dados: a lista cresce sozinha com o bicho novo. */
export function vocabulario(arquivos) {
  return new Set(Object.entries(DADOS_DE_BICHO).flatMap(([f, nomes]) => {
    if (!arquivos.has(f)) throw new Error(`${f} sumiu, e é dele que saem os nomes de bicho da regra ESPECIE: ajuste DADOS_DE_BICHO em tools/padrao.mjs`);
    return nomes(JSON.parse(arquivos.get(f)));
  }).filter(k => k[0] !== '_'));
}

/** CENTRAL: cada nome, campo de objeto e instrução solta do topo do main.ts. */
function central({ sf }, achar) {
  for (const st of sf.statements) {
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
      for (const n of nomesDe(d.name)) achar('CENTRAL', n, n.text);
      // Campo de objeto do topo é estado do mesmo jeito: `const estado = { a, b }` conta 3.
      const o = d.initializer && capa(d.initializer);
      if (o && ts.isObjectLiteralExpression(o)) for (const p of o.properties) achar('CENTRAL', p, `${d.name.getText()}.${p.name?.getText() ?? '…'}`);
    } else if (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) achar('CENTRAL', st, st.name?.text ?? '(sem nome)');
    else if (!ts.isImportDeclaration(st) && !ts.isInterfaceDeclaration(st) && !ts.isTypeAliasDeclaration(st)) achar('CENTRAL', st, `instrução solta: ${st.getText().slice(0, 40).replace(/\s+/g, ' ')}`);
  }
}

/** `{ value: 0 }`, ou um punhado deles, é a entrada de um shader, que nasce solta em todo o projeto. */
const temValue = o => ts.isObjectLiteralExpression(o) && o.properties.some(p => p.name?.getText() === 'value');
const uniformes = o => o.properties.length > 0 && o.properties.every(p => p.name?.getText() === 'value' || (ts.isPropertyAssignment(p) && temValue(capa(p.initializer))));
/** ESTADO: `let` no topo, ou `const` de objeto ou lista que o próprio arquivo muda (`_x` é rascunho de conta). */
function estadoSolto({ sf, nos }, achar) {
  const doTopo = sf.statements.filter(ts.isVariableStatement).flatMap(st => st.declarationList.declarations.map(d => ({ d, solto: !(st.declarationList.flags & ts.NodeFlags.Const) })));
  const ver = origens(nos, () => null, new Map(doTopo.map(({ d }) => [d, { topo: d }]))), trocados = new Set([...escritas(nos, true)].filter(e => ts.findAncestor(e.n, ts.isFunctionLike)).map(e => ver(e.nome)?.topo));
  for (const { d, solto } of doTopo) {
    const o = d.initializer && capa(d.initializer);
    if (solto) for (const n of nomesDe(d.name)) achar('ESTADO', n, n.text);
    else if (o && trocados.has(d) && !d.name.getText().startsWith('_') && (ts.isArrayLiteralExpression(o) || (ts.isObjectLiteralExpression(o) && !uniformes(o)))) achar('ESTADO', d, d.name.getText());
  }
}

/** DONO: escrita em campo de objeto importado. ESTADO: escrita na janela do navegador, que qualquer arquivo lê. */
function escritaAlheia({ sf, nos }, achar) {
  const nomes = importados(sf);
  const ver = origens(nos, n => (nomes.has(n) ? { nome: nomes.get(n) } : JANELA_DO_NAVEGADOR.has(n) ? { nome: 'window', solta: true } : null));
  for (const { n, nome, campo } of escritas(nos, false)) {
    const de = ver(nome);
    if (!de) continue;
    // `window.onresize = …`, a página e o histórico são do navegador, não recado entre arquivos.
    if (!de.solta) achar('DONO', n, `${de.nome === '*' ? nome.text : de.nome}${campo ? `.${campo}` : ''}`);
    else if (!/^(?:on[a-z]+|location|document|history|screen|navigator)$/.test(campo ?? '')) achar('ESTADO', n, `window.${campo ?? '…'}`);
  }
}

const COMPARA = [K.EqualsEqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsToken];
const PROCURAM = new Set(['includes', 'indexOf', 'some', 'every', 'find', 'findIndex']);
/** Quem usa o valor, por fora de `as`, `satisfies` e parênteses. */
const paiDe = n => { let p = n.parent; while (ts.isExpression(p) && capa(p) !== p) p = p.parent; return p; };
/** ESPECIE: o nome do bicho comparado, ou guardado numa constante, lista ou `Set` para comparar depois. */
function especies({ nos }, bichos, achar) {
  const constante = p => ts.isVariableDeclaration(p) && /^[A-Z][A-Z0-9_]*$/.test(p.name.getText());
  const guarda = p => ts.isVariableDeclaration(p) || (ts.isCallExpression(p) && p.expression.getText() === 'Object.freeze');
  for (const n of nos) {
    if (!ts.isStringLiteralLike(n) || !bichos.has(n.text)) continue;
    const p = paiDe(n), lista = ts.isArrayLiteralExpression(p) && paiDe(p);
    if ((ts.isBinaryExpression(p) && COMPARA.includes(p.operatorToken.kind)) || ts.isCaseClause(p) || constante(p)
      || (lista && ((ts.isPropertyAccessExpression(lista) && PROCURAM.has(lista.name.text)) || ts.isNewExpression(lista) || guarda(lista)))) achar('ESPECIE', n, n.text);
  }
}

/** MUNDO: cada conta do chão que o arquivo importa ou reexporta. O arquivo inteiro (`*`) traz todas as dele. */
function contasCruas({ arquivo, nos }, vigiadas, achar) {
  for (const n of nos) {
    const importa = ts.isImportDeclaration(n), exporta = ts.isExportDeclaration(n);
    const m = importa || exporta ? n.moduleSpecifier : ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword ? n.arguments[0] : null;
    if (!m || !ts.isStringLiteralLike(m) || !m.text.startsWith('.')) continue;
    const contas = vigiadas[alvoDe(arquivo, m.text)];
    if (!contas || (importa && (!n.importClause || n.importClause.isTypeOnly)) || (exporta && n.isTypeOnly)) continue;
    const b = importa ? n.importClause.namedBindings : exporta ? n.exportClause : null;
    if (!b || !(ts.isNamedImports(b) || ts.isNamedExports(b))) for (const c of contas) achar('MUNDO', n, c);
    else for (const e of b.elements) if (!e.isTypeOnly && contas.includes((e.propertyName ?? e.name).text)) achar('MUNDO', e, (e.propertyName ?? e.name).text);
  }
}
/** Os nomes que o arquivo exporta; o que ele só repassa de outro vale se a conta de lá também é vigiada. */
function exportados(arquivo, sf) {
  return new Set(sf.statements.flatMap(st => {
    if (ts.isExportDeclaration(st) && st.exportClause && ts.isNamedExports(st.exportClause)) {
      const la = st.moduleSpecifier && (CONTAS_DO_CHAO[alvoDe(arquivo, st.moduleSpecifier.text)] ?? []);
      return st.exportClause.elements.filter(e => !la || la.includes((e.propertyName ?? e.name).text)).map(e => e.name.text);
    }
    if (!st.modifiers?.some(m => m.kind === K.ExportKeyword)) return [];
    return ts.isVariableStatement(st) ? st.declarationList.declarations.flatMap(d => nomesDe(d.name)).map(n => n.text) : [st.name?.text];
  }));
}
/** A conta que mudou de nome ou de arquivo sairia da regra calada. */
export function contasPerdidas(arquivos, abrir) {
  return Object.entries(CONTAS_DO_CHAO).flatMap(([arquivo, contas]) => {
    const nomes = arquivos.has(arquivo) ? exportados(arquivo, abrir(arquivo, arquivos.get(arquivo)).sf) : new Set();
    return contas.filter(c => !nomes.has(c)).map(c => ({ regra: 'MUNDO', arquivo, linha: 1, mensagem: `${c} não está mais aqui, e a regra MUNDO a vigia: ponha o nome e o arquivo novos em CONTAS_DO_CHAO, em tools/padrao.mjs, ou tire-a de lá se a conta acabou` }));
  });
}
/**
 * A lista de agora somada à daquele commit: o nome que mudou conta nos dois lados, e o que entrou na lista não vira dívida nova.
 * Commit de antes de haver lista fica com a de agora.
 */
export function contasDe(texto, abrir) {
  const soma = { ...CONTAS_DO_CHAO };
  for (const st of abrir('padrao.ts', texto).sf.statements.filter(ts.isVariableStatement)) for (const d of st.declarationList.declarations) {
    if (d.name.getText() !== 'CONTAS_DO_CHAO') continue;
    for (const p of capa(d.initializer).properties) soma[p.name.text] = [...new Set([...(soma[p.name.text] ?? []), ...capa(p.initializer).elements.map(e => e.text)])];
  }
  return soma;
}

/** TELA: o sistema que ouve ou mede a página por conta própria. */
function naPagina({ sf, nos }, achar) {
  const daqui = new Set([...importados(sf, () => true).keys(), ...nos.filter(n => ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isEnumDeclaration(n)).map(n => n.name?.text)]), ver = origens(nos, n => (DA_PAGINA.has(n) && !daqui.has(n) ? { pagina: true } : null)), linhas = new Set();
  for (const n of nos) {
    if (!ts.isIdentifier(n) || ts.isTypeNode(n.parent) || linhas.has(linhaDe(sf, n))) continue;
    // `renderer.domElement` e `const { domElement } = renderer` alcançam a mesma coisa.
    const p = n.parent, membro = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isBindingElement(p) && ts.isObjectBindingPattern(p.parent) && (p.propertyName ?? p.name) === n);
    // Nome de campo, de método e de tipo não é a página: `{ screen: 1 }`, `history(): void`.
    if (membro ? !MEMBRO_DA_PAGINA.has(n.text) : (p.name === n || p.propertyName === n) && !ts.isShorthandPropertyAssignment(p)) continue;
    if (!membro && !ver(n)) continue;
    const evento = membro && ts.isCallExpression(p.parent) && p.parent.expression === p && p.parent.arguments[0];
    if (evento && /EventListener$/.test(n.text) && ts.isStringLiteralLike(evento) && EVENTOS_DO_THREE.has(evento.text)) continue;
    linhas.add(linhaDe(sf, n));
    achar('TELA', n, n.text);
  }
}

/** TESTE: o código do lote no título, ou no nome do arquivo. */
function nomeDeTeste({ arquivo, sf, nos }, achar) {
  if (/\.test\.ts$/.test(arquivo) && ARQUIVO_DE_LOTE.test(path.posix.basename(arquivo))) achar('TESTE', sf, `nome do arquivo ${path.posix.basename(arquivo)}`);
  for (const n of nos) {
    if (!ts.isCallExpression(n) || !/^(?:describe|it|test)\b/.test(n.expression.getText()) || n.arguments.length < 2) continue;
    const t = capa(n.arguments[0]), titulo = ts.isStringLiteralLike(t) ? t.text : ts.isTemplateExpression(t) ? [t.head, ...t.templateSpans.map(s => s.literal)].map(x => x.text).join('…') : '';
    if ((ROTULO.test(titulo) && !NAO_E_LOTE.test(titulo)) || LOTE_SOLTO.test(titulo)) achar('TESTE', n, titulo.slice(0, 60));
  }
}

/** `fogo.passo`, `jogo.fogo?.passo` e `const { passo } = jogo.fogo`: quem chama ou passa adiante um membro. */
function usosDe(nos) {
  const usos = new Set(), dono = e => { const x = capa(e); return ts.isIdentifier(x) ? x.text : ts.isPropertyAccessExpression(x) ? x.name.text : null; };
  for (const n of nos) {
    if (ts.isPropertyAccessExpression(n)) usos.add(`${dono(n.expression)}.${n.name.text}`);
    else if (ts.isVariableDeclaration(n) && n.initializer && ts.isObjectBindingPattern(n.name)) for (const e of n.name.elements) usos.add(`${dono(n.initializer)}.${(e.propertyName ?? e.name).getText()}`);
  }
  return usos;
}

/** Tudo o que se tira de UM arquivo. */
function doArquivo(f, bichos, vigiadas) {
  const { arquivo, sf, nos } = f, achados = [], semDivida = [];
  const achar = (regra, n, chave) => achados.push({ regra, arquivo, linha: linhaDe(sf, n), chave });
  const errar = (regra, n, chave) => semDivida.push({ regra, arquivo, linha: linhaDe(sf, n), mensagem: `${chave}: ${regra === 'TELA' ? TELA : REGRAS[regra]}` });
  if (arquivo.startsWith('web/tests/')) nomeDeTeste(f, achar);
  if (!arquivo.startsWith('web/src/')) return { achados, semDivida, liga: [], usos: new Set(), f: null };
  if (arquivo === MAIN) central(f, achar);
  // Na simulação o `let` solto é memória de conta por semente, e a pureza (PURO) já é cobrada lá.
  // Na pasta dos sistemas nada solto passa, com dívida ou sem (SISTEMA).
  else if (!arquivo.startsWith('web/src/sim/') && !arquivo.startsWith(SISTEMAS)) estadoSolto(f, achar);
  escritaAlheia(f, achar);
  especies(f, bichos, achar);
  // Na pasta dos sistemas nenhuma das duas tem dívida; fora dela, MUNDO é herança do código que ainda não migrou.
  const naPasta = arquivo.startsWith(SISTEMAS);
  if (arquivo !== DONO_DO_CHAO && !arquivo.startsWith('web/src/sim/')) contasCruas(f, vigiadas, naPasta ? errar : achar);
  if (naPasta && !DONOS_DA_PAGINA.has(arquivo)) naPagina(f, errar);
  return { achados, semDivida, liga: importacoes(f), usos: usosDe(nos), f: arquivo.startsWith(SISTEMAS) || arquivo === MAIN ? f : null };
}

/** CICLO: as importações de valor entre arquivos do mesmo círculo (componentes fortes, Tarjan). */
function ciclos(jogo) {
  const vai = new Map([...jogo].map(([a, l]) => [a, l.liga.filter(x => !x.tipo && jogo.has(x.alvo))]));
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
  const saida = [];
  for (const [a, xs] of vai) for (const [alvo, x] of new Map(xs.map(x => [x.alvo, x]))) {
    if (grupo.get(a) === grupo.get(alvo)) saida.push({ regra: 'CICLO', arquivo: a, linha: x.linha, chave: alvo.replace('web/src/', '') });
  }
  return saida;
}

// ---------------------------------------------------------------------------
// SISTEMA: vale inteira desde o primeiro arquivo da pasta; não tem dívida.

const FABRICA = /^criar[A-Z]/;
/** As fábricas que o arquivo exporta: `export function criarX(jogo)` ou `export const criarX = (jogo) => …`. */
function fabricas(sf) {
  const saida = [];
  for (const st of sf.statements) {
    if (!st.modifiers?.some(m => m.kind === K.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(st)) saida.push({ nome: st.name?.text ?? '', fn: st });
    else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
      const v = d.initializer && capa(d.initializer);
      if (v && (ts.isArrowFunction(v) || ts.isFunctionExpression(v))) saida.push({ nome: d.name.getText(), fn: v });
    }
  }
  return saida.filter(x => FABRICA.test(x.nome) && x.fn.body);
}
/** O que a fábrica devolve, como está escrito. */
const devolvidos = fn => (ts.isBlock(fn.body) ? fn.body.statements.filter(ts.isReturnStatement).map(r => r.expression) : [fn.body]).filter(Boolean);

/** O valor não muda: conta, texto, função, ou tabela que o compilador trava. */
function fixo(d) {
  const v = d.initializer && capa(d.initializer);
  if (!v) return false;
  if (/\bas const\b/.test(d.initializer.getText().slice(v.getText().length)) || /^(?:Readonly|readonly)/.test(d.type?.getText() ?? '')) return true;
  return ts.isArrowFunction(v) || ts.isFunctionExpression(v) || ts.isStringLiteralLike(v) || ts.isTemplateExpression(v) || ts.isNumericLiteral(v) || ts.isPrefixUnaryExpression(v)
    || ts.isBinaryExpression(v) || ts.isPropertyAccessExpression(v) || ts.isIdentifier(v) || [K.TrueKeyword, K.FalseKeyword].includes(v.kind);
}

/** A lista só cria e chama: sem isto ela vira o main.ts novo. */
function lista({ arquivo, sf, nos }, liga, erro) {
  for (const [daqui, deLa] of importados(sf, m => m.startsWith('./'))) if (!FABRICA.test(deLa)) erro(arquivo, 1, `${daqui} não é uma fábrica: da pasta dos sistemas a lista só importa \`criar<Nome>\``);
  for (const x of liga) if (!x.tipo && !x.alvo.startsWith(SISTEMAS) && x.alvo !== FASES) erro(arquivo, x.linha, `a lista só importa sistemas, e este é ${x.alvo.replace('web/src/', '')}: a ligação dele fica no arquivo do sistema`);
  for (const n of nos) {
    const decide = ts.isIfStatement(n) || ts.isSwitchStatement(n) || ts.isConditionalExpression(n) || ts.isBinaryExpression(n) || ts.isIterationStatement(n, false)
      || ts.isPostfixUnaryExpression(n) || (ts.isPrefixUnaryExpression(n) && !ts.isNumericLiteral(n.operand)) || !!n.questionDotToken || ts.isNewExpression(n)
      || (ts.isCallExpression(n) && n.arguments.some(a => ts.isArrowFunction(a) || ts.isFunctionExpression(a)));
    if (decide || (ts.isVariableDeclarationList(n) && !(n.flags & ts.NodeFlags.Const))) erro(arquivo, linhaDe(sf, n), 'a lista só cria e chama: a condição, a conta e o estado ficam no sistema, que decide o que fazer no próprio passo');
  }
}

/** `jogo: Jogo` e `Pick<Jogo, …>` são o jogo inteiro; `Jogo['janela']['fogo']`, a parte `janela`, `fogo`; o resto, nada dele. */
function parteDoJogo(n) {
  const m = /^(?:Pick<Jogo,.*>|Jogo((?:\[['"]\w+['"]\])*))$/.exec((n.type?.getText() ?? '').replace(/\s/g, ''));
  return m && [...(m[1] ?? '').matchAll(/\w+/g)].map(x => x[0]);
}

function sistemas(lidos, erro) {
  const usado = (arquivo, uso) => [...lidos].some(([a, l]) => a !== arquivo && l.usos.has(uso));
  for (const [arquivo, { f, liga }] of lidos) {
    if (arquivo === LISTA) { lista(f, liga, erro); continue; }
    const deSistema = liga.filter(x => !x.tipo && x.alvo.startsWith(SISTEMAS) && x.alvo !== TIPOS);
    if (arquivo === MAIN) {
      for (const [daqui, deLa] of importados(f.sf, m => m.startsWith('./sistemas/') && !/\/(?:lista|tipos)$/.test(m))) if (!FABRICA.test(deLa)) erro(arquivo, 1, `${daqui} não é uma fábrica: da pasta dos sistemas o main.ts só importa a lista e \`criar<Nome>\``);
      continue;
    }
    if (!f) {
      for (const x of deSistema) erro(arquivo, x.linha, `só o main.ts e a lista importam sistema por valor: receba ${path.posix.basename(x.alvo)} por parâmetro ou use \`import type\``);
      continue;
    }
    for (const x of deSistema) erro(arquivo, x.linha, `importa ${path.posix.basename(x.alvo)} por valor: um sistema recebe o outro pela fábrica. Aqui só cabe \`import type\``);
    for (const st of f.sf.statements) if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
      if (st.declarationList.flags & ts.NodeFlags.Let || !fixo(d)) erro(arquivo, linhaDe(f.sf, d), `${d.name.getText()} é estado no topo do arquivo: mova-o para dentro da fábrica, para cada partida ter o seu; se é tabela fixa, escreva \`as const\` ou o tipo \`Readonly<…>\``);
    }
    const feitas = fabricas(f.sf), soTipos = f.sf.statements.every(st => ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st) || ts.isImportDeclaration(st) || ts.isExportDeclaration(st));
    if (!feitas.length && !soTipos && arquivo !== TIPOS) erro(arquivo, 1, 'arquivo da pasta sem fábrica: escreva `export function criar<Nome>(jogo)`, que é o que a lista chama; o que não é sistema nem só tipos fica fora da pasta');
    // `jogo` chega à fábrica e a qualquer ajudante que o declare no tipo.
    const jogos = f.nos.filter(ts.isParameter).map(n => [n, parteDoJogo(n) ?? (feitas.some(x => x.fn.parameters[0] === n) ? [] : null)]).filter(([, caminho]) => caminho);
    const ver = origens(f.nos, () => null, new Map(jogos.map(([n, caminho]) => [n, { jogo: true, caminho }])));
    for (const e of escritas(f.nos, true)) {
      const de = ver(e.nome);
      if (!de?.jogo || DONO_DA_PARTE[[...(de.caminho ?? []), ...e.campos].slice(0, 2).join('.')] === path.posix.basename(arquivo)) continue;
      erro(arquivo, linhaDe(f.sf, e.n), `escreve em ${e.nome.text}${e.campo ? `.${e.campo}` : ''}, que veio do jogo e é de outro sistema: peça a mudança por um método do dono`);
    }
    for (const { nome, fn } of feitas) {
      const sistema = nome[5].toLowerCase() + nome.slice(6), devolve = devolvidos(fn);
      for (const r of devolve) {
        const o = capa(r);
        if (!ts.isObjectLiteralExpression(o) || !/\bsatisfies\s+Sistema\b/.test(r.getText().slice(o.getEnd() - r.getStart()))) {
          erro(arquivo, linhaDe(f.sf, r), `${nome} tem de devolver o objeto escrito ali, com \`satisfies Sistema & Record<string, unknown>\`: é o que faz o compilador cobrar os avisos`);
        }
        // Momento que ninguém chama: o compilador aceita, e o sistema nasce sem andar.
        if (ts.isObjectLiteralExpression(o)) for (const p of o.properties) {
          const m = p.name?.getText();
          if (m && !AVISOS.has(m) && !usado(arquivo, `${sistema}.${m}`)) erro(arquivo, linhaDe(f.sf, p), `ninguém chama ${sistema}.${m}: ponha a linha dele em web/src/sistemas/lista.ts (com o sistema no nome \`${sistema}\`) ou apague-o`);
        }
      }
      if (!devolve.length) erro(arquivo, linhaDe(f.sf, fn), `${nome} não devolve nada: a fábrica devolve \`{ … } satisfies Sistema & Record<string, unknown>\``);
    }
  }
}

// ---------------------------------------------------------------------------

/** As linhas de código: sem comentário nem linha em branco, para ninguém apagar explicação por causa do teto. */
export function linhasDeCodigo({ texto, comentarios }) {
  let limpo = texto;
  for (const c of [...comentarios].reverse()) limpo = limpo.slice(0, c.pos) + c.texto.replace(/[^\n]/g, '') + limpo.slice(c.fim);
  return limpo.split('\n').filter(l => l.trim()).length;
}
/** O teto do main.ts, com folga: quem o encolhe baixa o número. */
export function tamanho(linhas, teto = CENTRAL_LINHAS) {
  if (linhas > teto) return { regra: 'CENTRAL', arquivo: MAIN, linha: 1, mensagem: `${linhas} linhas de código, teto ${teto}: leve a regra nova, ou a função que cresceu, ao sistema dono` };
  if (linhas < teto - FOLGA) return { regra: 'CENTRAL', arquivo: 'tools/padrao.mjs', linha: 1, mensagem: `o main.ts encolheu para ${linhas} linhas de código: baixe CENTRAL_LINHAS para ${Math.ceil((linhas + 50) / 10) * 10}` };
  return null;
}

const vistos = new Map();
/**
 * Mede `arquivos` (Map caminho → texto); `abrir` é o leitor do guardião. Devolve os achados com dívida, os erros sem
 * ela e as importações (`de>para`). O arquivo igual nas duas árvores só se lê uma vez.
 */
export function medir(arquivos, abrir, bichos = vocabulario(arquivos), vigiadas = CONTAS_DO_CHAO) {
  const sal = `${[...bichos].join()} ${JSON.stringify(vigiadas)}`, lidos = new Map(), erros = [];
  for (const [a, t] of arquivos) {
    if (!/^web\/(?:src|tests)\/.*\.ts$/.test(a)) continue;
    const chave = `${a}\0${sal}\0${t}`;
    if (!vistos.has(chave)) vistos.set(chave, doArquivo(abrir(a, t), bichos, vigiadas));
    lidos.set(a, vistos.get(chave));
  }
  for (const l of lidos.values()) erros.push(...l.semDivida);
  const jogo = new Map([...lidos].filter(([a]) => a.startsWith('web/src/')));
  sistemas(jogo, (arquivo, linha, mensagem) => erros.push({ regra: 'SISTEMA', arquivo, linha, mensagem }));
  const achados = [...[...lidos.values()].flatMap(l => l.achados), ...ciclos(jogo)], ligas = new Set();
  for (const [a, l] of jogo) {
    const alvos = new Map(l.liga.filter(x => !x.tipo).map(x => [x.alvo, x.linha]));
    for (const alvo of alvos.keys()) ligas.add(`${a}>${alvo.replace('web/src/', '')}`);
    // A lista importa todos os sistemas, e SISTEMA já diz o que mais ela pode importar.
    if (alvos.size > LEQUE && a !== LISTA) achados.push({ regra: 'LEQUE', arquivo: a, linha: [...alvos.values()][LEQUE], chave: a.replace('web/src/', '') });
  }
  return { achados, erros, ligas };
}

/**
 * O padrão inteiro sobre a árvore de agora. Duas réguas, e vale a pior: a última versão estável e o ponto do `main`
 * de onde o lote saiu. O `git revert` só avisa: a folga dele é o que ele mesmo devolveu, e o resto do lote continua cobrado.
 */
export function conferir(raizDoClone, arquivos, abrir) {
  const bichos = vocabulario(arquivos), { achados, erros } = medir(arquivos, abrir, bichos), EU = 'tools/padrao.mjs';
  const em = commit => {
    const a = arvore(raizDoClone, commit, ['web/src', 'web/tests', EU], f => f.endsWith('.ts') || f === EU), m = medir(a, abrir, bichos, contasDe(a.get(EU) ?? '', abrir));
    const teto = /\bCENTRAL_LINHAS = (\d+)/.exec(a.get(EU) ?? '');
    return { ...m, teto: teto ? Number(teto[1]) : CENTRAL_LINHAS, conta: regra => m.achados.filter(x => x.regra === regra).length };
  };
  const reguas = [...new Set([ultimaEstavel(raizDoClone), raizDoLote(raizDoClone)].filter(Boolean))];
  const contas = reguas.map(regua => {
    const antes = em(regua), folga = licencas(mensagens(raizDoClone, regua)), avisos = [];
    for (const sha of reverts(raizDoClone, regua)) {
      const depois = em(sha), pai = em(`${sha}^`);
      for (const [regra, n] of [...Object.keys(REGRAS).map(r => [r, depois.conta(r) - pai.conta(r)]), ['TETO', depois.teto - pai.teto]]) {
        if (n <= 0) continue;
        folga[regra] = (folga[regra] ?? 0) + n;
        avisos.push(`${sha.slice(0, 9)} devolveu ${regra} ${n}`);
      }
    }
    const culpada = x => x.regra !== 'CICLO' || !antes.ligas.has(`${x.arquivo}>${x.chave}`), r = comparar(antes.achados, achados, REGRAS, { folga, culpada });
    const subiu = CENTRAL_LINHAS - antes.teto;
    if (subiu > (folga.TETO ?? 0)) r.erros.push({ regra: 'TETO', arquivo: EU, linha: 1, mensagem: `CENTRAL_LINHAS subiu de ${antes.teto} para ${CENTRAL_LINHAS}, e ele só desce: é decisão do operador, com \`Divida-sobe: TETO ${subiu} motivo\` numa linha do commit (motivo em três palavras ou mais)` });
    const naoValeu = r.erros.length ? tortas(mensagens(raizDoClone, regua)) : [];
    for (const l of naoValeu) r.erros.push({ regra: 'LICENCA', arquivo: 'commit', linha: 0, mensagem: `\`${l}\` não valeu: escreva \`Divida-sobe: REGRA n motivo\` no começo da linha, com o motivo em três palavras ou mais` });
    return { regua, avisos, ...r };
  });
  const pior = contas.reduce((a, b) => (b.erros.length > a.erros.length ? b : a));
  const main = arquivos.has(MAIN) ? tamanho(linhasDeCodigo(abrir(MAIN, arquivos.get(MAIN)))) : null;
  return { erros: [...erros, ...contasPerdidas(arquivos, abrir), ...(main ? [main] : []), ...pior.erros], avisos: [...new Set(contas.flatMap(c => c.avisos))], placar: pior.placar, regua: pior.regua };
}
