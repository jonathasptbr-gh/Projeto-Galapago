// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// Zoom próximo + rota: onde a criatura aparece na tela (NDC; |x| ou |y| > 1 = fora da tela).
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 360, altura: 780, base: process.env.BASE });
for (const H of (process.argv[2]??'6').split(',').map(Number)) for (const [modo,u] of (process.argv[3]??'8,16,30').split(',').map((u)=>['rota',+u])) {
  const r=await j.ev(async({H,u})=>{const g=window.__GALAPAGO__,c=window.__caca,V=g.rig.focus.constructor,v=new V();
    g.corpo.cancelarRota(); g.rig.setHeight(H); await c.passar(1500,1000/60);
    const p=g.corpo.pos,a=-g.rig.yaw; // rota para o alto da tela
    const dx=-Math.sin(g.rig.yaw),dz=-Math.cos(g.rig.yaw),pts=[]; const PX=32; for(let k=0;k<=30;k++)pts.push({x:p.x+dx*k/30*u*PX,y:p.y+dz*k/30*u*PX});
    const cmd=g.corpo.comandar({acao:'mover',alvo:pts[30],pontos:pts},g.mundo,g.alvos);
    let q=0,fora=0,minY=9,maxX=0,seg=0,maxSeg=0;const serie=[];
    for(let n=0;n<60*6&&(g.corpo.emRota()||n<5);n++){c.quadro(1000/60);if(n%8==0)await new Promise(r=>setTimeout(r,0));const cam=g.rig.camera;cam.updateMatrixWorld();v.copy(g.world.wolf.root.position);v.y+=g.world.wolf.foot+0.5;v.project(cam);q++;const f=Math.abs(v.x)>1||Math.abs(v.y)>1;if(f){fora++;seg++;maxSeg=Math.max(maxSeg,seg);}else seg=0;minY=Math.min(minY,v.y);maxX=Math.max(maxX,Math.abs(v.x));if(n%30==0)serie.push(+v.y.toFixed(2));}
    return {cmd,rotaU:+(g.corpo.totalTraco()/PX).toFixed(1),quadros:q,fora,foraSegSeguidos:+(maxSeg/60).toFixed(2),menorY:+minY.toFixed(2),maiorX:+maxX.toFixed(2),serie:serie.slice(0,12)};},{H,u});
  console.log('altura',H,'rota de',u,'u:',JSON.stringify(r));
}
console.log(j.erros.slice(0,2)); await j.fechar(); process.exit(0);
