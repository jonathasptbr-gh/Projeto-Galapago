// soltar um dos dois dedos na barra: PointerEvents registrados
import { abrir } from '../jogo.mjs';
const j=await abrir({base:process.env.BASE,semente:7,largura:390,altura:844});
await j.ev(()=>{window.__l=[];for(const t of['pointerdown','pointermove','pointerup','pointercancel'])document.getElementById('bar').addEventListener(t,e=>__l.push(t.slice(7)+e.pointerId+'@'+Math.round(e.clientX)+' yaw'+(__GALAPAGO__.rig.yaw*57.2958).toFixed(1)))});
await j.toque('touchStart',[[120,20,1]]);await j.toque('touchStart',[[120,20,1],[280,20,2]]);
for(const modo of [process.argv[2]??'lista']){await j.toque('touchEnd',modo==='lista'?[[120,20,1]]:[[280,20,2]]);}
for(let k=1;k<=4;k++){await j.toque('touchMove',[[120+k*8,20,1]]);await j.passar(17)}
console.log((await j.ev(()=>window.__l)).join('\n'));await j.fechar();process.exit(0);
