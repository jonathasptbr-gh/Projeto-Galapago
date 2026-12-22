// node detector.mjs <raiz web> <saida.json> [src|src,tests]
import ts from 'typescript'; import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import vm from 'vm';
const t0=performance.now(); const [,, raiz, saida, dirs='src']=process.argv;
const arqs=[]; const anda=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name==='node_modules'||e.name==='data'||e.name==='public')continue;const p=path.join(d,e.name);e.isDirectory()?anda(p):/\.(ts|mjs)$/.test(e.name)&&!/\.d\.ts$/.test(e.name)&&arqs.push(p)}};
dirs.split(',').forEach(d=>anda(path.join(raiz,d)));
const K=ts.SyntaxKind; const h=s=>crypto.createHash('md5').update(s).digest('hex').slice(0,12);
const funcs=[],decls=[],inline=[],glsl=[],nums=[];
const DONO={hermite:/sim\/rng\.ts$/,clamp01:/sim\/rng\.ts$/,clamp:/sim\/rng\.ts$/,cfgnum:/sim\/cfg\.ts$/,cfgreg:/sim\/cfg\.ts$/};
const sem=n=>{while(ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isNonNullExpression(n)||ts.isSatisfiesExpression?.(n))n=n.expression;return n};
function normal(fn,solto){ // serializa parâmetros+corpo sem tipos; locais viram posição
  const loc=new Map(); const decl=n=>{if(ts.isIdentifier(n)){if(!loc.has(n.text))loc.set(n.text,'$'+loc.size)}else n.elements?.forEach(e=>e.name&&decl(e.name))};
  fn.parameters.forEach(p=>decl(p.name)); let nn=0; const livres=new Set();
  const col=n=>{if((ts.isVariableDeclaration(n)||ts.isParameter(n))&&n.name)decl(n.name);if(ts.isFunctionDeclaration(n)&&n.name)decl(n.name);ts.forEachChild(n,col)}; if(fn.body)col(fn.body);
  const s=n=>{ if(!n||ts.isTypeNode(n)||ts.isTypeParameterDeclaration(n)||n.kind===K.ExportKeyword)return ''; n=sem(n); nn++;
    if(ts.isIdentifier(n)){const p=n.parent; const prop=(ts.isPropertyAccessExpression(p)&&p.name===n)||(ts.isPropertyAssignment(p)&&p.name===n);
      if(prop)return '.'+n.text; if(loc.has(n.text))return loc.get(n.text); livres.add(n.text); if(solto){loc.set(n.text,'$'+loc.size);return loc.get(n.text)} return n.text}
    if(ts.isNumericLiteral(n))return '#'+Number(n.text); if(ts.isStringLiteralLike(n))return JSON.stringify(n.text);
    if(ts.isTemplateHead(n)||ts.isTemplateMiddle(n)||ts.isTemplateTail(n))return '`'+n.text;
    if(ts.isBlock(n)&&n.statements.length===1&&n.parent===fn&&ts.isReturnStatement(n.statements[0])&&n.statements[0].expression)return s(n.statements[0].expression);
    let r='('+n.kind; if(ts.isBinaryExpression(n))r+='o'+n.operatorToken.kind; if(ts.isPrefixUnaryExpression(n)||ts.isPostfixUnaryExpression(n))r+='u'+n.operator; if(ts.isVariableDeclarationList(n))r+='';
    ts.forEachChild(n,c=>{const x=s(c);if(x)r+=' '+x}); return r+')'};
  const pre=fn.parameters.map(p=>(p.initializer?'='+s(p.initializer):'_')).join(''); return {txt:pre+s(fn.body),nos:nn,livres:[...livres]}}
