// Guardião de chaves (experimento). uso: node chaves.mjs <worktree>
import ts from 'typescript';
import fs from 'node:fs'; import path from 'node:path';
const raiz=process.argv[2]; const t0=performance.now(); const R=f=>path.join(raiz,f);
const anda=(d,o=[])=>{for(const e of fs.readdirSync(R(d),{withFileTypes:true})){if(e.name==='node_modules'||e.name==='dist')continue;const p=d+'/'+e.name;if(e.isDirectory())anda(p,o);else if(/\.(ts|mjs)$/.test(p))o.push(p);}return o;};
const src=anda('web/src'), outros=[...anda('web/tests'),...anda('web/e2e'),...anda('tools')];
const parse=f=>ts.createSourceFile(f,fs.readFileSync(R(f),'utf8'),ts.ScriptTarget.Latest,true);
const K=ts.SyntaxKind; const nomeProp=n=>ts.isPropertyAccessExpression(n)?n.name.text:(ts.isElementAccessExpression(n)&&ts.isStringLiteral(n.argumentExpression)?n.argumentExpression.text:null);
// 1. OTIM: chaves, valor e marca do comentário
const o=parse('web/src/otim.ts'); const chaves=new Map();
const vis=n=>{ if(ts.isVariableDeclaration(n)&&n.name.getText()==='OTIM'){ let x=n.initializer; while(!ts.isObjectLiteralExpression(x)) x=x.expression; for(const p of x.properties){ const doc=(ts.getLeadingCommentRanges(o.text,p.pos)??[]).map(c=>o.text.slice(c.pos,c.end)).join('\n'); chaves.set(p.name.getText(),{valor:p.initializer.getText(),marca:/\[(medição|escolha|reserva)/.exec(doc)?.[1]??null,escreve:new Set(),le:new Set(),doc}); } } ts.forEachChild(n,vis); }; vis(o);
// 2. quem escreve e quem lê
const atrib=n=>{ const p=n.parent; return p&&ts.isBinaryExpression(p)&&p.left===n&&p.operatorToken.kind>=K.FirstAssignment&&p.operatorToken.kind<=K.LastAssignment; };
for(const [grupo,fs_] of [['src',src],['fora',outros]]) for(const f of fs_){ if(f==='web/src/otim.ts')continue; const s=parse(f);
  const v=n=>{ const nm=nomeProp(n); if(nm&&/^(OTIM|[\w.]*\.otim|otim)$/.test(n.expression.getText())&&chaves.has(nm)){ (atrib(n)?chaves.get(nm).escreve:chaves.get(nm).le).add((grupo==='src'?'':'~')+f.split('/').pop()); }
    // objeto literal passado a trocarOtim({...}) / Object.assign(OTIM, {...}) / chaves: {...}
    if(ts.isPropertyAssignment(n)||ts.isShorthandPropertyAssignment(n)){ const nm2=n.name.getText().replace(/['"]/g,''); if(chaves.has(nm2)&&n.initializer&&/^(true|false)$/.test(n.initializer.getText())) chaves.get(nm2).escreve.add((grupo==='src'?'':'~')+f.split('/').pop()); }
    ts.forEachChild(n,v); }; v(s); }
const soSrc=s=>[...s].filter(x=>!x.startsWith('~'));
// 3. interruptores fora do OTIM: export const X = {campo: true|false} ou let modo; nunca atribuídos em src
const fixos=[]; const decl=new Map(); const asts=new Map(src.map(f=>[f,parse(f)])); const astsT=new Map(outros.map(f=>[f,parse(f)]));
for(const [f,s] of asts){ if(f==='web/src/otim.ts')continue; for(const st of s.statements){ if(!ts.isVariableStatement(st))continue; for(const d of st.declarationList.declarations){ let x=d.initializer; if(!x)continue; while(x&&(ts.isAsExpression(x)||ts.isSatisfiesExpression(x)||ts.isParenthesizedExpression(x)))x=x.expression; if(ts.isObjectLiteralExpression(x)&&!/as const$/.test(d.initializer.getText())&&!/Readonly/.test(d.type?.getText()??'')) for(const p of x.properties) if(ts.isPropertyAssignment(p)&&/^(true|false|'[^']*')$/.test(p.initializer.getText())) decl.set(d.name.getText()+'.'+p.name.getText(),{f,linha:s.getLineAndCharacterOfPosition(p.getStart()).line+1,valor:p.initializer.getText(),w:new Set(),r:0,wt:new Set()}); else {} 
  else if(!(st.declarationList.flags&ts.NodeFlags.Const)&&/^(true|false|'[^']*')$/.test(x.getText())) decl.set(d.name.getText(),{f,linha:s.getLineAndCharacterOfPosition(d.getStart()).line+1,valor:x.getText(),w:new Set(),r:0,wt:new Set(),local:true}); } } }
const varre=(m,campo)=>{ for(const [f,s] of m){ const v=n=>{ let nm=null; if(ts.isPropertyAccessExpression(n)) nm=n.expression.getText()+'.'+n.name.text; else if(ts.isIdentifier(n)&&!ts.isPropertyAccessExpression(n.parent)) nm=n.text; const d=nm&&decl.get(nm); if(d&&(!d.local||f===d.f)){ if(atrib(n)) d[campo].add(f.split('/').pop()); else if(campo==='w')d.r++; }
   if(campo==='w'&&ts.isCallExpression(n)&&n.expression.getText()==='Object.assign'){const a=n.arguments[0]?.getText(); for(const [k,d2] of decl) if(k.startsWith(a+'.')) d2.w.add('assign'); }
   ts.forEachChild(n,v);}; v(s);} }; varre(asts,'w'); varre(astsT,'wt');
for(const [k,d] of decl) if(!d.w.size&&d.r) fixos.push({k,...d,wt:[...d.wt]});
// 4. escrita só dentro de função exportada que src não chama (setter morto)
const chamados=new Map(); for(const [f,s] of asts){const v=n=>{ if(ts.isIdentifier(n)&&!ts.isImportSpecifier(n.parent)&&!ts.isExportSpecifier(n.parent)&&!(ts.isFunctionDeclaration(n.parent)&&n.parent.name===n)) chamados.set(n.text,(chamados.get(n.text)??0)+1); ts.forEachChild(n,v);};v(s);}
const setMorto=[]; for(const [f,s] of asts) for(const st of s.statements) if(ts.isFunctionDeclaration(st)&&st.modifiers?.some(m=>m.kind===K.ExportKeyword)&&/^(definir|set|trocar|ligar|usar)/.test(st.name.text)&&!chamados.get(st.name.text)) setMorto.push(st.name.text+' '+f+':'+(s.getLineAndCharacterOfPosition(st.getStart()).line+1));
// 5. preferências (galapago-*): lidas/gravadas
const pref=new Map(); for(const [f,s] of asts){const v=n=>{ if((ts.isStringLiteral(n)||n.kind===K.NoSubstitutionTemplateLiteral)&&/^galapago-[\w-]+$/.test(n.text)) (pref.get(n.text)??pref.set(n.text,[]).get(n.text)).push(f.split('/').pop()+':'+(s.getLineAndCharacterOfPosition(n.getStart()).line+1)); ts.forEachChild(n,v);};v(s);}
// 6. botões do index.html sem uso e botões do código sem html
const html=fs.readFileSync(R('web/index.html'),'utf8'); const ids=[...html.matchAll(/<button[^>]*\bid="([\w-]+)"/g)].map(m=>m[1]); let tudo=src.map(f=>fs.readFileSync(R(f),'utf8')).join('\n');
const orf=ids.filter(i=>!new RegExp(`['"\`#]${i}\\b`).test(tudo)); const idsTodos=new Set([...html.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]));
const pede=[...tudo.matchAll(/getElementById\('([\w-]+)'\)|botao: '([\w-]+)'/g)].map(m=>m[1]??m[2]).filter(i=>!idsTodos.has(i)&&!new RegExp(`\\.id = '${i}'|id="${i}"`).test(tudo));
console.log('#',raiz,((performance.now()-t0)/1000).toFixed(1)+'s','chaves OTIM',chaves.size,'botões html',ids.length);
const L=[...chaves];
console.log('A sem ninguém em web/src que a troque:',L.filter(([,c])=>!soSrc(c.escreve).length).map(([k,c])=>k+(c.escreve.size?`(${[...c.escreve]})`:'')).join(', '));
console.log('B sem leitor em src:',L.filter(([,c])=>!soSrc(c.le).length).map(([k])=>k).join(', '));
console.log('C sem marca de estado e trocável:',L.filter(([,c])=>!c.marca&&soSrc(c.escreve).length).map(([k])=>k).join(', '));
console.log('C2 marca × alcance:',L.filter(([,c])=>c.marca).map(([k,c])=>`${k}[${c.marca}|${c.valor}|${soSrc(c.escreve)}]`).join(', '));
console.log('D interruptor fora do OTIM fixo em src:'); for(const x of fixos) console.log('  ',x.k,x.valor,x.f+':'+x.linha,'leituras',x.r,'trocado em teste:',x.wt.join(',')||'-');
console.log('E setter exportado sem chamador:',setMorto.join(' ; '));
console.log('F preferência citada 1×:',[...pref].filter(([,v])=>v.length===1).map(([k,v])=>k+' '+v).join(' ; '));
console.log('G botão html sem código:',orf.join(', '),'| código pede id ausente:',[...new Set(pede)].join(', '));
