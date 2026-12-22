// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// Só com os dedos: desenha um caminho longo no zoom de partida, solta e faz a pinça para ver a criatura de perto.
// Mede onde ela aparece na tela (NDC do meio do corpo; |x| ou |y| > 1 = fora da tela).
import { abrir } from '../jogo.mjs';
const W=360,A=780,forma=process.argv[2]??'S',passos=+(process.argv[3]??12);
const j = await abrir({ semente: 42, largura: W, altura: A, base: process.env.BASE });
const PTS={S:[[180,390],[330,380],[340,300],[180,280],[30,260],[25,180],[180,150],[330,130]],
  reto:[[180,400],[180,130]], L:[[180,390],[180,150],[345,140]]}[forma];
await j.toque('touchStart',[[...PTS[0],1]]);await j.passar(17);
for(let s=1;s<PTS.length;s++)for(let k=1;k<=6;k++){const a=PTS[s-1],b=PTS[s];await j.toque('touchMove',[[a[0]+(b[0]-a[0])*k/6,a[1]+(b[1]-a[1])*k/6,1]]);await j.passar(17);}
if(forma==='reto')for(let k=0;k<30;k++){await j.toque('touchMove',[[180+(k%2),130-k*0.5,1]]);await j.passar(50);}
await j.toque('touchEnd',[]);await j.passar(100);
await j.toque('touchStart',[[170,400,1],[190,430,2]]);await j.passar(17);
for(let k=1;k<=passos;k++){await j.toque('touchMove',[[170-k*10,400-k*20,1],[190+k*10,430+k*20,2]]);await j.passar(17);}
await j.toque('touchEnd',[]);
const r=await j.ev(async()=>{const g=window.__GALAPAGO__,c=window.__caca,v=new g.rig.focus.constructor();const s=[];let q=0,fora=0,seg=0,ms=0;
 for(let n=0;n<420&&g.corpo.emRota();n++){c.quadro(1000/60);if(n%8===0)await new Promise(r=>setTimeout(r,0));const cam=g.rig.camera;cam.updateMatrixWorld();v.copy(g.world.wolf.root.position);v.y+=g.world.wolf.foot+0.5;v.project(cam);q++;if(Math.abs(v.x)>1||Math.abs(v.y)>1){fora++;ms=Math.max(ms,++seg);}else seg=0;if(n%20===0)s.push([+v.x.toFixed(2),+v.y.toFixed(2),+((g.corpo.totalTraco()-g.corpo.tracoT)/32).toFixed(1)]);}
 return {altura:+g.rig.height.toFixed(1),quadrosAndando:q,fora,maiorTrechoForaS:+(ms/60).toFixed(2),'[x,y,restaU] a cada 1/3 s':s};});
console.log(forma,'ESPERADO fora=0; OBTIDO',JSON.stringify(r),j.erros.slice(0,2));
await j.fechar();process.exit(0);
