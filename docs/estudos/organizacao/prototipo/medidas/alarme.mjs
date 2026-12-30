import {execFileSync as x} from 'node:child_process';
const out=x('git',['log','--no-merges','--format=%x01%ct%x02%s','--name-only','origin/main'],{maxBuffer:1<<29}).toString();
const cs=out.split('\x01').slice(1).map(b=>{const[a,...f]=b.split('\n');const[t,s]=a.split('\x02');return{t:+t,s,j:f.some(p=>p.startsWith('web/src/'))}});
const R={
 atual:/\b(reverte|desfaz|refaz|conserta|corrige o que|de novo|retrabalho|revert)\b/i,
 plano:/\b(bugs?|consert\w*|corre[cç]\w*|corrig\w*|revert\w*|desfaz\w*|refaz\w*|revis[aã]o|B\d+\w*)\b/i,
 semrev:/\b(bugs?|consert\w*|corre[cç]\w*|corrig\w*|revert\w*|desfaz\w*|refaz\w*|B\d+\w*)\b/i};
const lote=/Lote \d+ da revis/i;
const fim=Math.max(...cs.map(c=>c.t));
console.log('dias',new Date(Math.min(...cs.map(c=>c.t))*1e3).toISOString().slice(0,10));
for(const jan of [14,7])for(let d=0;d<=24;d+=3){const F=fim-d*86400,I=F-jan*86400;
 const j=cs.filter(c=>c.j&&c.t>I&&c.t<=F&&!lote.test(c.s));
 console.log(jan,new Date(F*1e3).toISOString().slice(0,10),j.length,Object.entries(R).map(([k,r])=>k+' '+(100*j.filter(c=>r.test(c.s)).length/j.length).toFixed(1)).join('  '));}
const F=fim,I=F-14*86400;const j=cs.filter(c=>c.j&&c.t>I&&!lote.test(c.s));
const so=j.filter(c=>R.plano.test(c.s)&&!R.semrev.test(c.s));console.log('so revisao',so.length);so.slice(0,12).forEach(c=>console.log(' ',c.s.slice(0,110)));
console.log('semrev');j.filter(c=>R.semrev.test(c.s)).filter((_,i)=>i%12==0).slice(0,16).forEach(c=>console.log(' ',c.s.slice(0,110)));
