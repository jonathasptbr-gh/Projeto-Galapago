// Código morto por símbolo e por membro, com alcance a partir da produção.
// uso: node morto.mjs <pasta web> <saida.json>
import ts from 'typescript';
import { readFileSync, writeFileSync, readdirSync, existsSync, realpathSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';
const t0 = performance.now();
const web = realpathSync(resolve(process.argv[2]));
const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(join(web, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, web);
const prog = ts.createProgram(cfg.fileNames, { ...cfg.options, noEmit: true });
const ck = prog.getTypeChecker();
const rel = f => relative(web, f);
const fontes = prog.getSourceFiles().filter(f => !f.fileName.includes('node_modules') && !f.fileName.endsWith('.json') && rel(f.fileName)[0] !== '.');
const ehSrc = f => rel(f.fileName).startsWith('src/');
const RAIZ = new Set(['src/main.ts', 'src/prefetch_worker.ts']);

// nós: declaração de topo ou membro de classe com corpo
const nos = new Map(); // node -> info
const FN = n => ts.isMethodDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n);
function cria(node, nome, tipo, sf) {
  const l = sf.getLineAndCharacterOfPosition((node.name ?? node).getStart(sf)).line + 1;
  const o = { nome, tipo, arq: rel(sf.fileName), linha: l, src: ehSrc(sf), refs: [], leituras: [], escritas: [], vivo: false, exp: false, linhas: sf.getLineAndCharacterOfPosition(node.getEnd()).line - sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 };
  nos.set(node, o); return o;
}
const temExport = n => !!(ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Export);
for (const sf of fontes) {
  for (const s of sf.statements) {
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) { if (ts.isIdentifier(d.name)) { cria(d, d.name.text, 'const', sf).exp = temExport(d); } }
    else if (ts.isFunctionDeclaration(s) && s.name) cria(s, s.name.text, 'function', sf).exp = temExport(s);
    else if (ts.isClassDeclaration(s) && s.name) cria(s, s.name.text, 'class', sf).exp = temExport(s);
    else if (ts.isInterfaceDeclaration(s)) cria(s, s.name.text, 'interface', sf).exp = temExport(s);
    else if (ts.isTypeAliasDeclaration(s)) cria(s, s.name.text, 'type', sf).exp = temExport(s);
    else if (ts.isEnumDeclaration(s)) cria(s, s.name.text, 'enum', sf).exp = temExport(s);
  }
  // membros
  const visita = (n) => {
    if (ehSrc(sf)) {
      const pai = p => { let q = n.parent; while (q && !nos.get(q)) q = q.parent; return q ? nos.get(q).nome : '?'; };
      if ((FN(n) || ts.isPropertyDeclaration(n) || ts.isPropertySignature(n) || ts.isMethodSignature(n)) && n.name && (ts.isIdentifier(n.name) || ts.isPrivateIdentifier(n.name) || ts.isStringLiteral(n.name)) && !ts.isObjectLiteralExpression(n.parent))
        cria(n, pai() + '.' + n.name.text, FN(n) ? 'metodo' : 'campo', sf);
      else if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n) || (ts.isMethodDeclaration(n) && ts.isObjectLiteralExpression(n.parent))) && n.name && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)))
        cria(n, pai() + '.' + n.name.text, 'literal', sf);
      else if (ts.isParameter(n) && ts.isParameterPropertyDeclaration(n, n.parent) && ts.isIdentifier(n.name)) cria(n, pai() + '.' + n.name.text, 'campo', sf);
    }
    ts.forEachChild(n, visita);
  };
  visita(sf);
}
// união de membros equivalentes (interface <-> classe <-> literal com tipo contextual)
const uf = new Map(); const acha = x => { let r = x; while (uf.has(r) && uf.get(r) !== r) r = uf.get(r); return r; };
const une = (a, b) => { const x = acha(a), y = acha(b); if (x !== y) uf.set(x, y); };
const unidos = (a, b) => { if (nos.has(a) && nos.has(b)) une(nos.get(a), nos.get(b)); };
const donoDe = n => { let q = n; while (q) { const o = nos.get(q); if (o && ['const','function','class','interface','type','enum','metodo'].includes(o.tipo)) return o; q = q.parent; } return null; };
const escrita = n => { // n = expressão completa (a.b)
  let e = n; while (ts.isParenthesizedExpression(e.parent) || ts.isNonNullExpression(e.parent)) e = e.parent;
  const p = e.parent;
  if (ts.isBinaryExpression(p) && p.left === e && p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && p.operatorToken.kind <= ts.SyntaxKind.LastAssignment) return p.operatorToken.kind === ts.SyntaxKind.EqualsToken || ts.isExpressionStatement(p.parent);
  if ((ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) && (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken) && ts.isExpressionStatement(p.parent)) return true;
  return false;
};
const resolveSim = s => s && (s.flags & ts.SymbolFlags.Alias) ? ck.getAliasedSymbol(s) : s;
const nomesLidos = { prod: new Set(), teste: new Set() }; // nomes de propriedade lidos em qualquer lugar + strings
const chamadas = new Map(); // decl de função -> [{dono,args}]
const strings = []; // {txt, dono, arq}
const raizRefs = [];
const reg = (sim, dono, sf, tipo) => {
  for (const d of sim?.declarations ?? []) { const o = nos.get(d); if (o) o[tipo].push({ dono, src: ehSrc(sf), arq: rel(sf.fileName), raiz: ehSrc(sf) && (!dono || RAIZ.has(rel(sf.fileName))) }); }
  // propriedade de tipo mapeado/união
};
for (const sf of fontes) {
  const src = ehSrc(sf);
  const visita = n => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) {
      const p = n.parent; const ehNomeDecl = p.name === n && nos.has(p) && !ts.isPropertyAccessExpression(p);
      const dono = donoDe(n);
      if (ts.isShorthandPropertyAssignment(p) && p.name === n) reg(resolveSim(ck.getShorthandAssignmentValueSymbol(p)), dono, sf, 'leituras');
      if (!ehNomeDecl && !(ts.isPropertyAssignment(p) && p.name === n)) {
        const s = resolveSim(ck.getSymbolAtLocation(n));
        const acesso = ts.isPropertyAccessExpression(p) && p.name === n ? p : n;
        const w = escrita(acesso);
        if (ts.isPropertyAccessExpression(p) && p.name === n && !w) (src ? nomesLidos.prod : nomesLidos.teste).add(n.text);
        if (ts.isBindingElement(p) && (p.propertyName === n || (!p.propertyName && p.name === n)) && ts.isObjectBindingPattern(p.parent)) {
          (src ? nomesLidos.prod : nomesLidos.teste).add(n.text);
          reg(ck.getTypeAtLocation(p.parent).getProperty(n.text), dono, sf, 'leituras');
        }
        if (s) reg(s, dono, sf, w ? 'escritas' : 'leituras');
      }
    }
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      strings.push({ txt: n.text, dono: donoDe(n), arq: rel(sf.fileName), src });
      if (/^[\w]+$/.test(n.text) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n)) (src ? nomesLidos.prod : nomesLidos.teste).add(n.text);
      if (ts.isElementAccessExpression(n.parent)) reg(ck.getTypeAtLocation(n.parent.expression).getProperty(n.text), donoDe(n), sf, escrita(n.parent) ? 'escritas' : 'leituras');
    }
    if (ts.isObjectLiteralExpression(n)) {
      const ct = ck.getContextualType(n);
      if (ct) for (const pr of n.properties) if (pr.name && nos.has(pr) && (ts.isIdentifier(pr.name) || ts.isStringLiteral(pr.name)))
        for (const t of ct.isUnion() ? ct.types : [ct]) for (const d of t.getProperty(pr.name.text)?.declarations ?? []) unidos(pr, d);
    }
    if (ts.isClassDeclaration(n) && n.heritageClauses) for (const h of n.heritageClauses) for (const t of h.types) {
      const b = ck.getTypeAtLocation(t);
      for (const m of n.members) if (m.name && nos.has(m)) for (const d of b.getProperty(m.name.getText(sf))?.declarations ?? []) { if (nos.has(d)) unidos(m, d); else nos.get(m).externo = true; }
    }
    // conversão estrutural: argumento/retorno/atribuição de um tipo nosso a outro tipo nosso
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const sig = ck.getResolvedSignature(n); const d = sig?.declaration;
      if (d) { if (!chamadas.has(d)) chamadas.set(d, []); chamadas.get(d).push({ dono: donoDe(n), src, args: n.arguments ?? [], raiz: src && (!donoDe(n) || RAIZ.has(rel(sf.fileName))) }); }
    }
    ts.forEachChild(n, visita);
  };
  visita(sf);
}
// uniões estruturais: expressão com tipo contextual diferente do próprio
for (const sf of fontes) if (ehSrc(sf)) {
  const visita = n => {
    if (ts.isExpression(n) && !ts.isObjectLiteralExpression(n) && (ts.isIdentifier(n) || ts.isPropertyAccessExpression(n) || ts.isCallExpression(n) || n.kind === ts.SyntaxKind.ThisKeyword)) {
      const p = n.parent;
      const alvo = (ts.isCallExpression(p) || ts.isNewExpression(p)) && p.arguments?.includes(n) || ts.isReturnStatement(p) || ts.isVariableDeclaration(p) && p.initializer === n || ts.isPropertyAssignment(p) && p.initializer === n || ts.isShorthandPropertyAssignment(p) || ts.isArrowFunction(p) || ts.isBinaryExpression(p) && p.right === n || ts.isConditionalExpression(p);
      if (alvo) {
        const ct = ck.getContextualType(n) ?? (ts.isBinaryExpression(p) ? ck.getTypeAtLocation(p.left) : null);
        const t = ck.getTypeAtLocation(n);
        if (ct && ct !== t) for (const c of ct.isUnion() ? ct.types : [ct]) if (c.flags & ts.TypeFlags.Object) for (const cp of c.getProperties().slice(0, 80)) { const tp = t.getProperty(cp.name); if (tp && tp !== cp) for (const a of tp.declarations ?? []) for (const b of cp.declarations ?? []) unidos(a, b); }
      }
    }
    ts.forEachChild(n, visita);
  };
  visita(sf);
}
// grupos
const grupo = new Map(); for (const o of nos.values()) { const r = acha(o); if (!grupo.has(r)) grupo.set(r, []); grupo.get(r).push(o); }
// alcance
const todas = [...nos.values()];
const TOPO = new Set(['const', 'function', 'class', 'interface', 'type', 'enum', 'metodo']);
let mudou = true;
const vivaRef = r => r.src && (r.raiz || r.dono?.vivo);
for (const o of todas) if (RAIZ.has(o.arq) && o.tipo !== 'campo' && o.tipo !== 'literal') o.vivo = true;
while (mudou) { mudou = false; for (const g of grupo.values()) { if (g.every(o => o.vivo)) continue;
  if (g.some(o => o.leituras.some(r => vivaRef(r) && r.dono !== o) || (o.tipo !== 'campo' && o.tipo !== 'literal' && o.tipo !== 'metodo' && o.escritas.some(r => vivaRef(r) && r.dono !== o))|| (o.tipo==='metodo' && o.externo) )) { for (const o of g) if (!o.vivo) { o.vivo = true; mudou = true; } } } }
