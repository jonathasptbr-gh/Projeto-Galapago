// Cópias: a conta que já existe em outro lugar. Usado pelo guardião do código (`tools/codigo.mjs`).
import { createRequire } from 'node:module';

const ts = createRequire(new URL('../web/package.json', import.meta.url))('typescript');
const K = ts.SyntaxKind;

/** Os módulos de contas comuns: quando um deles tem a original, é ele o dono. */
export const UTILITARIOS = ['sim/rng', 'sim/vec', 'sim/v3', 'sim/cfg', 'sim/cor', 'sim/estatistica', 'sim/mapa/ruido',
  'glsl_comum', 'remendo', 'malhas_vazias', 'copiar_baixar', 'armazenamento'].map(m => `web/src/${m}.ts`);
/** Corpo menor que isto (em nós da árvore) é igual por acaso: `() => this.x`, `(v) => Number(v.toFixed(1))`. */
const NOS_MIN = 12;
/** O mesmo no GLSL, em palavras e sinais. */
const GLSL_MIN = 8;
/** Potências de dois e datas usadas como semente: raras no texto, mas não são de hash nenhum. */
const NAO_E_HASH = v => Number.isInteger(Math.log2(v)) || Number.isInteger(Math.log2(v + 1)) || /^20\d{6}$/.test(String(v));

const curto = arquivo => arquivo.replace(/^web\/src\//, '').replace(/\.ts$/, '');
export const semCapa = n => {
  while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n))) n = n.expression;
  return n;
};
const numero = n => (ts.isNumericLiteral(semCapa(n)) ? Number(semCapa(n).text) : NaN);
const texto = n => semCapa(n).getText().replace(/\s+/g, '');
const operador = n => (ts.isBinaryExpression(n) ? n.operatorToken.kind : null);

/** `Math.max(a, b)` ou `Math.min(a, b)`: os dois argumentos. */
const deMath = (n, nome) => {
  const x = semCapa(n);
  return ts.isCallExpression(x) && x.expression.getText() === `Math.${nome}` && x.arguments.length === 2 ? x.arguments : null;
};
const fatores = n => {
  const x = semCapa(n);
  return operador(x) === K.AsteriskToken ? [...fatores(x.left), ...fatores(x.right)] : [x];
};

/** `t * t * (3 - 2 * t)`, em qualquer ordem e com outros fatores no meio. */
function ehHermite(n) {
  if (operador(n) !== K.AsteriskToken || operador(n.parent) === K.AsteriskToken) return false;
  const fs = fatores(n);
  return fs.some(f => {
    if (operador(f) !== K.MinusToken || numero(f.left) !== 3) return false;
    const g = fatores(f.right), t = g.find(x => numero(x) !== 2);
    return g.length === 2 && t && g.some(x => numero(x) === 2) && fs.filter(x => texto(x) === texto(t)).length >= 2;
  });
}

/** Aparar entre 0 e 1: `Math.min(1, Math.max(0, v))` ou `v < 0 ? 0 : v > 1 ? 1 : v`. */
function ehClamp01(n) {
  for (const [fora, dentro] of [['min', 'max'], ['max', 'min']]) {
    const a = deMath(n, fora);
    for (let i = 0; a && i < 2; i++) {
      const b = deMath(a[i], dentro);
      if (b && numero(a[1 - i]) === (fora === 'min' ? 1 : 0) && b.some(x => numero(x) === (fora === 'min' ? 0 : 1))) return true;
    }
  }
  const compara = c => ts.isBinaryExpression(c) && [K.LessThanToken, K.LessThanEqualsToken, K.GreaterThanToken, K.GreaterThanEqualsToken].includes(operador(c));
  if (!ts.isConditionalExpression(n)) return false;
  const c = semCapa(n.condition), resto = semCapa(n.whenFalse);
  if (!ts.isConditionalExpression(resto) || !compara(c)) return false;
  const c2 = semCapa(resto.condition), pontas = [numero(n.whenTrue), numero(resto.whenTrue)].sort();
  return compara(c2) && texto(c.left) === texto(c2.left) && texto(resto.whenFalse) === texto(c.left)
    && pontas[0] === 0 && pontas[1] === 1 && numero(c.right) === numero(n.whenTrue) && numero(c2.right) === numero(resto.whenTrue);
}

