// Pares antes/depois do que não deveria mudar a imagem.
import { base, assentar, ir, espera } from './base.mjs';
const [sem='42',est='1',hora='10',dx='0',dz='0']=process.argv.slice(2);
const j = await base({semente:+sem});
const prep=()=>j.ev(([e,h])=>{__GALAPAGO__.tempo.pularPara({estacao:+e,diaDaEstacao:10,hora:+h});__GALAPAGO__.clima.forcar('limpo');relogio(false)},[est,hora]);
await prep(); await assentar(j,1200);
let o=await j.ev(()=>onde());
if(+dx||+dz){for(let k=1;k<=4;k++){await ir(j,o.x+dx*k/4,o.z+dz*k/4);await assentar(j,1500);} o=await j.ev(()=>onde());}
await assentar(j,2500);
const poses=await j.ev(P=>[[0,18.75,0,0],[2.1,14,0,-6],[-1.9,8,4,3]].map(([yaw,h,a,b])=>aqui({yaw,h,x:P.x+a,z:P.z+b})),o);
const tag=`q${sem}_${est}_${dx}_${dz}`;
const fotos=async(n)=>{for(let i=0;i<3;i++)await j.ev(([n,q])=>foto(n,q),[n+i,poses[i]]);};
const comp=async(rot)=>{await fotos('Z');for(let i=0;i<3;i++){const d=await j.ev(([a,b])=>dif(a,b),['A'+i,'Z'+i]);console.log(rot,i,JSON.stringify(d));if(!(d.pct<0.5)){await j.salvar(`${tag}_${rot}${i}_a`,'A'+i);await j.salvar(`${tag}_${rot}${i}_b`,'Z'+i);if(d.n)await j.salvarDif(`${tag}_${rot}${i}_d`,'A'+i,'Z'+i);}}};
await fotos('A'); await assentar(j,1200); await comp('controle');
for(const h of [6,12,18.75,7,18.75]){await j.ev(h=>__GALAPAGO__.rig.setHeight(h),h);await j.passar(300,33);} await comp('zoom');
for(const [w,h] of [[400,240],[240,400]]){await j.page.setViewportSize({width:w,height:h});await espera(500);await j.passar(500,33);await espera(500);} await comp('girar_tela');
// aba escondida e de volta
await j.ev(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('pagehide'))});await espera(500);
await j.ev(()=>{Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));__caca.quadro(60000)});await assentar(j,800);await comp('aba');
// abrir e fechar a engrenagem
console.log(await j.ev(()=>[...document.querySelectorAll('button')].map(b=>b.id||b.textContent.slice(0,14)).slice(0,60).join(',')));
// cratera longe da vista (a ~22 u) e longe do lobo
await j.ev(()=>{const g=__GALAPAGO__;window.__olhar={...g.corpo.olhar}});
await ir(j,o.x+14,o.z+14);await j.passar(200,33);await j.ev(()=>{__GALAPAGO__.corpo.olhar={x:.7,y:.7};__GALAPAGO__.editarRelevo('cratera')});await assentar(j,4000);await ir(j,o.x,o.z);await assentar(j,2500);console.log('edicoes',JSON.stringify(await j.ev(()=>__GALAPAGO__.edicoesRelevo)));await comp('cratera_longe');
console.log(j.erros); await j.fechar(); process.exit(0);
