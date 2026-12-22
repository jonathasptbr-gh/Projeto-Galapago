// O que muda na tela no quadro da troca de janela, com a camera parada.
import { base, assentar, ir, espera } from './base.mjs';
const [sem='42',cond='verao',X='',Z='',n='3',dir='1']=process.argv.slice(2); const t0=Date.now();
const j = await base({semente:+sem, q:X?`x=${X}&z=${Z}`:''});
await j.ev((c)=>{const g=__GALAPAGO__;relogio(false);const est={verao:1,neve:3,cheia:1,outono:2,fogo:1,noite:1}[c];g.tempo.pularPara({estacao:est,diaDaEstacao:12,hora:c==='noite'?23:10});g.clima.forcar('limpo');
 window.preparar=()=>{ if(c==='neve'||c==='outono'){const cl={...g.clima.atualizar(g.tempo.estado()),neve:c==='neve'?1:0,temperatura:c==='neve'?-6:10,chuva:0};for(let i=0;i<30;i++)g.superficie.passo(1800,cl,est);} if(c==='cheia')g.simularChuva(1,60);}; preparar();},cond);
await assentar(j,1600);
const D=+dir;
for(let k=0;k<+n&&Date.now()-t0<90000;k++){
 const o=await j.ev(()=>onde()); const lim=D>0?o.ox+55.4:o.ox+24.6;
 await ir(j,lim-4*D,o.z);await assentar(j,1200);await ir(j,lim,o.z);await assentar(j,2800);
 const o1=await j.ev(()=>onde()); if(o1.ox!==o.ox)console.log('trocou cedo');
 const poses=await j.ev(p=>[0,2.4].map(y=>aqui({x:p.x,z:p.z,yaw:y,h:18.75})),o1);
 for(let i=0;i<2;i++)await j.ev(([i,q])=>foto('A'+i,q),[i,poses[i]]);
 await ir(j,lim+1.6*D,o.z); let q=0;while((await j.ev(()=>onde().ox))===o1.ox&&q++<40){await j.ev(()=>__caca.quadro(33));await espera(60);}
 for(let i=0;i<2;i++)await j.ev(([i,q])=>foto('B'+i,q),[i,poses[i]]);
 await assentar(j,2400);
 for(let i=0;i<2;i++)await j.ev(([i,q])=>foto('C'+i,q),[i,poses[i]]);
 for(let i=0;i<2;i++){const ab=await j.ev(i=>dif('A'+i,'B'+i),i),bc=await j.ev(i=>dif('B'+i,'C'+i),i);console.log(cond,k,i,JSON.stringify(o1.ox),'quadros',q,'antes>troca',JSON.stringify(ab),'troca>2s',JSON.stringify(bc),'s1',await j.ev(()=>__sombra1));
  if(ab.pct>.6){const t=`tr_${sem}_${cond}_${k}${i}`;await j.salvar(t+'_a','A'+i);await j.salvar(t+'_b','B'+i);await j.salvarDif(t+'_d','A'+i,'B'+i);}
  if(bc.pct>.6){const t=`tr_${sem}_${cond}_${k}${i}`;await j.salvar(t+'_b','B'+i);await j.salvar(t+'_c','C'+i);await j.salvarDif(t+'_e','B'+i,'C'+i);}}
}
console.log(j.erros);await j.fechar();process.exit(0);