/** As partes de `a && b && c` (o nó de fora); vazio se não é um. */
const partesDoE = n => {
  const partes = x => (operador(semCapa(x)) === K.AmpersandAmpersandToken ? [...partes(semCapa(x).left), ...partes(semCapa(x).right)] : [texto(x)]);
  return operador(n) === K.AmpersandAmpersandToken && operador(n.parent) !== K.AmpersandAmpersandToken ? partes(n) : [];
};

/** `typeof v === 'number' && Number.isFinite(v)`, com ou sem o `? v : reserva`. */
function ehFinito(n) {
  const ps = partesDoE(n);
  return ps.some(p => {
    const v = /^typeof(.+?)===?['"]number['"]$/.exec(p)?.[1];
    return v && (ps.includes(`Number.isFinite(${v})`) || ps.includes(`isFinite(${v})`));
  });
}

/** `typeof v === 'object' && … && !Array.isArray(v)`: dicionário, e não array. */
function ehDicionario(n) {
  const ps = partesDoE(n);
  return ps.some(p => {
    const v = /^typeof(.+?)===?['"]object['"]$/.exec(p)?.[1];
    return v && ps.includes(`!Array.isArray(${v})`);
  });
}

/** A conta escrita no meio de outra: a forma, o dono e o que usar. */
const FORMAS = [
  { nome: 'smoothstep', dono: 'sim/rng', eh: ehHermite, use: '`smoothstep(0, 1, t)`' },
  { nome: 'clamp01', dono: 'sim/rng', eh: ehClamp01, use: '`clamp01(v)`' },
  { nome: 'finito', dono: 'sim/cfg', eh: ehFinito, use: '`numero(v, reserva)`, ou `finito(v)` para só perguntar' },
  { nome: 'ehRegistro', dono: 'sim/cfg', eh: ehDicionario, use: '`registro(v)`, ou `ehRegistro(v)` para só perguntar' },
];

/**
 * O que cada nome do topo do arquivo vale: constante simples pelo valor, importação pela origem, o resto por arquivo.
 * Sem isto, `x * ESCALA` seria a mesma conta em dois arquivos de `ESCALA` diferente.
 */
function nomesDoTopo(f) {
  const vale = new Map();
  for (const st of f.sf.statements) {
    if (ts.isImportDeclaration(st)) {
      const de = st.moduleSpecifier.text, c = st.importClause;
      const origem = de.startsWith('.') ? new URL(de, `file:///${f.arquivo}`).pathname : de;
      if (c?.name) vale.set(c.name.text, `${origem}#default`);
      if (c?.namedBindings) for (const b of c.namedBindings.elements ?? [c.namedBindings]) vale.set(b.name.text, `${origem}#${b.elements || ts.isNamespaceImport(b) ? '*' : (b.propertyName ?? b.name).text}`);
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        const v = d.initializer && semCapa(d.initializer);
        const simples = v && st.declarationList.flags & ts.NodeFlags.Const && (ts.isLiteralExpression(v) || ts.isPrefixUnaryExpression(v) || !/[A-Za-z_$]/.test(v.getText()));
        vale.set(d.name.text, simples ? `=${texto(v)}` : `/${f.arquivo.replace(/\.ts$/, '')}#${d.name.text}`);
      }
    } else if (st.name) vale.set(st.name.text, `/${f.arquivo.replace(/\.ts$/, '')}#${st.name.text}`);
  }
  // Nome de dentro de uma função, lido por outra de dentro dela: só vale no arquivo dele.
  for (const n of f.nos) {
    if ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) && ts.isIdentifier(n.name) && !vale.has(n.name.text)) vale.set(n.name.text, `${f.arquivo}:${n.name.text}`);
  }
  return vale;
}
/** O texto da expressão com cada nome pelo que vale (`nomesDoTopo`), menos os que ela mesma declara. */
function textoQueVale(n, topo) {
  if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
    topo = new Map(topo);
    const tira = x => { if ((ts.isParameter(x) || ts.isVariableDeclaration(x) || ts.isBindingElement(x)) && ts.isIdentifier(x.name)) topo.delete(x.name.text); ts.forEachChild(x, tira); };
    tira(n);
  }
  if (ts.isIdentifier(n)) return n.parent.name === n && (ts.isPropertyAccessExpression(n.parent) || ts.isPropertyAssignment(n.parent)) ? n.text : topo.get(n.text) ?? n.text;
  const filhos = n.getChildren();
  return filhos.length ? filhos.map(c => textoQueVale(c, topo)).join(' ') : n.getText();
}