const fmt = o => ({ nome: o.nome, tipo: o.tipo, arq: o.arq, linha: o.linha, linhas: o.linhas, exp: o.exp, leSrc: o.leituras.filter(r => r.src && r.dono !== o).length, leTeste: o.leituras.filter(r => !r.src).length, esc: o.escritas.length });
const topo = [], metodo = [], campo = [];
for (const g of grupo.values()) for (const o of g) if (o.src && !o.vivo) {
  const f = fmt(o); f.leTeste = g.reduce((s, x) => s + x.leituras.filter(r => !r.src).length, 0);
  const nm = o.nome.split('.').pop(); f.nomeLido = nomesLidos.prod.has(nm);
  if (o.tipo === 'metodo') metodo.push(f); else if (TOPO.has(o.tipo)) topo.push(f);
  else { let q = o; f.donoVivo = true; campo.push(f); }
}
const vivoTopo = new Map(todas.filter(o => o.src && !o.nome.includes('.')).map(o => [o.arq + ':' + o.nome, o.vivo]));
for (const f of [...campo, ...metodo]) f.donoVivo = vivoTopo.get(f.arq + ':' + f.nome.split('.')[0]) ?? true;
// parâmetros: opcional nunca passado / sempre o mesmo literal
const params = [];
for (const [d, cs] of chamadas) { const sf = d.getSourceFile(); if (!sf || !ehSrc(sf) || sf.fileName.includes('node_modules')) continue;
  const o = donoDe(d) ; if (!d.body || (nos.get(d) && !nos.get(d).vivo)) continue;
  const viv = cs.filter(vivaRef); if (!viv.length || viv.some(c => c.args.some(a => ts.isSpreadElement(a)))) continue;
  const usos = nos.get(d); if (usos && usos.leituras.filter(r => vivaRef(r)).length > viv.length) continue; // passada como valor
  d.parameters?.forEach((p, i) => { const nome = (o?.nome ?? '?') + '(' + p.name.getText(sf) + ')';
    const l = sf.getLineAndCharacterOfPosition(p.getStart(sf)).line + 1;
    if ((p.questionToken || p.initializer) && viv.every(c => c.args.length <= i || c.args[i].getText() === 'undefined')) params.push({ nome, arq: rel(sf.fileName), linha: l, tipo: 'nunca passado', n: viv.length });
    else { const v = new Set(viv.map(c => c.args[i] ? (ts.isLiteralExpression(c.args[i]) || [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(c.args[i].kind) ? c.args[i].getText() : '#' + Math.random()) : 'undefined')); if (v.size === 1 && ![...v][0].startsWith('#') && viv.length >= 2) params.push({ nome, arq: rel(sf.fileName), linha: l, tipo: 'sempre ' + [...v][0].slice(0, 20), n: viv.length }); }
  }); }
// GLSL
const semCom = s => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
const vs = strings.filter(s => s.src && (!s.dono || s.dono.vivo)).map(s => ({ ...s, txt: semCom(s.txt) }));
const conta = new Map(); for (const s of vs) for (const w of s.txt.match(/[A-Za-z_]\w*/g) ?? []) conta.set(w, (conta.get(w) ?? 0) + 1);
const contaArq = new Map(); for (const s of vs) for (const w of s.txt.match(/[A-Za-z_]\w*/g) ?? []) contaArq.set(s.arq + ' ' + w, (contaArq.get(s.arq + ' ' + w) ?? 0) + 1);
const glsl = []; const decls = new Map(), defs = new Map();
for (const s of vs) { for (const m of s.txt.matchAll(/\b(uniform|varying|attribute)\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+([^;]+);/g)) for (const nm of m[2].split(',')) { const k = nm.replace(/\[.*/, '').trim(); if (/^\w+$/.test(k)) { const e = decls.get(k) ?? { q: m[1], n: 0, arqs: new Map() }; e.n++; e.arqs.set(s.arq, (e.arqs.get(s.arq) ?? 0) + 1); decls.set(k, e); } }
  for (const m of s.txt.matchAll(/(?:^|[\n;}])\s*(?:float|int|bool|void|vec[234]|mat[234])\s+(\w+)\s*\(/g)) { const e = defs.get(m[1]) ?? { n: 0, arq: s.arq }; e.n++; defs.set(m[1], e); } }
for (const [k, e] of decls) { if (conta.get(k) === e.n) glsl.push({ tipo: e.q + ' sem leitor', nome: k, arq: [...e.arqs.keys()].join(',') }); else for (const [a, n] of e.arqs) if (contaArq.get(a + ' ' + k) === n) glsl.push({ tipo: e.q + ' sem leitor no arquivo', nome: k, arq: a }); }
for (const [k, e] of defs) if (k !== 'main' && conta.get(k) === e.n) glsl.push({ tipo: 'função sem chamada', nome: k, arq: e.arq });
// uniforms JS ({ value: … }) que nenhum GLSL cita
for (const [n, o] of nos) if (o.tipo === 'literal' && ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.initializer) && n.initializer.properties.length === 1 && n.initializer.properties[0].name?.getText() === 'value') { const nm = o.nome.split('.').pop(); if (!conta.has(nm)) glsl.push({ tipo: 'uniform JS sem GLSL', nome: nm, arq: o.arq, linha: o.linha }); }
// chaves JSON
const json = []; const nomesSrc = new Set(nomesLidos.prod); for (const o of nos.values()) if (o.src && (o.tipo === 'campo')) {/* declarar não é ler */}
for (const sf of prog.getSourceFiles()) if (sf.fileName.endsWith('.json') && !sf.fileName.includes('node_modules')) { const v = (o, c) => { if (Array.isArray(o)) o.forEach(x => v(x, c)); else if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) { if (!k.startsWith('_') && !nomesSrc.has(k)) json.push({ nome: c + k, arq: rel(sf.fileName) }); if (!k.startsWith('_')) v(x, c + k + '.'); } }; v(JSON.parse(sf.text), ''); }
const js = [...new Map(json.map(j => [j.arq + j.nome, j])).values()];
const seg = ((performance.now() - t0) / 1000).toFixed(1);
writeFileSync(process.argv[3], JSON.stringify({ seg, topo, metodo, campo, params, glsl, json: js }, null, 0));
const c = (a, f) => a.filter(f).length;
console.log(web.split('/').at(-2), seg + 's', 'nós', todas.length, '| topo morto', topo.length, '(sem leitor algum', c(topo, x => !x.leSrc && !x.leTeste), ', só teste', c(topo, x => !x.leSrc && x.leTeste), ', por arrasto', c(topo, x => x.leSrc), ') linhas', topo.filter(x=>!['type','interface'].includes(x.tipo)).reduce((s, x) => s + x.linhas, 0), '| métodos', c(metodo, x => x.donoVivo), '| campos dono vivo', c(campo, x => x.donoVivo), 'nome nunca lido', c(campo, x => x.donoVivo && !x.nomeLido), '| params', params.length, '| glsl', glsl.length, '| json', js.length);
