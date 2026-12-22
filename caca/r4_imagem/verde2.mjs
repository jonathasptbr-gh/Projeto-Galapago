import { base, assentar, ir } from './base.mjs';
const j = await base({semente:7});
await j.ev(()=>{const g=__GALAPAGO__;g.clima.forcar('limpo');relogio(false);
 // 10 dias de outono de verdade na superficie, hora a hora
 const m=()=>{const a=g.superficie.amostrar(onde().x,onde().z);return a?.serapilheira};window.__s=[m()];
 g.tempo.pularPara({estacao:1,diaDaEstacao:20,hora:15});
 const sg=g.tempo.segundos; for(let h=0;h<24*20;h++){g.tempo.segundos=sg+h*3600;const e=g.tempo.estado();const cl=g.clima.atualizar(e);for(let k=0;k<6;k++)g.superficie.passo(600,cl,e.estacao);} window.__s.push(m(),JSON.stringify([g.tempo.estado().estacao,g.tempo.estado().diaDaEstacao,g.tempo.estado().hora]));});
await assentar(j,2500);
console.log(await j.ev(()=>__s));
await j.ev(()=>{const P=onde();const A=aqui({x:P.x,z:P.z,h:18.75,yaw:0}); foto('v0',A); foto('v1',{...A,yaw:2.1,z:A.z-8});});
for(const n of ['v0','v1'])await j.salvar('verde2_'+n,n);
await j.fechar(); process.exit(0);
