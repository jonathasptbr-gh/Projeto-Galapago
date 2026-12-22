// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// Só com o dedo: pinça até o zoom máximo, desenha um caminho e segue desenhando enquanto a câmera anda. A criatura sai da tela?
import { abrir } from '../jogo.mjs';
const W=360,A=780,auto=process.argv[2]??'1',lado=process.argv[3]??'frente',H=process.argv[4];
const j = await abrir({ semente: 42, largura: W, altura: A, pref:{'galapago-camera-auto':auto}, base: process.env.BASE });
const ndc=()=>j.ev(()=>{const g=window.__GALAPAGO__,v=new g.rig.focus.constructor(),cam=g.rig.camera;cam.updateMatrixWorld();v.copy(g.world.wolf.root.position);v.y+=g.world.wolf.foot+0.5;v.project(cam);return {x:+v.x.toFixed(2),y:+v.y.toFixed(2),h:+g.rig.height.toFixed(1),resta:+((g.corpo.totalTraco()-g.corpo.tracoT)/32).toFixed(1)}});
await j.toque('touchStart',[[170,400,1],[190,430,2]]);
for(let k=1;k<=12;k++){await j.toque('touchMove',[[170-k*10,400-k*20,1],[190+k*10,430+k*20,2]]);await j.passar(17);}
await j.toque('touchEnd',[]);await j.passar(800);
if(H)await j.ev((h)=>window.__GALAPAGO__.rig.setHeight(h),+H),await j.passar(200);
console.log('depois da pinça',await ndc());
const y0=A*0.62, alvo=lado==='frente'?[W/2,130]:[W-12,A*0.5];
await j.toque('touchStart',[[W/2,y0,1]]);await j.passar(17);
const S=[];let n=0;
for(let k=1;k<=20;k++){await j.toque('touchMove',[[W/2+(alvo[0]-W/2)*k/20,y0+(alvo[1]-y0)*k/20,1]]);await j.passar(33);}
for(let k=0;k<50;k++){const t=k%2?3:-3;await j.toque('touchMove',[[alvo[0]+(lado==='frente'?t:-Math.abs(t)),alvo[1]+t,1]]);await j.passar(66);if(k%4===0)S.push(await ndc());}
await j.toque('touchEnd',[]);
console.log('dedo ainda desenhando:',JSON.stringify(S));
const T=[];for(let k=0;k<10;k++){await j.passar(400);T.push(await ndc());}
console.log('dedo solto, a cada 0,4 s:',JSON.stringify(T));
const f=[...S,...T].filter(p=>Math.abs(p.x)>1||Math.abs(p.y)>1).length;
console.log('auto',auto,lado,'ESPERADO: |x|,|y| <= 1 sempre; OBTIDO: fora em',f,'de',S.length+T.length,'amostras',j.erros.slice(0,2));
await j.fechar();process.exit(0);
