import { abrir } from '../jogo.mjs';
const j=await abrir({base:process.env.BASE,semente:7,largura:390,altura:844});
const yaw=()=>j.ev(()=>+(window.__GALAPAGO__.rig.yaw*180/Math.PI).toFixed(2));
const el=(x,y)=>j.ev(([x,y])=>document.elementFromPoint(x,y)?.id,[x,y]);
console.log('alvo',await el(120,20),await el(280,20));
const s=[await yaw()];await j.toque('touchStart',[[120,20,1]]);
for(let k=1;k<=5;k++){await j.toque('touchMove',[[120+k*4,20,1]]);await j.passar(17);s.push(await yaw());}
console.log('CONTROLE um dedo +20px',s.join(' '));
// 2o dedo so encosta, parado; o 1o continua
await j.toque('touchStart',[[140,20,1],[280,20,2]]);await j.passar(17);const t=[await yaw()];
for(let k=1;k<=5;k++){await j.toque('touchMove',[[140+k*4,20,1],[280,20,2]]);await j.passar(17);t.push(await yaw());}
console.log('2o dedo PARADO, 1o +20px (esperado +-7)',t.join(' '));
await j.toque('touchEnd',[[160,20,1]]);await j.passar(17);const u=[await yaw()];
for(let k=1;k<=5;k++){await j.toque('touchMove',[[160+k*8,20,1]]);await j.passar(17);u.push(await yaw());}
console.log('2o saiu, 1o +40px (esperado +-14)',u.join(' '));
await j.toque('touchEnd',[]);
// controle: 2o dedo na tela, nao na barra
await j.toque('touchStart',[[120,20,1]]);await j.toque('touchStart',[[120,20,1],[280,600,2]]);const w=[await yaw()];
for(let k=1;k<=5;k++){await j.toque('touchMove',[[120+k*4,20,1],[280,600,2]]);await j.passar(17);w.push(await yaw());}
console.log('CONTROLE 2o dedo fora da barra',w.join(' '));
await j.fechar();process.exit(0);