const PROBE=[-3,-1,-.25,0,.1,.3,.5,.75,1,1.7,4];
function comport(fn,sf,livres,nome){ // digital: resultado em pontos fixos (só função numérica fechada)
  const np=fn.parameters.length; if(np<1||np>4||livres.some(x=>!['Math','Number'].includes(x)))return null;
  if(fn.parameters.some(p=>!ts.isIdentifier(p.name)||p.initializer||(p.type&&p.type.kind!==K.NumberKeyword)))return null;
  let js; try{js=ts.transpile('('+(ts.isMethodDeclaration(fn)?'function '+fn.getText(sf).replace(/^\s*(private|public|static|protected|override)\s+/g,''):fn.getText(sf).replace(/^export\s+(default\s+)?/,''))+')',{target:99})}catch{return null}
  try{const f=vm.runInNewContext(js,{Math,Number},{timeout:50}); let o='';const n=np===1?PROBE.length:60;let dif=new Set();
    for(let i=0;i<n;i++){const a=np===1?[PROBE[i]]:Array.from({length:np},(_,k)=>PROBE[(i*(k*2+3)+k*5+((i/11)|0)*(k+1))%PROBE.length]);let r=f(...a);if(typeof r!=='number')return null;r=Number.isFinite(r)?r.toPrecision(9):'x';dif.add(r);o+=r+','}
    return dif.size>=3?np+':'+h(o):null}catch{return null}}
