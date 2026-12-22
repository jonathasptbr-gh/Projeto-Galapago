// uso: node quebra.cjs plano|rodar <worktree descartável com node_modules>
// `rodar` edita o src e devolve o original; interrompido no meio, deixa a quebra.
const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const W=path.resolve(process.argv[3],'web'), SAI=process.cwd(); const ts=require(W+'/node_modules/typescript');
process.chdir(W);
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):/\.ts$/.test(e.name)&&!/\.d\.ts$/.test(e.name)?[d+'/'+e.name]:[]);
let s=20261222; const rnd=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const emb=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const K=ts.SyntaxKind, OP={'+':'-','-':'+','*':'/','/':'*','<':'<=','<=':'<','>':'>=','>=':'>','===':'!==','!==':'===','&&':'||','||':'&&'};
// comparação: metade fronteira, metade negação
const NEG={'<':'>=','<=':'>','>':'<=','>=':'<'};
function sitios(f){
  const src=fs.readFileSync(f,'utf8'),sf=ts.createSourceFile(f,src,ts.ScriptTarget.Latest,true),r=[];
  const add=(n,novo,tipo)=>r.push({f,ini:n.getStart(sf),fim:n.getEnd(),novo,tipo});
  const glsl=(n)=>{const t=n.text||'';if(!/\b(vec[234]|float|gl_)\b/.test(t))return;const b=n.getStart(sf)+1,raw=src.slice(b,n.getEnd()-1);
    const semC=raw.replace(/\/\/[^\n]*/g,m=>' '.repeat(m.length));
    for(const m of semC.matchAll(/ ([+\-*/<>]) |(?<![\w.])(\d+\.\d+)(?![\w.])/g)){
      if(m[1])r.push({f,ini:b+m.index+1,fim:b+m.index+2,novo:{'+':'-','-':'+','*':'/','/':'*','<':'>','>':'<'}[m[1]],tipo:'glsl-op'});
      else{const v=+m[2];r.push({f,ini:b+m.index,fim:b+m.index+m[2].length,novo:v===0?'1.0':v===1?'0.0':(v*1.5).toFixed(4),tipo:'glsl-const'})}}};
  const v=n=>{
    if(ts.isTypeNode(n)||ts.isImportDeclaration(n)||ts.isExportDeclaration(n)||ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n))return;
    if(ts.isBinaryExpression(n)){const o=n.operatorToken.getText(sf);
      const str=x=>/String|Template/.test(K[x.kind])||(ts.isBinaryExpression(x)&&(str(x.left)||str(x.right)));
      if(OP[o]&&!(o==='+'&&(str(n.left)||str(n.right)))){add(n.operatorToken,(NEG[o]&&rnd()<.5)?NEG[o]:OP[o],NEG[o]?'comparacao':/&|\|/.test(o)?'logico':/=/.test(o)?'igualdade':'aritmetico')}}
    if(ts.isNumericLiteral(n)&&!ts.isPropertyName?.(n.parent)&&!(n.parent.name===n)){const x=+n.text;add(n,x===0?'1':x===1?'0':String(Number.isInteger(x)?x+1:x*1.5),'constante')}
    if(n.kind===K.TrueKeyword)add(n,'false','booleano'); if(n.kind===K.FalseKeyword)add(n,'true','booleano');
    if(ts.isPrefixUnaryExpression(n)&&n.operator===K.ExclamationToken)add(n,'!!('+n.operand.getText(sf)+')','negacao');
    if(ts.isReturnStatement(n)&&n.expression){let fn=n.parent;while(fn&&!ts.isFunctionLike(fn))fn=fn.parent;const t=fn&&fn.type&&fn.type.getText(sf);
      if(t==='number')add(n.expression,'0','retorno');if(t==='boolean')add(n.expression,'!('+n.expression.getText(sf)+')','retorno')}
    if(ts.isTemplateExpression(n)||n.kind===K.NoSubstitutionTemplateLiteral){ if(n.kind===K.NoSubstitutionTemplateLiteral)glsl(n); else for(const p of [n.head,...n.templateSpans.map(x=>x.literal)])glsl(p)}
    ts.forEachChild(n,v)};
  v(sf); return r}
