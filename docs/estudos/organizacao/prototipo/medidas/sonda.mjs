// Sonda: acrescenta um id a cada união (só na memória) e lista os erros do compilador; depois lista os lugares que escrevem os ids irmãos.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const R='/home/user/Projeto-Galapago', W=R+'/web'; const ts=createRequire(W+'/package.json')('typescript');
const cfg=ts.getParsedCommandLineOfConfigFile(W+'/tsconfig.json',{noEmit:true,incremental:false,noUnusedLocals:false,noUnusedParameters:false},{...ts.sys,onUnRecoverableConfigFileDiagnostic(){}});
const S={
 cacador:{ids:['carnivoro','herbivoro'],novo:'sonda',ed:[['web/src/sim/cacadores.ts',"export type Especie = 'carnivoro' | 'herbivoro';","export type Especie = 'carnivoro' | 'herbivoro' | 'sonda';"],['web/src/sim/cacadores.ts',"= ['carnivoro', 'herbivoro'];","= ['carnivoro', 'herbivoro', 'sonda'];"]]},
 micro:{ids:['insetos','cigarra','rato','passaro','sapo','peixe'],novo:'sonda',ed:[['web/src/sim/microfauna.ts',"| 'sapo' | 'peixe';","| 'sapo' | 'peixe' | 'sonda';"],['web/src/sim/microfauna.ts',"'sapo', 'peixe'];\n","'sapo', 'peixe', 'sonda'];\n"]]},
 cena:{ids:['vagalume','borboleta','libelula','esquilo'],novo:'sonda',ed:[['web/src/sim/cenario_vivo.ts',"| 'esquilo';","| 'esquilo' | 'sonda';"],['web/src/sim/cenario_vivo.ts',"'libelula', 'esquilo'];","'libelula', 'esquilo', 'sonda'];"]]},
 habilidade:{ids:['fogo','cratera','agua','vento'],novo:'sonda',ed:[['web/src/sim/marca.ts',"export type Habilidade = 'fogo' | 'cratera' | 'agua' | 'vento';","export type Habilidade = 'fogo' | 'cratera' | 'agua' | 'vento' | 'sonda';"],['web/src/sim/marca.ts',"= ['fogo', 'cratera', 'agua', 'vento'];","= ['fogo', 'cratera', 'agua', 'vento', 'sonda'];"]]},
 elemento:{ids:['fogo','agua','vento','cratera'],novo:'sonda',ed:[['web/src/sim/fases.ts',"export type Elemento = 'fogo' | 'agua' | 'vento' | 'cratera';","export type Elemento = 'fogo' | 'agua' | 'vento' | 'cratera' | 'sonda';"],['web/src/sim/fases.ts',"= ['fogo', 'agua', 'vento', 'cratera'];","= ['fogo', 'agua', 'vento', 'cratera', 'sonda'];"]]},
};
const cache=new Map();
function prog(ov,old){const h=ts.createCompilerHost(cfg.options,true);const g=h.getSourceFile.bind(h);
 h.getSourceFile=(f,l)=>{const t=ov.get(path.resolve(f));if(t!==undefined)return ts.createSourceFile(f,t,l,true);if(!cache.has(f))cache.set(f,g(f,l));return cache.get(f)};
 return ts.createProgram(cfg.fileNames,cfg.options,h,old)}
const rel=f=>path.relative(R,f);
const base=prog(new Map());const db=ts.getPreEmitDiagnostics(base).length;console.log('arquivos raiz',cfg.fileNames.length,'erros base',db);
for(const [n,s] of Object.entries(S)){const ov=new Map();for(const[f,a,b]of s.ed){const p=path.join(R,f);const t=ov.get(p)??fs.readFileSync(p,'utf8');if(t.split(a).length!==2){console.log('EDICAO NAO UNICA',n,f,a);continue}ov.set(p,t.replace(a,b))}
 const p=prog(ov,base);const d=ts.getPreEmitDiagnostics(p);console.log(`\n== ${n}: ${d.length} erros em ${new Set(d.map(x=>x.file?.fileName)).size} arquivos`);
 for(const x of d){const l=x.file.getLineAndCharacterOfPosition(x.start).line+1;console.log(' ',rel(x.file.fileName)+':'+l,'TS'+x.code,ts.flattenDiagnosticMessageText(x.messageText,' ').slice(0,130))}}
// lugares escritos
const ck=base.getTypeChecker();
function opc(t){if(!t)return[];const o=new Set();for(const u of t.isUnion?.()?t.types:[t]){if(u.isStringLiteral?.())o.add(u.value)}return[...o]}
for(const [n,s] of Object.entries(S)){if(n==='elemento')continue;const min=+(process.argv[2]??2);console.log(`\n## lugares ${n}`);const cont={};
 for(const sf of base.getSourceFiles()){if(!sf.fileName.startsWith(W+'/src/'))continue;const v=(nd)=>{let set=null,id=null;
  if(ts.isStringLiteral(nd)&&s.ids.includes(nd.text)){id=nd.text;const pa=nd.parent;let t;
    if(ts.isBinaryExpression(pa)){t=ck.getTypeAtLocation(pa.left===nd?pa.right:pa.left);if(pa.operatorToken.kind===ts.SyntaxKind.BarEqualsToken)t=null}
    else if(ts.isLiteralTypeNode(pa)){const u=ts.isUnionTypeNode(pa.parent)?ck.getTypeAtLocation(pa.parent):null;t=u}
    else if(ts.isElementAccessExpression(pa)){set=ck.getTypeAtLocation(pa.expression).getProperties().map(q=>q.name)}
    else if(ts.isCaseClause(pa))t=ck.getTypeAtLocation(pa.parent.parent.expression)
    else t=ck.getContextualType(nd);
    if(!set){set=opc(t); if(!set.length){const c=ts.isArrayLiteralExpression(pa)?pa.elements.filter(ts.isStringLiteral).map(e=>e.text):null;if(c)set=c}}}
  else if(ts.isPropertyAccessExpression(nd)&&s.ids.includes(nd.name.text)){id=nd.name.text;const t=ck.getNonNullableType(ck.getTypeAtLocation(nd.expression));set=t.getProperties().map(q=>q.name)}
  else if((ts.isPropertyAssignment(nd)||ts.isPropertySignature(nd)||ts.isShorthandPropertyAssignment(nd))&&nd.name&&s.ids.includes(nd.name.text??'')){id=nd.name.text;set=nd.parent.members?nd.parent.members.map(m=>m.name?.text):nd.parent.properties.map(m=>m.name?.text)}
  if(id&&set&&s.ids.filter(i=>set.includes(i)).length>=min){const l=sf.getLineAndCharacterOfPosition(nd.getStart()).line;const k=rel(sf.fileName);(cont[k]??=new Map()).set(l+1,sf.text.split('\n')[l].trim().slice(0,150))}
  ts.forEachChild(nd,v)};v(sf)}
 for(const[k,m]of Object.entries(cont)){console.log(k,m.size,'linhas');for(const[l,t]of m)console.log('   ',l,t)}}
