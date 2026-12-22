import { base, assentar, ir } from './base.mjs';
const j = await base({semente:42});
await j.ev(()=>{__GALAPAGO__.tempo.pularPara({estacao:1,diaDaEstacao:10,hora:10});__GALAPAGO__.clima.forcar('limpo');relogio(false)});
await assentar(j,1500); const o=await j.ev(()=>onde());
await ir(j,o.x+14,o.z+14);await assentar(j,2500);
await j.ev(()=>{window.lerGrama=()=>{const r={};for(const c of __GALAPAGO__.cenaJanela.conteudoAtual.chunks){const l=[];c.grama?.grupo.traverse(m=>{if(!m.isMesh||/pre$/.test(m.name))return;const at=m.geometry.attributes;const nomes=Object.keys(at).filter(k=>at[k].isInstancedBufferAttribute);const n=m.count??m.geometry.instanceCount;l.push({nome:m.name,n,nomes:nomes.concat(m.instanceMatrix?['M']:[]),a:Object.fromEntries(nomes.map(k=>[k,{t:at[k].itemSize,v:at[k].array.slice()}])),M:m.instanceMatrix?.array.slice()})});r[c.chave]=l}return r};window.G0=lerGrama();});
console.log(await j.ev(()=>JSON.stringify(Object.values(G0)[12].map(x=>[x.nome,x.n,x.nomes,Object.fromEntries(Object.entries(x.a).map(([k,v])=>[k,v.t]))]))));
await j.ev(()=>{__GALAPAGO__.corpo.olhar={x:.7,y:.7};__GALAPAGO__.editarRelevo('cratera')});await assentar(j,4000);
console.log(await j.ev(()=>{window.G1=lerGrama();const r=[];const e=__GALAPAGO__.edicoesRelevo[0];for(const k in G0){const a=G0[k],b=G1[k];if(!b)continue;const [cx,cz]=k.split(',').map(Number);
for(let i=0;i<a.length;i++){if(!a[i].M||!b[i]?.M)continue;const S=(q)=>{const m=new Map();for(let n=0;n<q.n;n++){const v=q.M.slice(n*16,n*16+16);m.set(Math.round(v[12]*500)+','+Math.round(v[14]*500),{v,n})}return m};const A=S(a[i]),B=S(b[i]);let longe=0,sumiu=0,mudou=0,ordem=0,ex='';let base=0;const o=[a[i].M[12],a[i].M[14]];for(const [q,x] of A){const X=x.v[12]+(Math.abs(x.v[12])<40?cx*16:0),Z=x.v[14]+(Math.abs(x.v[14])<40?cz*16:0);if(Math.hypot(X-e.x,Z-e.z)<4)continue;longe++;const y=B.get(q);if(!y){sumiu++;continue}if(x.v.some((w,z)=>w!==y.v[z])){mudou++;ex||=[...x.v].map(w=>w.toFixed(3))+' | '+[...y.v].map(w=>w.toFixed(3))}if(x.n!==y.n)ordem++}
if(sumiu||mudou||ordem)r.push(k+' '+a[i].nome+' longe '+longe+' sumiu '+sumiu+' mudou '+mudou+' ordem '+ordem+' '+ex+' origem '+o)}}return r.join('\n')}));
await j.fechar(); process.exit(0);
