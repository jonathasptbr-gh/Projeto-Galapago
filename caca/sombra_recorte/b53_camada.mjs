// Uma faixa sai da janela (vira fantasma da sombra ~1 s) e VOLTA: as copas dela continuam na camada da câmera?
import { base, saltar } from './base.mjs';
const j = await base({semente:+(process.argv[2]??42)});
await j.ev(()=>{const g=__GALAPAGO__; g.corpo._autoEspera=1e9; g.corpo.autonomia='parado';
 window.censo=()=>{const r={origem:g.janela.origem.join(','),chunks:0,copas:0,copasSemCor:0,instSemCor:0,troncos:0,troncosSemCor:0,outros:0,outrosSemCor:0,ativas:g.esmaecerSombra.estado.ativas,comecadas:g.esmaecerSombra.estado.comecadas,chunksRuins:[]};
  const gr=g.scene.getObjectByName('chunks'); for(const c of gr.children){r.chunks++; c.traverse(o=>{ if(!o.isInstancedMesh||!o.name.startsWith('flora:'))return; const t=o.userData.tipo, ruim=!o.layers.test(g.rig.camera.layers); const k=t==='copa'?'copas':t==='tronco'?'troncos':'outros'; r[k]++; if(ruim){r[k+'SemCor']++; if(k==='copas'){r.instSemCor+=o.count; if(!r.chunksRuins.includes(c.name))r.chunksRuins.push(c.name);}}});} return r;};
 window.andar=(dx)=>{const c=g.mundo.celulaDe(g.corpo.pos); for(let k=0;k<8;k++)for(const s of [1,-1]){const p={x:c.x+dx,y:c.y+s*k}; if(g.mundo.andavel(p,'superficie')){g.corpo.pos=g.mundo.centro(p);return p}}}});
const l=async(t)=>console.log(t, JSON.stringify(await j.ev(()=>censo())));
await l('inicio');
const espera=async()=>{for(let i=0;i<14;i++){await j.passar(300,30);await new Promise(r=>setTimeout(r,120));}};
for(const d of [20,-28,28,-28]){ await j.ev((d)=>andar(d),d); await espera(); await l('anda '+d); }
console.log(j.erros); await j.fechar(); process.exit(0);
