// morte com o painel ⚙ aberto; o dedo desliga. controle: não desliga -> recomeça
import { abrir, tap, est, dorme, save } from './ap.mjs';
const desliga=process.argv[2]==='off';
const j=await abrir({semente:7,pref:{'galapago-sobrevivencia':'1','galapago-vida-v1':save(7,{sede:0,fome:0,vida:.004})}});
const m=()=>j.ev(()=>{const m=document.getElementById('morte');return {hidden:m.hidden,txt:m.textContent,visivel:!m.hidden&&getComputedStyle(m).display, bg:getComputedStyle(m).backgroundColor}});
await tap(j,'#config'); await dorme(400);
let k=0; for(;k<400&&(await m()).hidden;k++) await j.passar(100,33);
console.log('morreu por necessidade natural após',k/10,'s',await m());
if(desliga){ const t0=Date.now(); console.log('toque aceito',await tap(j,'#sobrevivencia'),'em',Date.now()-t0,'ms reais'); await tap(j,'#configFechar');
 for(const s of [3,10,30]){ await j.passar(s*1000,50); console.log('+',s,'s',await m(),'morta',(await est(j)).s.morta); }
 const p0=await est(j); await j.toque('touchStart',[[180,400,1]]); for(let k=1;k<=12;k++){await j.toque('touchMove',[[180,400-k*15,1]]);await j.passar(33);} await j.toque('touchEnd',[]); await j.passar(3000); const p1=await est(j);
 console.log('segue jogável: traço andou de',p0.pos,'a',p1.pos,await m());
 await j.recarregar(); console.log('recarga',await m(),(await est(j)).s.morta);
} else { const n=j.page.waitForEvent('load',{timeout:40000}); await j.passar(3300).catch(()=>{}); await n; await j.page.waitForFunction(()=>window.__GALAPAGO__&&document.querySelector('#loading')?.classList.contains('off'),null,{timeout:60000}); console.log('controle: recomeçou',await m()); }
console.log(j.erros); await j.fechar(); process.exit(0);
