import { abrir as ab } from '../jogo.mjs'; import { servir } from '../vida/servidor.mjs'; export { est } from '../vida/apoio.mjs';
export const abrir = async (o={}) => ab({ largura: 360, altura: 720, ...o, base: await servir() });
const dorme = (ms) => new Promise((r)=>setTimeout(r,ms));
// toque real por CDP no centro do elemento; diz quem está por cima
export const tap = async (j, sel) => {
  const p = await j.ev((s)=>{ const e=document.querySelector(s); for (let d=e.closest('details'); d; d=d.parentElement.closest('details')) d.open=true; e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); const x=r.x+r.width/2,y=r.y+r.height/2, t=document.elementFromPoint(x,y); return {x,y,ok:t===e||e.contains(t),quem:t?.id||t?.tagName}; }, sel);
  if (!p.ok) console.log('  toque coberto', sel, p);
  await j.toque('touchStart',[[p.x,p.y,9]]); await dorme(40); await j.toque('touchEnd',[]); await dorme(150); await j.passar(50); return p.ok;
};
export const opcao = async (j) => { await tap(j,'#config'); await dorme(400); const ok=await tap(j,'#sobrevivencia'); await tap(j,'#configFechar'); await dorme(400); return ok; };
// traço real de dedo, dx,dy em px de tela a partir do centro
export const traco = async (j, dx, dy, solta=true, x0=180, y0=400) => { await j.toque('touchStart',[[x0,y0,1]]); for(let k=1;k<=12;k++){ await j.toque('touchMove',[[x0+dx*k/12,y0+dy*k/12,1]]); await j.passar(33);} if(solta) await j.toque('touchEnd',[]); };
export const save=(semente,n={},c={},pos=null,h=810000)=>JSON.stringify({versao:1,relogioS:h,posicao:pos,sobrevivencia:{necessidades:{fome:.9,sede:.9,sono:.9,vida:1,venenoS:0,queimaduraS:0,apagada:false,...n},ciclo:{idadeDias:1,luas:0,...c},afinidade:.6,recusas:{},dormindo:false,molhado:0}});
export { dorme };