for(const a of arqs){const txt=fs.readFileSync(a,'utf8');const rel=path.relative(raiz,a);const sf=ts.createSourceFile(a,txt,ts.ScriptTarget.Latest,true);const L=n=>sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1,LF=n=>sf.getLineAndCharacterOfPosition(n.end).line+1;
  const txtN=n=>sem(n).getText(sf).replace(/\s+/g,''); const num=n=>{n=sem(n);return ts.isNumericLiteral(n)?+n.text:NaN};
  const ehMath=(n,f)=>{n=sem(n);return ts.isCallExpression(n)&&n.expression.getText(sf)==='Math.'+f&&n.arguments.length===2};
  const fat=n=>{n=sem(n);return ts.isBinaryExpression(n)&&n.operatorToken.kind===K.AsteriskToken?[...fat(n.left),...fat(n.right)]:[n]};
  const emLinha=(tipo,n)=>inline.push({tipo,arq:rel,l:L(n),lf:LF(n),dono:!!DONO[tipo]?.test(rel),t:n.getText(sf).slice(0,90)});
  const v=(n,prof)=>{
    let nome=null,fn=null; if(ts.isFunctionDeclaration(n)&&n.body){nome=n.name?.text;fn=n} else if(ts.isMethodDeclaration(n)&&n.body){nome=n.name.getText(sf);fn=n}
    else if(ts.isVariableDeclaration(n)&&n.initializer&&(ts.isArrowFunction(n.initializer)||ts.isFunctionExpression(n.initializer))){nome=n.name.getText(sf);fn=n.initializer}
    else if(ts.isPropertyAssignment(n)&&ts.isArrowFunction(n.initializer)){nome=n.name.getText(sf);fn=n.initializer}
    if(fn){const A=normal(fn,false),B=normal(fn,true);const m=ts.isMethodDeclaration(n)||ts.isPropertyAssignment(n);funcs.push({nome,arq:rel,l:L(n),lf:LF(n),topo:!m&&prof===0,metodo:m,exp:/^export/.test(n.getText(sf))||/^export/.test(n.parent?.parent?.getText?.(sf)??''),nos:A.nos,a:h(A.txt),b:h(B.txt),c:comport(fn,sf,A.livres,nome)})}
    else if(ts.isVariableDeclaration(n)&&prof===0&&ts.isIdentifier(n.name))decls.push({nome:n.name.text,k:'const',arq:rel,l:L(n),v:h((n.initializer?.getText(sf)??'').replace(/\s+/g,''))});
    if((ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n))&&prof===0)decls.push({nome:n.name.text,k:'tipo',arq:rel,l:L(n),v:h(n.getText(sf).replace(/\s+|export|\/\*.*?\*\//gs,''))});
    if(ts.isBinaryExpression(n)&&n.operatorToken.kind===K.AsteriskToken&&!(ts.isBinaryExpression(n.parent)&&n.parent.operatorToken.kind===K.AsteriskToken)){const f=fat(n);for(const x of f){if(ts.isBinaryExpression(x)&&x.operatorToken.kind===K.MinusToken&&num(x.left)===3){const g=fat(x.right);if(g.length===2&&g.some(y=>num(y)===2)){const u=txtN(g.find(y=>num(y)!==2)??g[0]);if(f.filter(y=>txtN(y)===u).length>=2)emLinha('hermite',n)}}}}
    if(ehMath(n,'max')||ehMath(n,'min')){const ou=n.expression.getText(sf)==='Math.max'?'min':'max';const i=n.arguments.findIndex(x=>ehMath(x,ou));if(i>=0){const e=n.arguments[1-i],m=sem(n.arguments[i]).arguments;const ns=[num(e),num(m[0]),num(m[1])].filter(x=>!isNaN(x));emLinha(ns.includes(0)&&ns.includes(1)?'clamp01':'clamp',n)}}
    if(ts.isConditionalExpression(n)&&ts.isConditionalExpression(sem(n.whenFalse))){const c=sem(n.condition),q=sem(n.whenFalse),c2=sem(q.condition);if(ts.isBinaryExpression(c)&&ts.isBinaryExpression(c2)&&/^[<>]=?$/.test(c.operatorToken.getText(sf))&&/^[<>]=?$/.test(c2.operatorToken.getText(sf))&&txtN(c.left)===txtN(c2.left)&&[txtN(q.whenTrue),txtN(q.whenFalse)].includes(txtN(c.left))&&txtN(n.whenTrue)===txtN(c.right))emLinha(num(n.whenTrue)===0||num(n.whenTrue)===1?'clamp01':'clamp',n)}
    if(ts.isConditionalExpression(n)){const c=n.condition.getText(sf);if(/typeof .+=== 'number'/.test(c)&&/isFinite/.test(c)&&c.length<160)emLinha('cfgnum',n);if(/typeof .+=== 'object'/.test(c)&&/Array\.isArray/.test(c))emLinha('cfgreg',n)}
    if(ts.isNumericLiteral(n)){const s=n.getText(sf).replace(/_/g,'');const dig=(/^0x/i.test(s)?s.slice(2):s.replace(/e.*$/i,'').replace('.','').replace(/^0+|0+$/g,''));if(dig.length>=6&&![4294967296,4294967295,2147483647,16777216,16777215].includes(+s))nums.push({v:+s,arq:rel,l:L(n)})}
    if((ts.isTemplateExpression(n)||ts.isNoSubstitutionTemplateLiteral(n)||ts.isStringLiteral(n))&&/\b(vec[234]|float|gl_|uniform)\b/.test(n.getText(sf))&&n.getText(sf).length>40){const s=n.getText(sf);glsl.push({arq:rel,l:L(n),s})}
    const ab=ts.isFunctionLike(n)||ts.isClassDeclaration(n)?1:0; ts.forEachChild(n,c=>v(c,prof+ab))};
  v(sf,0)}
// funções GLSL
const gf=[];for(const g of glsl){const re=/\b(float|vec2|vec3|vec4|bool|int|void|mat[234])\s+(\w+|\$\{\w+\})\s*\(([^)]*)\)\s*\{/g;let m;while(m=re.exec(g.s)){let i=re.lastIndex,p=1;while(i<g.s.length&&p){if(g.s[i]==='{')p++;if(g.s[i]==='}')p--;i++}const corpo=g.s.slice(re.lastIndex,i-1).replace(/\/\/.*$/gm,'').replace(/\/\*[^]*?\*\//g,'');const loc=new Map();const RES=/^(float|vec[234]|bool|int|mat[234]|return|if|else|for|mix|clamp|smoothstep|fract|floor|sin|cos|dot|mod|max|min|abs|length|normalize|step|pow|exp|sqrt|sign|texture2D|texture|const|x|y|z|w|xy|yz|xz|zw|xyz|rgb|r|g|b|a|xyx|yzx)$/;
  const pr=m[3].split(',').map(x=>x.trim().split(/\s+/).pop());pr.forEach((x,k)=>loc.set(x,'$'+k));for(const d of corpo.matchAll(/\b(?:float|vec[234]|bool|int)\s+(\w+)/g))if(!loc.has(d[1]))loc.set(d[1],'$'+loc.size);
  const tk=(corpo.match(/[A-Za-z_]\w*|\d*\.?\d+|\$|[^\s\w]/g)??[]);const n1=tk.map(x=>loc.get(x)??x).join(' '),n2=tk.map(x=>/^[A-Za-z_]/.test(x)&&!RES.test(x)?(loc.has(x)?loc.get(x):(loc.set(x,'$'+loc.size),loc.get(x))):x).join(' ');
  gf.push({nome:m[2],arq:g.arq,l:g.l+g.s.slice(0,m.index).split('\n').length-1,lf:g.l+g.s.slice(0,i).split('\n').length-1,n:tk.length,a:h(n1),b:h(n2)})}}
// linhas GLSL iguais: hermite/hashes
const glinhas=[];for(const g of glsl)g.s.split('\n').forEach((x,i)=>{if(/43758|12\.9898|0\.1031|33\.33/.test(x))glinhas.push({arq:g.arq,l:g.l+i,t:x.trim().slice(0,100)});if(/\*\s*\(3\.0\s*-\s*2\.0\s*\*/.test(x))glinhas.push({arq:g.arq,l:g.l+i,t:'hermite '+x.trim().slice(0,90)})});
const grupo=(l,k,filtro=()=>1)=>{const m=new Map();for(const x of l){if(!x[k]||!filtro(x))continue;(m.get(x[k])??m.set(x[k],[]).get(x[k])).push(x)}return [...m.values()].filter(g=>new Set(g.map(x=>x.arq)).size>1)};
const dentro=(l,k,filtro=()=>1)=>{const m=new Map();for(const x of l){if(!x[k]||!filtro(x))continue;(m.get(x[k])??m.set(x[k],[]).get(x[k])).push(x)}return [...m.values()].filter(g=>g.length>1)};
const R={nome:grupo(funcs,'nome',x=>x.topo),nomeAninhado:grupo(funcs,'nome',x=>!x.metodo),constNome:grupo(decls,'nome',x=>x.k==='const'),constValor:grupo(decls.map(d=>({...d,nv:d.nome+d.v})),'nv',x=>x.k==='const'),tipoNome:grupo(decls,'nome',x=>x.k==='tipo'),
 corpoA:dentro(funcs,'a',x=>x.nos>=8),corpoB:dentro(funcs,'b',x=>x.nos>=12),comport:dentro(funcs,'c'),inline:inline.filter(x=>!x.dono),numero:grupo(nums,'v'),glslA:dentro(gf,'a',x=>x.n>=8),glslB:dentro(gf,'b',x=>x.n>=8),glslNome:grupo(gf,'nome',x=>x.nome!=='main'&&!x.nome.startsWith('$')),glslConst:glinhas};
fs.writeFileSync(saida,JSON.stringify({R,n:{arqs:arqs.length,funcs:funcs.length,glslFuncs:gf.length}},null,1));
const linha=Object.entries(R).map(([k,g])=>k+'='+g.length).join(' ');const por={};R.inline.forEach(x=>por[x.tipo]=(por[x.tipo]??0)+1);
console.log(path.basename(path.dirname(raiz)),dirs,'arqs',arqs.length,'funcs',funcs.length,'|',linha,'|',JSON.stringify(por),'|',((performance.now()-t0)/1000).toFixed(2)+'s');