/** O corpo da função sem tipos nem nomes próprios: duas iguais dão o mesmo texto. */
function corpoDe(fn, proprio, topo) {
  // A função que se chama é igual a outra que se chama.
  const locais = new Map(proprio ? [[proprio, '$eu']] : []);
  const valor = nome => locais.get(nome) ?? topo.get(nome) ?? nome;  const declara = n => {
    if (ts.isIdentifier(n)) { if (!locais.has(n.text)) locais.set(n.text, `$${locais.size}`); } else for (const e of n.elements) if (e.name) declara(e.name);
  };
  const junta = n => {
    if ((ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isFunctionDeclaration(n)) && n.name) declara(n.name);
    ts.forEachChild(n, junta);
  };
  for (const p of fn.parameters) declara(p.name);
  junta(fn.body);
  let nos = 0;
  const escreve = x => {
    if (ts.isTypeNode(x) || ts.isTypeParameterDeclaration(x)) return '';
    const n = semCapa(x), p = n.parent;
    nos++;
    if (ts.isIdentifier(n)) {
      const campo = (ts.isPropertyAccessExpression(p) || ts.isPropertyAssignment(p)) && p.name === n;
      return campo ? `.${n.text}` : valor(n.text);
    }
    // `{ a }` é `{ a: a }`: o nome do campo não é local.
    if (ts.isShorthandPropertyAssignment(n)) return `(.${n.name.text} ${valor(n.name.text)})`;
    // Desmontar `{ x }` e `{ larg }` não é a mesma conta.
    if (ts.isBindingElement(n) && ts.isObjectBindingPattern(p)) return `(${n.dotDotDotToken ? '...' : `.${(n.propertyName ?? n.name).getText()}`} ${escreve(n.name)}${n.initializer ? `=${escreve(n.initializer)}` : ''})`;
    if (ts.isNumericLiteral(n)) return `#${Number(n.text)}`;
    if (ts.isStringLiteralLike(n)) return JSON.stringify(n.text);
    if (ts.isTemplateLiteralToken(n)) return `\`${n.text}`;
    if (n.kind === K.RegularExpressionLiteral) return n.text;
    // `=> x` e `{ return x; }` são o mesmo corpo.
    if (n === fn.body && ts.isBlock(n) && n.statements.length === 1 && ts.isReturnStatement(n.statements[0]) && n.statements[0].expression) return escreve(n.statements[0].expression);
    const sinal = ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n) ? n.operator : ts.isVariableDeclarationList(n) ? n.flags & ts.NodeFlags.BlockScoped : '';
    const filhos = [];
    ts.forEachChild(n, c => { filhos.push(escreve(c)); });
    return `(${n.kind}${sinal && `:${sinal}`} ${filhos.join(' ')})`;
  };
  const params = fn.parameters.map(p => (p.dotDotDotToken ? '...' : '') + (ts.isIdentifier(p.name) ? '_' : escreve(p.name)) + (p.initializer ? `=${escreve(p.initializer)}` : '')).join(',');
  return { texto: `${params}|${escreve(fn.body)}`, nos };
}

/** A função que o nó declara, com o nome dela; `null` se não declara nenhuma. */
function funcaoDe(n) {
  const seta = x => x && (ts.isArrowFunction(x) || ts.isFunctionExpression(x));
  if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.body && n.name) return { nome: n.name.getText(), fn: n };
  if ((ts.isVariableDeclaration(n) || ts.isPropertyAssignment(n) || ts.isPropertyDeclaration(n)) && seta(n.initializer)) return { nome: n.name.getText(), fn: n.initializer };
  return null;
}

