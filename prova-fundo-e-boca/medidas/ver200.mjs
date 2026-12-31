import fs from 'node:fs';
const le=p=>new Map(['a','b'].flatMap(x=>fs.readFileSync(`d_${p}_${x}.jsonl`,'utf8').trim().split('\n').map(JSON.parse)).map(o=>[o.s,o]));
const A=le('antes'),D=le('depois'),soma=(m,k)=>[...m.values()].reduce((t,o)=>t+o[k],0);
console.log('sementes',A.size,D.size);
for(const k of ['quedas','expostas','fundo','agua','fechada','fura'])console.log(k,soma(A,k),'->',soma(D,k));
let o=0,t=0,pior=[];for(const [s,a] of A){const d=D.get(s);if(!d)continue;o+=a.outros!==d.outros;t+=a.traco!==d.traco;if(d.fura>a.fura||d.fechada>a.fechada||d.expostas>a.expostas||d.fundo>a.fundo)pior.push(s+` fura ${a.fura}>${d.fura} fech ${a.fechada}>${d.fechada} exp ${a.expostas}>${d.expostas} fundo ${a.fundo}>${d.fundo}`);}
console.log('outros mudou',o,'traco mudou',t);console.log(pior.join('\n'));
