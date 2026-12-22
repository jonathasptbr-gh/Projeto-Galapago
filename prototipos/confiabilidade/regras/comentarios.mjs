// Guardião de comentários (experimento). uso: node comentarios.mjs <worktree> > saida.json
import ts from 'typescript';
import fs from 'node:fs'; import path from 'node:path';
const raiz = process.argv[2]; const t0 = performance.now();
const anda = (d, o=[]) => { for (const e of fs.readdirSync(path.join(raiz,d),{withFileTypes:true})) { if (['node_modules','dist','.git','test-results','playwright-report'].includes(e.name)) continue; const p=d?d+'/'+e.name:e.name; if (e.isDirectory()) anda(p,o); else o.push(p);} return o; };
const todos = anda('');
const basenames = new Set(todos.map(f=>path.posix.basename(f)));
const semExt = new Set([...basenames].map(b=>b.replace(/(\.test)?\.\w+$/,'')));
const dirs = new Set(todos.flatMap(f=>f.split('/').slice(0,-1)));
const ler = f=>fs.readFileSync(path.join(raiz,f),'utf8');
// separa comentário de código; devolve [codigo, [{linha,texto}]]
function parte(txt, tsLike) {
  const com=[]; let cod='';
  const pega=(s,ini)=>{ const l0=txt.slice(0,ini).split('\n').length; s.split('\n').forEach((x,i)=>com.push({linha:l0+i,texto:x})); };
  if (tsLike) {
    const sf=ts.createSourceFile('x.ts',txt,ts.ScriptTarget.Latest,false);
    // percorre os tokens-folha: o trivia entre eles é comentário/espaço
    const fim=[]; const visita=n=>{ let filhos=0; ts.forEachChild(n,c=>{filhos++;}); 
      if (n.kind===ts.SyntaxKind.NoSubstitutionTemplateLiteral||n.kind===ts.SyntaxKind.TemplateHead||n.kind===ts.SyntaxKind.TemplateMiddle||n.kind===ts.SyntaxKind.TemplateTail||n.kind===ts.SyntaxKind.StringLiteral||n.kind===ts.SyntaxKind.RegularExpressionLiteral) fim.push([n.getStart(sf),n.end,n.kind!==ts.SyntaxKind.StringLiteral&&n.kind!==ts.SyntaxKind.RegularExpressionLiteral]);
      ts.forEachChild(n,visita); };
    visita(sf); fim.sort((a,b)=>a[0]-b[0]);
    let p=0; const fora=(s,ini)=>{ let u=0; for (const m of s.matchAll(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g)) { cod+=s.slice(u,m.index)+' '; pega(m[0],ini+m.index); u=m.index+m[0].length;} cod+=s.slice(u); };
    // comentário pode ter aspas: spans vêm da AST, então o resto é código+comentário
    for (const [a,b,tpl] of fim) { if (a<p) continue; fora(txt.slice(p,a),p); if (tpl) fora(txt.slice(a,b),a); else cod+=txt.slice(a,b); p=b; }
    fora(txt.slice(p),p);
  }
  return [cod,com];
}
const corpus=[]; const coments=[]; // {arq,linha,texto}
for (const f of todos) {
  if (/^(docs|arte)\//.test(f) || /\.(md|png|jpg|glb|ogg|mp3|webp|wav|bin|svg|ico|woff2?)$/.test(f) || f.endsWith('pnpm-lock.yaml')) continue;
  if (!/\.(ts|mjs|js|json|html|css|sh|yml|yaml|c|py)$/.test(f)) continue;
  if (fs.statSync(path.join(raiz,f)).size>3e6) continue;
  const txt=ler(f);
  if (/\.(ts|mjs|js)$/.test(f)) { const [c,k]=parte(txt,true); corpus.push([f,c]); if (/^web\/(src|tests)\//.test(f)) k.forEach(x=>coments.push({arq:f,...x})); }
  else if (/\.json$/.test(f)) {
    const ls=txt.split('\n'); let em=false; let cod='';
    ls.forEach((l,i)=>{ const m=/^\s*"(_\w+)"\s*:/.test(l); if (m&&/"_\w+"\s*:\s*[\[{]\s*$/.test(l)) em=true; if (m||em) { if (/^dados\//.test(f)||/^web\/src\/data\//.test(f)) coments.push({arq:f,linha:i+1,texto:l}); } else cod+=l+'\n'; if (em&&/^\s*[\]}],?\s*$/.test(l)) em=false; });
    corpus.push([f,cod]);
  } else corpus.push([f,txt.replace(/<!--[\s\S]*?-->/g,'')]);
}
const palavras=new Set(), palSrc=new Set(); let tudo='';
for (const [f,t] of corpus) { for (const p of t.split(/[^\w$]+/)) { palavras.add(p); if (!/^web\/tests\//.test(f)) palSrc.add(p);} tudo+=t+'\n'; }
const MAI=tudo.normalize('NFC').toUpperCase().replace(/\s+/g,' ');
// nomes de fora: three, DOM, ES, WebGL, node, vite, vitest, playwright
const fora=new Set(); const mais=(f)=>{ for (const p of fs.readFileSync(f,'utf8').split(/[^\w$]+/)) fora.add(p); };
const andaAbs=(d)=>{ for (const e of fs.readdirSync(d,{withFileTypes:true})) { const p=path.join(d,e.name); if (e.isDirectory()) andaAbs(p); else if (/\.(js|glsl|ts)$/.test(p)) mais(p);} };
const nm=path.join(raiz,'web/node_modules'); andaAbs(fs.realpathSync(nm+'/three/src')); 
const tl=path.join(import.meta.dirname,'../node_modules/typescript/lib'); for (const f of fs.readdirSync(tl)) if (/^lib\..*\.d\.ts$/.test(f)) mais(path.join(tl,f));
const camel=t=>t.length>=5&&/^_?[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*$/.test(t)||t.length>=6&&/^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+$/.test(t);
const upper=t=>t.length>=6&&/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(t);
const snake=t=>t.length>=5&&/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(t);
const existe=n=>palavras.has(n)||palavras.has('_'+n)||fora.has(n)||semExt.has(n)||dirs.has(n);
const PARES={};
const out=[]; const poe=(c,regra,nome)=>out.push({regra,nome,arq:c.arq,linha:c.linha,texto:c.texto.trim().slice(0,220)});
// une linhas vizinhas para achar frase partida
for (let i=0;i<coments.length;i++) { const c=coments[i]; const x=c.texto.normalize('NFC'); const visto=new Set();
  for (const m of x.matchAll(/(?<![\w.*-])((?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:ts|mjs|json|sh|glb|js|html|css|yml|md|glsl))\b(?!\()/g)) { const b=path.posix.basename(m[1]); if (/^(three|package|node|Next)\.js$/i.test(b)) continue; const ok=m[1].includes('/')?todos.some(f=>('/'+f).endsWith('/'+m[1].replace(/^(\.\/|\.\.\/)+/,'')))||false:basenames.has(b); if (!ok) { poe(c,'arquivo',m[1]); visto.add(m[1]); } }
  const semArq=x.replace(/https?:\S+/g,' ').replace(/[\w/.-]+\.(?:ts|mjs|json|sh|glb|js|html|css|yml|md|glsl)\b/g,' ').replace(/\{@link\s+/g,' ');
  for (const w of semArq.split(/[^\w$À-ÿ]+/)) { if (visto.has(w)) continue; if ((camel(w)||upper(w))&&!existe(w)) { visto.add(w); poe(c,upper(w)?'UPPER':'camel',w); } else if ((camel(w)||upper(w))&&/^web\/src\//.test(c.arq)&&!palSrc.has(w)&&!palSrc.has('_'+w)&&!fora.has(w)&&!semExt.has(w)) { visto.add(w); poe(c,'soTeste',w);} else if (snake(w)&&!existe(w)) { visto.add(w); poe(c,'snake',w);} }
  for (const m of semArq.matchAll(/`([^`]+)`/g)) for (const w of m[1].split(/[^\w$À-ÿ]+/)) if (/^[a-zA-Z_]\w{3,}$/.test(w)&&!visto.has(w)&&!existe(w)&&!palavras.has('u'+w)) { visto.add(w); poe(c,'crase',w); }
  // botões
  const viz=(coments[i+1]?.arq===c.arq&&coments[i+1].linha===c.linha+1)?' '+coments[i+1].texto.replace(/^\s*(\*|\/\/)\s?/,''):''; const y=x+viz;
  const W="[A-ZÀ-Ý0-9][A-ZÀ-Ý0-9'/.-]*"; const FR=`${W}(?: (?:${W}|\\+))*`;
  const antesTam=x.length;
  const chk=(fr,ini,regra)=>{ if (ini>=antesTam) return; fr=fr.replace(/[ .,'-]+$/,''); if ((fr.match(/[A-ZÀ-Ý]{2,}/g)??[]).join('').length<4) return; const F=fr.toUpperCase(); if (!MAI.includes(F)&&!visto.has(fr)) { visto.add(fr); poe(c,regra,fr);} };
  for (const m of y.matchAll(new RegExp(`(?:[Bb]ot(?:ão|ões)|⚙ ›|[Oo]pção|chave) (?:de |do |da |em |⚙ › )?["'‘“]?(${FR})(?:: (${FR}))?`,'g'))) { chk(m[1],m.index,'botao'); if (m[2]) chk(m[2],m.index,'botaoValor'); }
  for (const m of y.matchAll(new RegExp(`(?<![\\w-])(${W}(?: ${W})+)(?::|(?= \\())?`,'g'))) chk(m[1],m.index,'maiusc');
}
// botaoUI: nome de botão citado que não é rótulo inteiro na UI (index.html + strings de web/src)
let ui=''; for (const [f,t] of corpus) if (f==='web/index.html') ui+=t+'\n'; else if (/^web\/src\/.*\.ts$/.test(f)) for (const m of t.matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`[^`]*`/g)) ui+=m[0]+'\n';
ui=ui.normalize('NFC').replace(/[^\S\n]+/g,' ').replace(/>\s+/g,'>').replace(/\s+</g,'<').replace(/D\\'/g,"D'");
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); const memo=new Map();
const rotulo=n=>{ if(!memo.has(n)) memo.set(n,new RegExp(`(?:["'\`>]|› )${esc(n)}(?: ?[:<"'\`$·(]|$)`,'m').test(ui)); return memo.get(n); };
const W2="[A-ZÀ-Ý0-9][A-ZÀ-Ý0-9'%-]*"; const F2=`${W2}(?:(?: |/)${W2})*`;
for (let i=0;i<coments.length;i++) { const c=coments[i]; const x=c.texto.normalize('NFC'); const pr=coments[i+1];
  const y=x+(pr?.arq===c.arq&&pr.linha===c.linha+1?' '+pr.texto.replace(/^\s*(\*|\/\/)\s?/,''):''); const v=new Set();
  const ok=(n)=>{ n=n.replace(/[ '-]+$/,''); const q=n.split(' '); return rotulo(n)||(q.length>1&&/^.$/.test(q.at(-1))&&rotulo(q.slice(0,-1).join(' '))); };
  for (const m of y.matchAll(new RegExp(`[Bb]ot(?:ão|ões) (?:de |do |da |em )?["'‘“\`]?(${F2})`,'g'))) if (m.index<x.length&&m[1].length>=4&&!ok(m[1])&&!v.has(m[1])) { v.add(m[1]); poe(c,'botaoUI',m[1]); }
  for (const m of y.matchAll(new RegExp(`(?<![\\wÀ-ÿ-])(${F2}): (${F2})(?![\\wà-ÿ])`,'g'))) if (m.index<x.length&&(m[1].match(/[A-ZÀ-Ý]/g)??[]).length>=4&&(m[2].match(/[A-ZÀ-Ý]/g)??[]).length>=2&&!ok(m[1])&&!v.has(m[1])) { v.add(m[1]); poe(c,'nomeValorUI',m[1]+': '+m[2]); } }
const cont={}; for (const o of out) { cont[o.regra]??=[0,new Set()]; cont[o.regra][0]++; cont[o.regra][1].add(o.nome); }
console.error(raiz,'linhas de comentário',coments.length,'s',((performance.now()-t0)/1000).toFixed(1),Object.fromEntries(Object.entries(cont).map(([k,[a,b]])=>[k,`${a} (${b.size} nomes)`])));
console.log(JSON.stringify(out,null,0));
