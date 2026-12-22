// CAM-2 por toque: gira pela barra, desenha para cima repetidas vezes. args: L A giroPx semente
import { abrir } from '../jogo.mjs';
const [L=844,A=390,giro=129,sem=7]=process.argv.slice(2).map(Number);
const j=await abrir({base:process.env.BASE,semente:sem,largura:L,altura:A});
await j.toque('touchStart',[[100,15,1]]);await j.toque('touchMove',[[100+giro,15,1]]);await j.toque('touchEnd',[]);
await j.passar(100);
await j.ev(()=>{const g=window.__GALAPAGO__,V=g.rig.focus.constructor,v=new V(),d=new V();window.__m={q:0,fora:0,pior:-99,foraCorpoU:0,shifts:0,seg:0,maxSeg:0,yaw:[]};let og=g.origem;
window.__passa=async n=>{const m=window.__m;for(let i=0;i<n;i++){window.__caca.quadro(1000/60);await new Promise(r=>setTimeout(r,10));const cam=g.rig.camera;cam.updateMatrixWorld();cam.getWorldDirection(d);const o=g.origem,w=g.janela.largura,h=g.janela.altura;if(o.x!==og.x||o.y!==og.y){m.shifts++;og=o}let f=-99;
for(const[a,b]of[[-1,-1],[1,-1],[1,1],[-1,1]]){v.set(a,b,-1).unproject(cam);const t=(g.rig.focus.y-v.y)/d.y,x=v.x+d.x*t,z=v.z+d.z*t;f=Math.max(f,o.x-x,x-o.x-w,o.y-z,z-o.y-h)}
m.q++;m.pior=Math.max(m.pior,f);if(f>0){m.fora++;m.maxSeg=Math.max(m.maxSeg,++m.seg)}else m.seg=0}}});
const passa=n=>j.ev(n=>window.__passa(n),n);
const t0=Date.now();const x=L/2;let ult=0;
while(Date.now()-t0<75000){
 const y0=A-12;await j.toque('touchStart',[[x,y0,1]]);await passa(2);
 for(let k=1;k<=10;k++){await j.toque('touchMove',[[x,y0-(y0-8)*k/10,1]]);await passa(2)}
 await j.toque('touchEnd',[]);
 const r=await j.ev(()=>{const g=window.__GALAPAGO__;window.__m.yaw.push(Math.round(g.rig.yaw*57.3));return g.corpo.totalTraco()/32});ult=r;
 await passa(+(process.env.ESP??70));
}
console.log(L,A,'giro',giro,'sem',sem,'rotaU',ult.toFixed(1),JSON.stringify(await j.ev(()=>window.__m)),j.erros.slice(0,2));await j.fechar();process.exit(0);
