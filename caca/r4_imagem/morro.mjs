// O lobo some atras do morro? Conta os pixels dele com e sem o terreno, na camera do jogo assentada.
import { base, assentar, ir } from './base.mjs';
const [sem='42',X='',Z='',qtd='14',alt='10']=process.argv.slice(2); const t0=Date.now();
const j = await base({semente:+sem, q: X?`x=${X}&z=${Z}`:''});
await j.ev(()=>{__GALAPAGO__.tempo.pularPara({estacao:1,diaDaEstacao:10,hora:12});__GALAPAGO__.clima.forcar('limpo');relogio(false)});
await assentar(j,800);
const alvos=await j.ev(([qtd])=>{const g=__GALAPAGO__,J=g.janela,o={x:J.origem[0],y:J.origem[1]};const R=J.relevo;const h=(x,z)=>{const r=R.resolucao,st=R.largura*r+3;const ix=Math.round((x-R.origem[0])*r),iz=Math.round((z-R.origem[1])*r);return R.base[(iz+1)*st+ix+1]};window.H=h;
 const c=[];for(let x=o.x+14;x<o.x+66;x+=1)for(let z=o.y+14;z<o.y+66;z+=1){const h0=h(x+.5,z+.5);const cel={x:x-o.x,y:z-o.y};if(!g.mundo.andavel(cel,'superficie'))continue;for(let a=0;a<8;a++){const yaw=a*Math.PI/4;let m=0;for(let s=.5;s<8;s+=.5)m=Math.max(m,(h(x+.5+Math.sin(yaw)*s,z+.5+Math.cos(yaw)*s)-h0)/s);c.push([m,x+.5,z+.5,yaw])}}
 c.sort((a,b)=>b[0]-a[0]);const r=[];for(const k of c){if(r.every(q=>Math.hypot(q[1]-k[1],q[2]-k[2])>3))r.push(k);if(r.length>=qtd)break}return r},[+qtd]);
console.log('inclinacoes',alvos.map(a=>a[0].toFixed(2)).join(' '));
let i=0,ruim=0;
for(const [m,x,z,yaw] of alvos){ if(Date.now()-t0>95000)break;
 await ir(j,x,z);await j.ev(([y,a])=>{const g=__GALAPAGO__;g.rig.yaw=y;g.rig.setHeight(a)},[yaw,i%2?18.75:+alt]);await j.passar(3000,33);
 const r=await j.ev(()=>{const g=__GALAPAGO__,c=__caca;const cont=(terr)=>{const e=[];const w=g.world.wolf.root;g.scene.traverse(o=>{if(o.isMesh&&o.visible){let p=o,d=false;while(p){if(p===w)d=true;p=p.parent}if(!d&&!(terr&&o.name==='terreno_gerado')){o.visible=false;e.push(o)}}});
   const t=g.pipeline.target,b=new Uint8Array(t.width*t.height*4);const go=()=>{c.desenho=true;try{g.pipeline.render(g.scene,g.rig.camera);g.pipeline.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,b)}finally{c.desenho=false}return b.slice()};
   const A=go();const wv=w.visible;w.visible=false;const B=go();w.visible=wv;for(const o of e)o.visible=true;return [A,B]};
   const F=cont(false),T=cont(true);let livre=0,com=0;const d=(Q,i)=>Q[0][i]!==Q[1][i]||Q[0][i+1]!==Q[1][i+1]||Q[0][i+2]!==Q[1][i+2];for(let i=0;i<F[0].length;i+=4)if(d(F,i)){livre++;if(d(T,i))com++}const p=onde();return {h:g.rig.height,pitch:+(((g.rig.pitch+g.rig.ajustePitch)*180/Math.PI).toFixed(0)),x:p.x,z:p.z,livre,com}});
 const v=r.com/r.livre; if(v<0.6){ruim++;await j.ev(()=>{const g=__GALAPAGO__,c=__caca;c.desenho=true;g.testeGpu.desenharParado();const t=g.pipeline.target,b=new Uint8Array(t.width*t.height*4);g.pipeline.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,b);c.desenho=false;__fotos.m={b,w:t.width,h:t.height}});await j.salvar(`morro_${sem}_${i}`,'m');}
 console.log(i,'incl',m.toFixed(2),'yaw',yaw.toFixed(2),JSON.stringify(r),'visivel',(100*v).toFixed(0)+'%');i++;}
console.log('escondido (<60%)',ruim,'de',i); await j.fechar(); process.exit(0);
