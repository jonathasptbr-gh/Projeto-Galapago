// apagada por sono natural (save com sono quase 0) + dedo real, semente 7; controle: acordada parada / dedo parado sem traço
import { abrir, est, dorme, save } from './ap.mjs';
const apag=process.argv[2]==='apagada', lua=process.argv[2]==='lua';
const j=await abrir({semente:7,desenho:false,pref:{'galapago-sobrevivencia':'1','galapago-vida-v1':save(7,apag?{sono:.0005}:{},lua?{idadeDias:6.9925}:{})}});
const am=(n=60)=>j.ev(async(n)=>{const g=window.__GALAPAGO__,w=g.world.wolf,c=window.__caca,pe=w.root.getObjectByName('FFL');const p0={...g.corpo.pos},cam0=g.rig.camera.position.clone();let pata=0,ant=null,des=0;
 for(let k=0;k<n;k++){c.quadro(1000/60);w.root.updateMatrixWorld(true);const m=pe.matrixWorld.elements,a=[m[12]-w.root.position.x,m[13]-w.root.position.y,m[14]-w.root.position.z];if(ant)pata+=Math.hypot(a[0]-ant[0],a[1]-ant[1],a[2]-ant[2]);ant=a;if(g.corpo.emDeslocamento())des++;}
 return JSON.stringify({corpo:+(Math.hypot(g.corpo.pos.x-p0.x,g.corpo.pos.y-p0.y)/g.mundo.celulaPx).toFixed(2),pata:+pata.toFixed(3),des,cam:+g.rig.camera.position.distanceTo(cam0).toFixed(2),foco:[g.rig.focus.x.toFixed(2),g.rig.focus.z.toFixed(2)],quieta:g.corpo.bloqueio.quieta,wolf:(()=>{const v=w.root.position.clone();v.project(g.rig.camera);return [((v.x+1)*innerWidth/2)|0,((1-v.y)*innerHeight/2)|0]})()})},n);
if(lua){ // correndo, a lua chega sozinha
 await j.toque('touchStart',[[180,400,1]]);for(let k=1;k<=12;k++){await j.toque('touchMove',[[180,400-k*22,1]]);await j.passar(33);} await j.toque('touchEnd',[]);
 let k=0;for(;k<200&&(await est(j)).s.painelLua===null;k++) await j.passar(100);
 let e=await est(j);console.log('lua natural em',k/10,'s painel',e.s.painelLua,'em rota',e.rota,'idade',e.s.idadeDias);
 console.log('painel aberto 1:',await am());console.log('2:',await am());console.log('3:',await am());
 console.log('painel cobre',await j.ev(()=>{const r=document.getElementById('relatorio').getBoundingClientRect();return [r.x|0,r.y|0,r.right|0,r.bottom|0,innerWidth,innerHeight, document.getElementById('relatorio').innerText.slice(0,300)]}));
 await dorme(4300); const sv=await j.ev(()=>localStorage.getItem('galapago-vida-v1')); console.log('save tem lua?',/lua/i.test(sv),JSON.parse(sv).sobrevivencia.ciclo);
 await j.recarregar(); e=await est(j); console.log('recarga: painelLua',e.s.painelLua,'escondido',await j.ev(()=>document.getElementById('relatorio').hidden),'mudancas',e.s.mudancas,'fase',e.s.fase);
 await j.passar(3000); console.log('segue sem pausa; aviso',await j.ev(()=>document.getElementById('avisoNec').textContent),(await est(j)).s.painelLua);
} else {
 await j.passar(30000,33); let e=await est(j);console.log('apagada',e.s.apagada,'abrigo',e.s.abrigo,'sono',e.s.sono,'des',e.des);
 if(!apag) await j.ev(()=>{window.__GALAPAGO__.corpo._autoEspera=1e9;}),await j.passar(1000);
 console.log('sem dedo',await am());
 await j.toque('touchStart',[[180,400,1]]);await j.passar(60);
 for(let k=1;k<=12;k++){await j.toque('touchMove',[[180+k*8,400-k*14,1]]);await j.passar(33);}
 console.log('dedo na tela 1',await am());console.log('dedo na tela 2',await am());console.log('dedo na tela 3',await am());
 await j.toque('touchEnd',[]);console.log('solto 1',await am());console.log('solto 2',await am());
}
console.log(j.erros); await j.fechar(); process.exit(0);