/** A instrução do topo do arquivo que declara `n`, se `n` está nela direto. */
const doTopo = n => {
  const st = ts.isVariableDeclaration(n) ? n.parent.parent : n;
  return ts.isSourceFile(st.parent) ? st : null;
};
/** O que guarda estado: `new Map()`, `[]`, `{}`. */
const deCadaUm = v => ts.isNewExpression(v) || (ts.isArrayLiteralExpression(v) && !v.elements.length) || (ts.isObjectLiteralExpression(v) && !v.properties.length);
/** O nome da declaração exportada do topo onde `n` está, ou `null`. */
const declaracaoDe = n => {
  let d = n;
  while (d && !((ts.isVariableDeclaration(d) || ts.isFunctionDeclaration(d)) && doTopo(d))) d = d.parent;
  return d && exportado(d) ? d.name.getText() : null;
};
const exportado = n => !!doTopo(n)?.modifiers?.some(m => m.kind === K.ExportKeyword);

/** O texto de um literal; o que entra por `${}` vira um nome só dele, pelo que vale (`ids`: valor → nome). */
function textoGlsl(n, topo, ids) {
  if (!ts.isTemplateExpression(n)) return n.text;
  return n.head.text + n.templateSpans.map(s => {
    const vale = textoQueVale(s.expression, topo);
    if (!ids.has(vale)) ids.set(vale, `_i${ids.size}_`);
    return ids.get(vale) + s.literal.text;
  }).join('');
}

/** As funções de um texto GLSL, com os nomes próprios trocados pela posição. */
function* funcoesGlsl(glsl) {
  for (const m of glsl.matchAll(/\b(float|vec[234]|bool|int|void|mat[234])\s+(\w+)\s*\(([^)]*)\)\s*\{/g)) {
    let i = m.index + m[0].length, abertas = 1;
    while (i < glsl.length && abertas) { if (glsl[i] === '{') abertas++; else if (glsl[i] === '}') abertas--; i++; }
    if (abertas || m[2] === 'main') continue;
    const corpo = glsl.slice(m.index + m[0].length, i - 1).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
    const locais = new Map();
    for (const p of m[3].split(',')) locais.set(p.trim().split(/\s+/).at(-1), `$${locais.size}`);
    for (const d of corpo.matchAll(/\b(?:float|vec[234]|bool|int|mat[234])\s+(\w+)/g)) if (!locais.has(d[1])) locais.set(d[1], `$${locais.size}`);
    const palavras = corpo.match(/\.\s*[a-zA-Z_]\w*|[A-Za-z_]\w*|\d*\.?\d+|[^\s\w]/g) ?? [];
    if (palavras.length >= GLSL_MIN) {
      const tipos = m[3].split(',').map(p => p.trim().split(/\s+/).slice(0, -1).join(' '));
      yield { nome: m[2], texto: `${m[1]}(${tipos}) ${palavras.map(p => locais.get(p) ?? p).join(' ')}` };
    }
  }
}

/**
 * COPIA: a conta que já existe. Devolve o que se repete, com o dono de cada uma:
 * `{ f, n, nome, mensagem }` (o arquivo, o nó e o nome que a marca `@copia` cita).
 * `perdoada(f, n, nome)` diz se a declaração tem a marca.
 */
