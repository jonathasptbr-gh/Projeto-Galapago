import fs from 'node:fs';
const D='/tmp/claude-0/s/721978890785/scratchpad/agua/h/',le=v=>fs.readdirSync(D).filter(f=>f.startsWith(v+'.')&&f.endsWith('jsonl')).flatMap(f=>fs.readFileSync(D+f,'utf8').trim().split('\n').map(JSON.parse));
const a=new Map(le('antes').map(o=>[o.s+o.q,o])),d=le('depois');const t={};
for(const o of d){const p=a.get(o.s+o.q);if(!p){console.log('sem par',o.s);continue;}for(const k of['chao','niv','mar','lam']){const r=(t[o.q+' '+k]??={chunks:0,mudam:0,sementes:new Set()});o[k].forEach((h,i)=>{r.chunks++;if(h!==p[k][i]){r.mudam++;r.sementes.add(o.s);}});}}
for(const k in t)console.log(k.padEnd(16),t[k].mudam,'de',t[k].chunks,'chunks; sementes',t[k].sementes.size,[...t[k].sementes].slice(0,6).join(','));
const x=le('defantes'),y=new Map(le('defdepois').map(o=>[o.s,o]));console.log('sementes',x.length,y.size);
const so=(l,k)=>l.reduce((n,o)=>n+o[k],0),Y=[...y.values()];
for(const k of['coroa','crista','sobe','linha','a12','a20','a40','enterrada','furo','quedas','ordem','aba'])console.log(k.padEnd(10),so(x,k).toFixed(1),'→',so(Y,k).toFixed(1),' sementes',x.filter(o=>o[k]>0).length,'→',Y.filter(o=>o[k]>0).length);
console.log('pior crista',Math.max(...x.map(o=>o.piorCrista)),'→',Math.max(...Y.map(o=>o.piorCrista)));
for(const o of x){const n=y.get(o.s);for(const k of['crista','a20','a40','enterrada','furo','aba'])if(n[k]>o[k]+0.05)console.log('PIOROU',o.s,k,o[k],n[k]);}
console.log('crista que sobra',Y.filter(o=>o.crista).map(o=>[o.s,o.crista,o.piorCrista]).join(' | '),'furo',Y.filter(o=>o.furo).map(o=>[o.s,o.furo]).join(' | '));
