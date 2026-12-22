// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// Aparelho deitado: anda na diagonal e fotografa o quadro em que o canto da tela passa da borda do mapa montado.
import { abrir } from '../jogo.mjs';
const [L=732,A=330,modo='foto']=process.argv.slice(2);
const j = await abrir({ semente: 42, largura:+L, altura:+A, base: process.env.BASE });
const r = await j.ev(async () => {
  const g=window.__GALAPAGO__, c=window.__caca, V=g.rig.focus.constructor, v=new V(), d=new V();
  const a=Math.PI/4; let melhor=null, maxF=0, n=0;
  g.rig.yaw=Math.atan2(-Math.cos(a),-Math.sin(a));
  const canto=()=>{const cam=g.rig.camera; cam.updateMatrixWorld(); cam.getWorldDirection(d); const o=g.origem,w=g.janela.largura; let m=-99,q=null;
    for(const [sx,sy] of [[-1,-1],[1,-1],[1,1],[-1,1]]){v.set(sx,sy,-1).unproject(cam);const t=(g.rig.focus.y-v.y)/d.y,x=v.x+d.x*t,z=v.z+d.z*t;const f=Math.max(o.x-x,x-o.x-w,o.y-z,z-o.y-w);if(f>m){m=f;q=[sx,sy,+x.toFixed(1),+z.toFixed(1)];}}return [m,q];};
  for(;n<1200;n++){
    if(!g.corpo.emRota()||g.corpo.totalTraco()-g.corpo.tracoT<1500){const p=g.corpo.pos,pts=[];for(let k=0;k<=40;k++)pts.push({x:p.x+Math.cos(a)*k*48,y:p.y+Math.sin(a)*k*48});g.corpo.comandar({acao:'mover',alvo:pts[40],pontos:pts},g.mundo,g.alvos);}
    c.quadro(1000/60); await new Promise(r=>setTimeout(r,6));
    const [m,q]=canto(); if(m>2.0){melhor={n,m,q};break;}
  }
  c.desenho=true; c.quadro(1); await new Promise(r=>setTimeout(r,300));
  const cv=document.querySelector('#game'); c.quadro(1);
  return {melhor,o:g.origem,w:g.janela.largura,png:cv.toDataURL('image/png')};
});
const {writeFileSync}=await import('node:fs'); writeFileSync(new URL('./borda.png',import.meta.url),Buffer.from(r.png.split(',')[1],'base64')); delete r.png;
console.log(JSON.stringify(r),j.erros.slice(0,2)); await j.fechar(); process.exit(0);
