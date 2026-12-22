// Recarregar no mesmo lugar e hora com SOBREVIVENCIA: a imagem volta igual?
import { base, assentar, ir, espera } from './base.mjs';
const [sem='42',est='1',hora='10']=process.argv.slice(2);
const j = await base({semente:+sem, pref:{'galapago-sobrevivencia':'1'}});
const prep=()=>j.ev(([e,h])=>{__GALAPAGO__.tempo.pularPara({estacao:+e,diaDaEstacao:10,hora:+h});__GALAPAGO__.clima.forcar('limpo');relogio(false)},[est,hora]);
await prep(); await assentar(j,2500); console.log(await j.ev(()=>JSON.stringify([onde(),Object.keys(localStorage)])));
await j.ev(()=>{const g=__GALAPAGO__;g.corpo.olhar={x:.7,y:.7};g.editarRelevo('cratera')}); await assentar(j,3500);
const P=await j.ev(()=>onde());
const poses=await j.ev(P=>[[0,18.75,0,0],[2.1,14,0,-6],[-1.9,8,4,3]].map(([yaw,h,a,b])=>aqui({yaw,h,x:P.x+a,z:P.z+b})),P);
for(let i=0;i<3;i++){await j.ev(([i,q])=>foto('A'+i,q),[i,poses[i]]);await j.salvar(`rec${i}_a`,'A'+i);}
const dados=await j.ev(()=>[0,1,2].map(i=>{const f=__fotos['A'+i];let s='';for(let k=0;k<f.b.length;k+=8192)s+=String.fromCharCode(...f.b.subarray(k,k+8192));return[btoa(s),f.w,f.h]}));
await j.ev(()=>window.dispatchEvent(new Event('pagehide')));
await j.recarregar(); await prep(); await assentar(j,2500); console.log(await j.ev(()=>JSON.stringify([onde(),__GALAPAGO__.edicoesRelevo])));
await j.ev(d=>d.forEach(([s,w,h],i)=>{const b=atob(s);__fotos['A'+i]={b:Uint8Array.from(b,c=>c.charCodeAt(0)),w,h}}),dados);
for(let i=0;i<3;i++){await j.ev(([i,q])=>foto('Z'+i,q),[i,poses[i]]);console.log(i,JSON.stringify(await j.ev(i=>dif('A'+i,'Z'+i),i)));await j.salvar(`rec${i}_b`,'Z'+i);await j.salvarDif(`rec${i}_d`,'A'+i,'Z'+i);}
console.log(j.erros);await j.fechar();process.exit(0);
