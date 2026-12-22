import { base, assentar, ir } from './base.mjs';
const j = await base({semente:7});
await j.ev(()=>{__GALAPAGO__.tempo.pularPara({estacao:2,diaDaEstacao:10,hora:15});__GALAPAGO__.clima.forcar('limpo');relogio(false)});
await assentar(j,2500);
await j.ev(()=>{const P=onde();const A=aqui({x:P.x,z:P.z,h:18.75,yaw:0}); foto('v0',A); foto('v1',{...A,h:7,z:A.z-9});
 // some com tudo que é flora: o que fica verde?
 const g=__GALAPAGO__; const t={}; g.scene.traverse(o=>{ if(o.isMesh&&o.visible){t[o.name]=(t[o.name]??0)+1}}); window.__nomes=t;
 const esc=(re,n)=>{const e=[];g.scene.traverse(o=>{if(o.isMesh&&o.visible&&re.test(o.name)){o.visible=false;e.push(o)}});foto(n,A);for(const o of e)o.visible=true;};
 esc(/^flora:/,'v2'); esc(/^flora:|grama|cerd|cartao/i,'v3');});
console.log(await j.ev(()=>JSON.stringify(__nomes)));
for(const n of ['v0','v1','v2','v3'])await j.salvar('verde_'+n,n);
await j.fechar(); process.exit(0);
