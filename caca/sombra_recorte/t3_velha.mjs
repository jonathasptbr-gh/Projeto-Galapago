// Sombra guardada × refeita, depois de cada evento (o passe de sombra desenha de verdade em todo quadro).
import { base, saltar } from './base.mjs';
const t0=Date.now(); const qual=process.argv[2]??'a';
const j = await base({semente:+(process.argv[3]??42)});
await j.ev(()=>{const g=__GALAPAGO__,c=__caca; g.corpo._autoEspera=1e9; g.corpo.autonomia='parado';
 const sm=g.pipeline.renderer.shadowMap, v=sm.render; sm.render=function(...a){const d=c.desenho;c.desenho=true;try{return v.apply(sm,a)}finally{c.desenho=d}};
 g.tempo.pularPara({hora:10}); g.clima.forcar('limpo'); relogio(false);
 window.conf2=(rot)=>{const s=g.cacheSombra; const A=foto(); const ua=s.ultimo+':'+s.ultimoMotivo+':'+s.seguidos; g.invalidarSombra('caca'); const N=foto(); return {rot,ua,mundo:s.mundo,...dif(A,N,10)}}});
const passo=async(rot,f,ms=500,arg)=>{ if(f) await j.ev(f,arg); await j.passar(ms,33); console.log(((Date.now()-t0)/1000).toFixed(0),JSON.stringify(await j.ev((r)=>conf2(r),rot))); await j.passar(100,33);};
const esp=()=>new Promise(r=>setTimeout(r,800));
if(qual==='a'){
 await passo('parado',null); await passo('parado2',null);
 await passo('giro',()=>{const g=__GALAPAGO__;g.rig.yaw+=0.7;g.rig.updatePosition()});
 await passo('zoom perto',()=>{const g=__GALAPAGO__;g.rig.setHeight(8)});
 await passo('zoom longe',()=>{const g=__GALAPAGO__;g.rig.setHeight(18.7)});
 await passo('zoom perto de novo',()=>{const g=__GALAPAGO__;g.rig.setHeight(7)});
 await passo('longe',()=>{const g=__GALAPAGO__;g.rig.setHeight(17)});
 await j.ev(()=>__GALAPAGO__.editarRelevo('cratera')); await j.passar(300,33); await esp(); await passo('cratera',null,600);
 await j.ev(()=>__GALAPAGO__.editarRelevo('aterro')); await j.passar(300,33); await esp(); await passo('aterro',null,600);
 for(let k=0;k<4;k++) await passo('andando '+k,()=>{const g=__GALAPAGO__;const c=g.mundo.celulaDe(g.corpo.pos);const p=[];for(let k=0;k<=6;k++)p.push(g.mundo.centro({x:c.x+k,y:c.y+(k>>1)}));g.corpo.tracar(p,g.mundo,true);g.corpo.finalizarRota()},700);
 await passo('parou',null,2500);
}else if(qual==='b'){
 await passo('parado',null);
 await passo('fogo',()=>{const g=__GALAPAGO__;const c=g.mundo.celulaDe(g.corpo.pos);for(let y=-5;y<=5;y++)for(let x=-5;x<=5;x++)g.fogo.acender({x:c.x+x,y:c.y+y})});
 await passo('fogo 20s',()=>{for(let i=0;i<40;i++)__GALAPAGO__.fogo.passo(0.5)});
 await passo('fogo 5min',()=>{for(let i=0;i<600;i++)__GALAPAGO__.fogo.passo(0.5)});
 for(const [e,d] of [[1,10],[2,3],[2,12],[2,22],[3,10],[0,3]]) await passo(`estacao ${e} dia ${d}`,([e,d])=>__GALAPAGO__.tempo.pularPara({estacao:e,diaDaEstacao:d,hora:10}),500,[e,d]);
 await passo('neve',()=>{const g=__GALAPAGO__;g.tempo.pularPara({estacao:3,diaDaEstacao:14,hora:11});g.clima.forcar('chuva',-5)},4000);
 await passo('limpo',()=>__GALAPAGO__.clima.forcar('limpo'),1000);
 for(const h of [6.2,6.6,17.6,18.1,21]) await passo('hora '+h,(h)=>__GALAPAGO__.tempo.pularPara({hora:h}),500,h);
}else if(qual==='c'){
 await passo('parado',null);
 const z=(h)=>j.ev((h)=>__GALAPAGO__.rig.setHeight(h),h);
 for(const h of [8,17,6,18.75]){await z(h);await passo('zoom '+h,null);}
 for(const [w,h] of [[480,240],[240,480],[480,240]]){await j.page.setViewportSize({width:w,height:h});await j.passar(100,33);await passo('tela '+w,null,200);await esp();await z(7);await passo('tela perto '+w,null,300);await z(17);await passo('tela longe '+w,null,300);}
 // a janela anda e, com a faixa ainda esmaecendo, cratera + zoom
 await j.ev(()=>{const g=__GALAPAGO__,c=g.mundo.celulaDe(g.corpo.pos);for(let k=0;k<9;k++)for(const s of [1,-1]){const p={x:c.x+20,y:c.y+s*k};if(g.mundo.andavel(p,'superficie')){g.corpo.pos=g.mundo.centro(p);return}}});
 for(let i=0;i<40&&!(await j.ev(()=>__GALAPAGO__.esmaecerSombra.estado.ativas>0));i++){await j.passar(100,33);await new Promise(r=>setTimeout(r,60));}
 await j.ev(()=>{__GALAPAGO__.editarRelevo('cratera');__GALAPAGO__.rig.setHeight(8)}); await passo('esmaecendo+cratera',null,200); await esp(); await passo('depois',null,2500);
}
console.log(j.erros); await j.fechar(); process.exit(0);
