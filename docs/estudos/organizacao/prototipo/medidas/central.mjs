// Pontos do main.ts por sistema: linhas e funções/blocos de topo que citam o identificador.
import { createRequire } from 'node:module'; import fs from 'node:fs';
const W='/home/user/Projeto-Galapago/web';const ts=createRequire(W+'/package.json')('typescript');
const t=fs.readFileSync(W+'/src/main.ts','utf8');const sf=ts.createSourceFile('main.ts',t,99,true);const ln=p=>sf.getLineAndCharacterOfPosition(p).line+1;
const nome=s=>ts.isFunctionDeclaration(s)?s.name.text+'()':ts.isVariableStatement(s)?s.declarationList.declarations.map(d=>d.name.getText()).join(','):ts.isImportDeclaration(s)?'import':'topo:'+ln(s.getStart());
const ids=process.argv.slice(2);const all=new Map();
for(const s of sf.statements){const v=n=>{if(ts.isIdentifier(n)&&ids.includes(n.text)&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)&&!(ts.isPropertyAssignment(n.parent)&&n.parent.name===n)){const m=all.get(n.text)??all.set(n.text,{l:new Set(),b:new Map()}).get(n.text);const k=ln(n.getStart());m.l.add(k);const b=nome(s);m.b.set(b,[...(m.b.get(b)??[]),k])}ts.forEachChild(n,v)};v(s)}
for(const[i,m]of all)console.log(`${i}: ${m.l.size} linhas, ${m.b.size} blocos de topo -> ${[...m.b].map(([b,k])=>b+':'+k.slice(0,6).join(',')).join(' | ')}`);
