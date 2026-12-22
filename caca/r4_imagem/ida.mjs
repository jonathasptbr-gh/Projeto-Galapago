// Ida e volta de janela (sem chuva, relógio parado): a mesma pose tem de dar a mesma imagem.
import { base, assentar, ir } from './base.mjs';
const [sem='42',dx='40',dz='0',est='1',hora='10',px='',pz='']=process.argv.slice(2);
const j = await base({semente:+sem});
await j.ev(([e,h])=>{__GALAPAGO__.tempo.pularPara({estacao:+e,diaDaEstacao:10,hora:+h});__GALAPAGO__.clima.forcar('limpo');relogio(false)},[est,hora]);
await assentar(j,1200);
if(px!==''){await ir(j,+px,+pz);await assentar(j,6000);}
const o=await j.ev(()=>onde()); const P={x:o.x,z:o.z}; const tag=`s${sem}_${dx}_${dz}_${est}`;
const poses=await j.ev(P=>[[0,18.75,0,0],[2.1,18.75,0,-8],[-1.9,9,6,3]].map(([yaw,h,a,b])=>aqui({yaw,h,x:P.x+a,z:P.z+b})),P);
const fotos=async(n)=>{for(let i=0;i<poses.length;i++)await j.ev(([n,q])=>foto(n,q),[n+i,poses[i]]);};
const difs=async(rot,a,b)=>{for(let i=0;i<poses.length;i++){const d=await j.ev(([a,b])=>dif(a,b),[a+i,b+i]);console.log(rot,i,JSON.stringify(d),'s1:',await j.ev(()=>__sombra1));if(d.pct>0.4){await j.salvar(`${tag}_${rot}${i}_a`,a+i);await j.salvar(`${tag}_${rot}${i}_b`,b+i);await j.salvarDif(`${tag}_${rot}${i}_d`,a+i,b+i);}}};
await assentar(j,1500); await fotos('A'); await assentar(j,1500); await fotos('B'); console.log(JSON.stringify(o)); await difs('controle','A','B');
const passos=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/8);
for(let k=1;k<=passos;k++){await ir(j,P.x+dx*k/passos,P.z+dz*k/passos);await assentar(j,1200);}
await assentar(j,3000); console.log('longe',JSON.stringify(await j.ev(()=>onde())));
for(let k=passos-1;k>=0;k--){await ir(j,P.x+dx*k/passos,P.z+dz*k/passos);await assentar(j,1200);}
await assentar(j,5000); console.log('volta',JSON.stringify(await j.ev(()=>onde())));
await fotos('C'); await difs('idavolta','A','C');
console.log(j.erros); await j.fechar(); process.exit(0);
