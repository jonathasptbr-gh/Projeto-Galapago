// CAM-1: zigue-zague/reta por toque, outra semente e tela; controle = sem pinça. args: semente forma passos
import { abrir } from '../jogo.mjs';
const [sem=7,forma='C',passos=0]=process.argv.slice(2);
const W=390,A=844,j=await abrir({base:process.env.BASE,semente:+sem,largura:W,altura:A});
const P={S:[[195,440],[360,420],[370,320],[195,300],[30,280],[25,180],[195,150],[360,130]],C:[[195,440],[60,420],[40,280],[120,160],[340,150]],reto:[[195,440],[195,120]],curto:[[195,440],[195,330]]}[forma];
await j.toque('touchStart',[[...P[0],1]]);await j.passar(33);
for(let s=1;s<P.length;s++)for(let k=1;k<=10;k++){const a=P[s-1],b=P[s];await j.toque('touchMove',[[a[0]+(b[0]-a[0])*k/10,a[1]+(b[1]-a[1])*k/10,1]]);await j.passar(33);}
await j.toque('touchEnd',[]);await j.passar(300);
if(+passos){await j.toque('touchStart',[[180,420,1],[210,440,2]]);await j.passar(33);
for(let k=1;k<=+passos;k++){await j.toque('touchMove',[[180-k*8,420-k*12,1],[210+k*8,440+k*12,2]]);await j.passar(33);}
await j.toque('touchEnd',[]);}
const r=await j.ev(async()=>{const g=window.__GALAPAGO__,c=window.__caca,v=new g.rig.focus.constructor(),tot=g.corpo.totalTraco()/32;let centro=0,cs=0,cm=0,q=0,f=0,s=0,m=0,mx=0,my=0;
for(;q<900&&g.corpo.emRota();q++){c.quadro(1000/60);if(q%8==0)await new Promise(r=>setTimeout(r,0));g.rig.camera.updateMatrixWorld();v.copy(g.world.wolf.root.position);v.y+=g.world.wolf.foot+.5;v.project(g.rig.camera);
// fora COM FOLGA: corpo inteiro (raio ~0,8u) fora
const hx=.8/(g.rig.height/2*g.rig.aspect),hy=.8/(g.rig.height/2);mx=Math.max(mx,Math.abs(v.x));my=Math.max(my,Math.abs(v.y));
if(Math.abs(v.x)>1||Math.abs(v.y)>1){centro++;cm=Math.max(cm,++cs)}else cs=0;
if(Math.abs(v.x)>1+hx||Math.abs(v.y)>1+hy){f++;m=Math.max(m,++s)}else s=0}
return{altura:g.rig.height,rotaU:tot,quadros:q,centroFora:centro,centroSeguidoS:cm/60,corpoInteiroFora:f,seguidoS:m/60,maxX:mx,maxY:my}});
console.log(sem,forma,passos,JSON.stringify(r),j.erros.slice(0,2));await j.fechar();process.exit(0);
