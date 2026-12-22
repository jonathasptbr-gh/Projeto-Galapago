// chega à beira com o dedo; mesma beira com sede 0,99 (controle: não começa a beber → pasta logo). argv: sede, passeio?, dt
import { abrir, est } from './ap.mjs';
const sede=+process.argv[2], dt=+(process.argv[3]??16.7), sd=+(process.argv[4]??42);
const pos={semente:42,origemX:112,origemZ:-128,x:165.15,z:-73.26,olharX:1,olharZ:0};
const j=await abrir({semente:42,pref:{'galapago-sobrevivencia':'1','galapago-dieta':'herbivora','galapago-vida-v1':JSON.stringify({versao:1,relogioS:810000,posicao:pos,sobrevivencia:{necessidades:{fome:.3,sede,sono:1,vida:1,venenoS:0,queimaduraS:0,apagada:false},ciclo:{idadeDias:1,luas:0},afinidade:.6,recusas:{},dormindo:false,molhado:0}})}});
// passo curto de dedo na própria beira: a espera do passeio recomeça em 5 s ao fim da rota
await j.toque('touchStart',[[180,400,1]]);for(let k=1;k<=6;k++){await j.toque('touchMove',[[180-k*5,400,1]]);await j.passar(33);}await j.toque('touchEnd',[]);
let ev=[],ult='';for(let k=0;k<200;k++){await j.passar(100,dt);const e=await est(j),av=await j.ev(()=>document.getElementById('avisoNec').textContent);const s=`${e.des?'anda':'parada'} "${av}" pasto ${e.s.comeu?.grama??0}`;if(s!==ult){ev.push(`${((k+1)/10).toFixed(1)}s ${s} sede ${e.s.sede} pos ${e.pos}`);ult=s;}}
console.log('sede inicial',sede,'dt',dt,'\n'+ev.slice(0,14).join('\n'));console.log(j.erros);await j.fechar();process.exit(0);
