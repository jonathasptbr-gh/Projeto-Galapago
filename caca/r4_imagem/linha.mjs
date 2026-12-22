import { base, assentar, ir } from './base.mjs';
const j = await base({semente:42, q:process.argv[2]??''});
await j.ev(()=>{__GALAPAGO__.tempo.pularPara({estacao:1,diaDaEstacao:10,hora:10});__GALAPAGO__.clima.forcar('limpo');relogio(false)});
await assentar(j,2000);
const q={x:160,y:2.02,z:-70,yaw:0,h:18.75};
// quadro do jogo de verdade
console.log(await j.ev(q=>{ const g=__GALAPAGO__,c=__caca; camera(q); c.desenho=true; g.testeGpu.desenharParado(); const t=g.pipeline.target,b=new Uint8Array(t.width*t.height*4); g.pipeline.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,b); __fotos.real={b,w:t.width,h:t.height};
 foto('l0',q);
 const res={}; const m=[...uniformes()].filter(([u,n])=>/Agua|tAgua/.test(n)); 
 for(const [k,f] of [['uAguaMarolas',v=>0],['uAguaCausticas',v=>0],['uAguaReflexo',v=>0],['uAguaEspumaForca',v=>0],['uAguaLama',null],['uNuvemForca',null],['uAguaRefracaoForca',v=>0]]){ const us=m.filter(([u,n])=>n.endsWith('.'+k)); res[k]=us.map(([u])=>typeof u.value==='object'?(u.value.toArray?.()??'obj'):u.value).join('|'); }
 return res;},q));
await j.salvar('linha_real','real');
await j.salvar('linha_l0','l0');
await j.fechar(); process.exit(0);