export function copias(fontes, perdoada) {
  const achados = [], grupos = new Map();
  const guarda = (chave, item) => grupos.set(chave, [...(grupos.get(chave) ?? []), item]);
  const ids = new Map();
  for (const f of fontes) {
    const topo = nomesDoTopo(f);
    for (const n of f.nos) {
      for (const forma of FORMAS) {
        if (curto(f.arquivo) === forma.dono || !forma.eh(n) || perdoada(f, n, forma.nome)) continue;
        achados.push({ f, n, nome: forma.nome, mensagem: `conta de ${forma.nome} escrita à mão: use ${forma.use}, de ${forma.dono}` });
      }
      const fn = funcaoDe(n);
      if (fn) {
        const c = corpoDe(fn.fn, ts.isMethodDeclaration(n) ? null : fn.nome, topo);
        if (c.nos >= NOS_MIN) guarda(`corpo ${c.texto}`, { f, n, nome: fn.nome, exp: exportado(n), que: 'função' });
      } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && doTopo(n) && n.parent.flags & ts.NodeFlags.Const && !n.name.text.startsWith('_') && !deCadaUm(semCapa(n.initializer))) {
        // O rascunho reaproveitado (`_v`) e o que nasce vazio para encher são de cada módulo: dividi-los seria defeito.
        guarda(`valor ${n.name.text} ${textoQueVale(n.initializer, topo)}`, { f, n, nome: n.name.text, exp: exportado(n), que: 'constante' });
      }
      if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n)) {
        // Em `glsl_comum` o dono é a função TypeScript que escreve o trecho.
        const comum = UTILITARIOS.includes(f.arquivo) ? declaracaoDe(n) : null;
        for (const g of funcoesGlsl(textoGlsl(n, topo, ids))) guarda(`glsl ${g.texto}`, { f, n, nome: comum ?? g.nome, exp: !!comum, que: 'função GLSL' });
      }
    }
  }
  for (const [chave, todos] of grupos) {
    if (todos.length < 2 || (chave.startsWith('valor') && new Set(todos.map(x => x.f)).size < 2)) continue;
    const dono = todos.find(x => x.exp && UTILITARIOS.includes(x.f.arquivo)) ?? todos.find(x => x.exp) ?? null;
    const resto = todos.filter(x => x !== dono && !todos.some(y => y !== x && perdoada(x.f, x.n, y.nome)));
    if (resto.length + (dono ? 1 : 0) < 2) continue;
    for (const x of dono ? resto : resto.slice(1)) {
      const outra = dono ?? resto[0];
      achados.push({ f: x.f, n: x.n, nome: outra.nome, mensagem: dono
        ? `${x.que} ${x.nome} repete ${dono.nome}: use ${dono.nome} de ${curto(dono.f.arquivo)}`
        : `${x.que} ${x.nome} é igual a ${outra.nome} (${outra.f.arquivo}:${linhaDe(outra)}): deixe uma só, exportada, num módulo que as duas possam importar${x.que === 'constante' ? '; se só o valor coincide, dê a cada uma o nome do que ela é' : ''}` });
    }
  }
  return achados;
}
const linhaDe = ({ f, n }) => f.sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;

/**
 * AVISO: número comprido (de hash ou de ângulo) que está em mais de um arquivo.
 * Não reprova: hash parecido pode ser de propósito, e juntar muda o mundo semeado.
 */
export function numerosRepetidos(fontes) {
  const onde = new Map();
  for (const f of fontes) {
    for (const n of f.nos) {
      if (!ts.isNumericLiteral(n)) continue;
      const cru = n.getText().replace(/_/g, ''), v = Number(cru);
      const digitos = /^0x/i.test(cru) ? cru.slice(2) : cru.replace(/e.*$/i, '').replace('.', '').replace(/^0+|0+$/g, '');
      if (digitos.length < 6 || NAO_E_HASH(v)) continue;
      if (!onde.has(v)) onde.set(v, new Map());
      if (!onde.get(v).has(f.arquivo)) onde.get(v).set(f.arquivo, linhaDe({ f, n }));
    }
  }
  return [...onde].filter(([, a]) => a.size > 1).map(([valor, a]) => ({ valor, onde: [...a].map(([arq, l]) => `${arq}:${l}`) }));
}

/** O que os utilitários oferecem: assinatura e primeira frase do comentário de cada exportação. */
export function oferta(fontes) {
  const linhas = [];
  for (const arquivo of UTILITARIOS) {
    const f = fontes.find(x => x.arquivo === arquivo);
    if (!f) continue;
    const itens = [];
    for (const st of f.sf.statements) {
      if (!st.modifiers?.some(m => m.kind === K.ExportKeyword) || ts.isTypeAliasDeclaration(st) || ts.isInterfaceDeclaration(st)) continue;
      const doc = (st.jsDoc?.at(-1)?.getText() ?? '').replace(/^\/\*\*|\*\/$/g, '').replace(/\n\s*\*/g, ' ').replace(/\s+/g, ' ').trim();
      const frase = /^.*?\.(?= |$)|^.*$/.exec(doc.replace(/ ?@\w+ .*$/, ''))[0];
      for (const d of ts.isVariableStatement(st) ? st.declarationList.declarations : [st]) {
        const fn = funcaoDe(d)?.fn;
        const params = fn ? `(${fn.parameters.map(p => p.name.getText()).join(', ')})` : '';
        itens.push(`  ${d.name.getText()}${params}${frase && ` — ${frase}`}`);
      }
    }
    linhas.push(`${curto(arquivo)}:`, ...itens);
  }
  return linhas;
}
