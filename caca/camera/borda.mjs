// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// A vista (4 cantos no plano do foco) sai da janela de mapa montada? Andando reto na diagonal.
import { abrir } from '../jogo.mjs';
const [L,A,modo='rota',ang='45']=process.argv.slice(2);
const j = await abrir({ semente: 42, largura:+L, altura:+A, base: process.env.BASE });
const r = await j.ev(async ({modo,ang}) => {
  const g=window.__GALAPAGO__, c=window.__caca; const THREE_V=g.rig.focus.constructor;
  const v=new THREE_V(), d=new THREE_V();
  const a=ang*Math.PI/180; let pior=0, quadros=0, fora=0, ex=null, shifts=0, og=g.origem;
  const t0=performance.now();
  g.rig.yaw=Math.atan2(-Math.cos(a),-Math.sin(a));
  let n=0,semRota=0;
  for(;n<60*8;n++){
    if(modo==='rota' && (!g.corpo.emRota() || g.corpo.totalTraco()-g.corpo.tracoT<1500)){
      const p=g.corpo.pos; const pts=[]; for(let k=0;k<=40;k++) pts.push({x:p.x+Math.cos(a)*k*48,y:p.y+Math.sin(a)*k*48});
      g.corpo.comandar({acao:'mover',alvo:pts[40],pontos:pts},g.mundo,g.alvos);
    }
    if(modo==='wasd' && n===0) window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',key:'w',bubbles:true}));
    c.quadro(1000/60);
    await new Promise(r=>setTimeout(r,8)); // ~tempo real: o Worker acompanha
    const cam=g.rig.camera; cam.updateMatrixWorld(); cam.getWorldDirection(d);
    const o=g.origem, w=g.janela.largura, h=g.janela.altura; quadros++;
    if(o.x!==og.x||o.y!==og.y){shifts++;og=o;}
    let m=0, qual=null;
    for(const [sx,sy] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      v.set(sx,sy,-1).unproject(cam); const t=(g.rig.focus.y-v.y)/d.y; const x=v.x+d.x*t,z=v.z+d.z*t;
      const f=Math.max(o.x-x,x-(o.x+w),o.y-z,z-(o.y+h)); if(f>m){m=f;qual=[sx,sy];}
    }
    if(m>0){fora++; if(m>pior){pior=m;ex={n,qual,m:+m.toFixed(2),corpo:[+(g.corpo.pos.x/ (g.corpo.pos.x? 1:1)).toFixed(0),+g.corpo.pos.y.toFixed(0)],o,w,h,foco:[g.rig.focus.x.toFixed(1),g.rig.focus.z.toFixed(1)]};}}
  }
  return {quadros,fora,pior,ex,shifts,rota:g.corpo.emRota(),pos:g.corpo.pos,yaw:g.rig.yaw,larg:g.janela.largura};
},{modo,ang:+ang});
console.log(L,A,modo,ang,JSON.stringify(r),j.erros.slice(0,3));
await j.fechar(); process.exit(0);
