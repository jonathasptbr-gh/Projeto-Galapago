import { inicioDoMundo } from '@w/sim/mapa/inicio';
import { beirasEmVolta } from '@t/apoio/lamina_solta';
const L=(b:any[],a:number)=>b.filter(p=>p.alto>a).reduce((n,p)=>n+p.comprimento,0);
for(const [s,x,z,r] of [[6,-226,-13,12],[42,-654,-105,20],[14,-833,443,20],[2024,-610,-23,20],[2,-1070,-484,10],[1,-271,-1064,10]] as number[][]){const b=beirasEmVolta(x,z,r,s);console.log(s,x,z,L(b,-9).toFixed(0),'>.12',L(b,.12).toFixed(1),'>.2',L(b,.2).toFixed(1),'>.4',L(b,.4).toFixed(1),'pior',Math.max(...b.map(p=>p.alto)).toFixed(2),'fundo<-.05',b.filter(p=>p.alto<-.05).reduce((n,p)=>n+p.comprimento,0).toFixed(1));}
for(const s of [28,1234,4,23]){const [x,z]=inicioDoMundo(s),b=beirasEmVolta(x,z,56,s),t=L(b,-9);console.log(s,'começo',t.toFixed(0),(100*L(b,.12)/t).toFixed(2)+'%',(100*L(b,.2)/t).toFixed(2)+'%','fundo<-.05',b.filter(p=>p.alto<-.05).reduce((n,p)=>n+p.comprimento,0).toFixed(1));}