// grafo de imports (sem import type)
const todos=[...walk('src'),...walk('tests')],imp={};
for(const f of todos){const t=fs.readFileSync(f,'utf8');imp[f]=[];for(const m of t.matchAll(/(import|export)(\s+type)?\b([^;'"]*?from\s*)?\s*\(?\s*['"](\.[^'"]+)['"]/g)){if(m[2])continue;
  if(m[3]&&/^\s*\{/.test(m[3])){const ns=m[3].replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'').match(/\{([\s\S]*)\}/)?.[1].split(',').map(x=>x.trim()).filter(Boolean)||[];if(ns.length&&ns.every(x=>/^type /.test(x)))continue}
  let p=path.normalize(path.join(path.dirname(f),m[4].split('?')[0]));for(const c of [p.replace(/\.js$/,'.ts'),p+'.ts',p])if(todos.includes(c)){imp[f].push(c);break}}}
const testes=todos.filter(f=>/\.test\.ts$/.test(f));
const alc=f=>{const v=new Set([f]),q=[f];while(q.length)for(const x of imp[q.pop()])if(!v.has(x)){v.add(x);q.push(x)}return v};
const alcT=Object.fromEntries(testes.map(t=>[t,alc(t)]));
const txt=Object.fromEntries(testes.map(t=>[t,fs.readFileSync(t,'utf8')]));
function relac(f){const b=path.basename(f);const rel=testes.filter(t=>alcT[t].has(f)),dir=testes.filter(t=>imp[t].includes(f)||txt[t].includes(b)&&/readFileSync|import\.meta\.glob|\?raw/.test(txt[t]));
  return{dir,resto:rel.filter(t=>!dir.includes(t)),nrel:rel.length}}
const linha=(t,i)=>t.slice(0,i).split('\n').length;
if(process.argv[2]==='plano'){
  const S=walk('src').flatMap(sitios); const g={sim:[],view:[],glsl:[]};
  for(const x of S)g[/^glsl/.test(x.tipo)?'glsl':/^src\/sim\//.test(x.f)?'sim':'view'].push(x);
  const cot={sim:26,view:24,glsl:10},pl=[];
  for(const k in g){const pf={};let n=0;console.log(k,'sitios',g[k].length,'arquivos',new Set(g[k].map(x=>x.f)).size);
    for(const x of emb(g[k])){if(n>=cot[k])break;if((pf[x.f]||0)>=2)continue;pf[x.f]=(pf[x.f]||0)+1;pl.push({area:k,...x});n++}}
  pl.forEach((x,i)=>{const t=fs.readFileSync(x.f,'utf8');x.id=i+1;x.linha=linha(t,x.ini);x.velho=t.slice(x.ini,x.fim);x.ctx=t.split('\n')[x.linha-1].trim().slice(0,150);const r=relac(x.f);x.ndir=r.dir.length;x.nrel=r.nrel});
  // ordem embaralhada: se faltar tempo, o que rodou ainda é amostra aleatória
  fs.writeFileSync(SAI+'/plano.json',JSON.stringify(emb(pl),null,1));
  for(const x of pl)console.log(x.id,x.area,x.f+':'+x.linha,x.tipo,JSON.stringify(x.velho.slice(0,40)),'->',JSON.stringify(x.novo.slice(0,40)),'dir',x.ndir,'rel',x.nrel);
  const sem=walk('src').filter(f=>relac(f).nrel===0);console.log('src sem nenhum teste no grafo:',sem.length,sem.map(f=>f+':'+fs.readFileSync(f,'utf8').split('\n').length).join(' '));
  const semSrc=testes.filter(t=>![...alcT[t]].some(f=>/^src\//.test(f)));console.log('testes sem src:',semSrc.length,semSrc.join(' '));
}
if(process.argv[2]==='rodar'){
  const out=SAI+'/quebra_res.jsonl';const feitos=new Set(fs.existsSync(out)?fs.readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l).id):[]);
  const run=(l,lim)=>{if(!l.length)return{r:'vazio'};const t0=Date.now();const p=spawnSync('timeout',['-k','5',String(lim),'npx','vitest','run','--bail','1','--maxWorkers',process.env.WORKERS||'2','--reporter','default',...l],{encoding:'utf8',maxBuffer:1<<28});const o=(p.stdout+p.stderr).replace(/\x1b\[[0-9;]*m/g,'');
    const m=o.match(/FAIL +(.*)/);return{r:p.status===0?'passou':p.status===124||p.status===137?'tempo':'falhou',s:Math.round((Date.now()-t0)/1000),falha:m&&m[1].slice(0,160),erro:p.status&&!m?o.slice(-400):undefined}};
  for(const x of JSON.parse(fs.readFileSync(SAI+'/plano.json'))){if(feitos.has(x.id))continue;
    const orig=fs.readFileSync(x.f,'utf8');const r=relac(x.f);let a,b={r:'nao'};
    try{fs.writeFileSync(x.f,orig.slice(0,x.ini)+x.novo+orig.slice(x.fim));a=run(r.dir,200);if(a.r==='passou'||a.r==='vazio')b=run(r.resto,280)}finally{fs.writeFileSync(x.f,orig)}
    const v=[a.r,b.r];const ver=v.includes('falhou')?'morta':v.includes('tempo')?'tempo':(a.r==='vazio'&&b.r==='vazio')?'sem_teste':'sobrevivente';
    fs.appendFileSync(out,JSON.stringify({id:x.id,area:x.area,ver,f:x.f,linha:x.linha,tipo:x.tipo,velho:x.velho.slice(0,60),novo:x.novo.slice(0,60),ctx:x.ctx,ndir:r.dir.length,nrel:r.nrel,a,b})+'\n')}
}
