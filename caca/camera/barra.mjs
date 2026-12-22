// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// (a) dois dedos na barra; (b) giro do aparelho; (c) giro manual durante a rota.
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 360, altura: 740, base: process.env.BASE });
const yaw=()=>j.ev(()=>+(window.__GALAPAGO__.rig.yaw*180/Math.PI).toFixed(2));
const g0=await yaw();
await j.toque('touchStart',[[60,30,1]]); await j.passar(50);
await j.toque('touchStart',[[60,30,1],[300,30,2]]); await j.passar(50);
const seq=[];
for(let k=1;k<=4;k++){ await j.toque('touchMove',[[60+k,30,1],[300+k,30,2]]); await j.passar(17); seq.push(await yaw()); }
console.log('dois dedos na barra, cada um andou 4 px; esperado ~1,4 graus; yaw por passo', g0, seq);
await j.toque('touchEnd',[[304,30,2]]); await j.passar(50); const a=await yaw();
await j.toque('touchMove',[[264,30,2]]); await j.passar(50); 
console.log('um saiu, o outro arrastou -40 px (esperado -14 graus):', a, await yaw());
await j.toque('touchEnd',[]);
const est=()=>j.ev(()=>{const g=window.__GALAPAGO__,c=document.querySelector('#game'),r=c.getBoundingClientRect(),cam=g.rig.camera,m=g.pipeline.renderer.info.memory;return {in:[innerWidth,innerHeight],rect:[r.width,r.height],asp:+(cam.right/(cam.top-cam.bottom)*2).toFixed(3),buf:[c.width,c.height],alvo:[g.pipeline.getSize().w,g.pipeline.getSize().h],caixa:{...g.caixaSombra},map:[g.world.sun.shadow.map?.width,g.world.sun.shadow.map?.height],tex:m.textures,geo:m.geometries}});
console.log(await est());
for(let k=0;k<3;k++){ await j.page.setViewportSize({width:740,height:360}); await new Promise(r=>setTimeout(r,600)); await j.passar(200); if(k===0)console.log(await est()); await j.page.setViewportSize({width:360,height:740}); await new Promise(r=>setTimeout(r,600)); await j.passar(200); console.log(await est()); }
// (c)
await j.ev(()=>{const g=window.__GALAPAGO__,p=g.corpo.pos,pts=[];for(let k=0;k<=20;k++)pts.push({x:p.x-k*40,y:p.y-k*10});g.corpo.comandar({acao:'mover',alvo:pts[20],pontos:pts},g.mundo,g.alvos);});
await j.passar(3000); const y1=await yaw();
await j.toque('touchStart',[[50,30,1]]); const s=[];
for(let k=1;k<=20;k++){ await j.toque('touchMove',[[50+k*13,30,1]]); await j.passar(33); }
const y2=await yaw(); for(let k=0;k<6;k++){await j.passar(500); s.push(await yaw());}
console.log('giro manual de 260 px = 91 graus durante a rota:', y1,'->',y2,'com o dedo parado na barra, a cada 0,5 s:',s, 'rota', await j.ev(()=>window.__GALAPAGO__.corpo.emRota()));
console.log(j.erros.slice(0,3)); await j.fechar(); process.exit(0);
