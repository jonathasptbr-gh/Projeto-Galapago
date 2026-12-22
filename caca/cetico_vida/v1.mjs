import { abrir, opcao, traco, est, dorme } from './ap.mjs';
const modo=process.argv[2]; // nunca | off | on
const j=await abrir({semente:7}); await j.passar(500);
if(modo!=='nunca'){ console.log('toque ligou', await opcao(j)); await j.passar(2000); await dorme(4300); if(modo==='off') await opcao(j); }
const a0=await est(j); 
for(let k=0;k<5;k++){ await traco(j,0,-260); await j.passar(6000,33); } 
await dorme(modo==='on'?4300:0);
const a=await est(j), url=await j.ev(()=>location.search); await j.recarregar(); const d=await est(j);
const f=(e)=>`${e.pos} janela ${e.origem} h ${e.h.toFixed(2)} t ${e.t.toFixed(0)} ligada ${e.s?.ligada}`;
const D=(p,q)=>Math.hypot(p.pos[0]-q.pos[0],p.pos[1]-q.pos[1]).toFixed(1);
console.log(modo,'\n ao desligar:',f(a0),'\n antes:',f(a),url,'\n recarga:',f(d),'\n dist recarga-antes',D(a,d),'recarga-ponto do desligar',D(a0,d));
// link da mesma semente noutro lugar
await j.page.goto(`${j.url}?semente=7&x=320&z=320`,{waitUntil:'domcontentloaded'}); await j.page.waitForFunction(()=>window.__GALAPAGO__&&document.querySelector('#loading')?.classList.contains('off'),null,{timeout:60000}); await j.ev(()=>window.__caca.ligar());
console.log(' link x=320 z=320 ->',f(await est(j)));
console.log(j.erros); await j.fechar(); process.exit(0);
