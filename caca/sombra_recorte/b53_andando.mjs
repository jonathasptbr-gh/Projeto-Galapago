// O mesmo, ANDANDO de verdade por rotas traçadas: vai ~24 células para um lado e volta.
import { base } from './base.mjs';
const t0=Date.now(); const j = await base({semente:+(process.argv[2]??42)});
await j.ev(()=>{const g=__GALAPAGO__; g.corpo._autoEspera=1e9; g.corpo.autonomia='parado';
 const o0=g.janela.origem.slice(), c0=g.mundo.celulaDe(g.corpo.pos); window.gx=()=>g.janela.origem[0]+g.mundo.celulaDe(g.corpo.pos).x; window.x0=gx();
 window.rota=(dir)=>{const c=g.mundo.celulaDe(g.corpo.pos);const p=[];for(let k=0;k<=8;k++)p.push(g.mundo.centro({x:c.x+dir*k,y:c.y}));g.corpo.tracar(p,g.mundo,true);g.corpo.finalizarRota()};
 window.censo=()=>{const r={andou:gx()-x0,origem:g.janela.origem.join(','),copas:0,copasSemCor:0,caidas:0,caidasSemCor:0,caidasVazias:0};
  for(const c of g.scene.getObjectByName('chunks').children)c.traverse(o=>{if(!o.isInstancedMesh||!o.name.startsWith('flora:'))return;const t=o.userData.tipo,ruim=!o.layers.test(g.rig.camera.layers);if(t==='copa'){r.copas++;if(ruim)r.copasSemCor++}if(t==='copa_caida'){r.caidas++;if(ruim)r.caidasSemCor++;if(!o.geometry.attributes.position.count)r.caidasVazias++}});return r}});
const l=async(t)=>console.log(((Date.now()-t0)/1000).toFixed(0),t,JSON.stringify(await j.ev(()=>censo())));
await l('inicio'); let o=await j.ev(()=>__GALAPAGO__.janela.origem.join());
for(const dir of [1,-1]) for(let k=0;k<7&&Date.now()-t0<100000;k++){ await j.ev((d)=>rota(d),dir); for(let i=0;i<4;i++){await j.passar(600,33);await new Promise(r=>setTimeout(r,80));} const n=await j.ev(()=>__GALAPAGO__.janela.origem.join()); if(n!==o){o=n;await j.passar(1500,33);await l('janela nova, rumo '+dir);} }
await l('fim'); console.log(j.erros); await j.fechar(); process.exit(0);
