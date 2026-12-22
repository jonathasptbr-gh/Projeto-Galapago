// 60 fps virtuais, toque real na barra; custo da obra DETERMINISTICO (cada leitura do relogio no quadro anda `d` ms), calibrado para a
// obra levar 27, 15 ou 0 ms (0 = controle). Outro controle: sem cheia, a lamina fixa segue com opacidade 1.
import { base, assentar, ir, espera } from '../r4_imagem/base.mjs';
const [sem='7',ax='-47',az='-139',chuva='60',foto='']=process.argv.slice(2);
const j=await base({semente:+sem,largura:412,altura:892});
await j.ev((ch)=>{const g=__GALAPAGO__;relogio(false);g.tempo.pularPara({estacao:1,diaDaEstacao:12,hora:10});g.clima.forcar(ch?'tempestade':'limpo');if(ch)g.simularChuva(1,ch)},+chuva);
await assentar(j,2000);await ir(j,+ax,+az);await assentar(j,4000);
await j.ev(()=>{const g=__GALAPAGO__,c=__caca;window.d=0;let dentro=false,e=0;performance.now=()=>c.t+(dentro?(e+=window.d):0);const q0=c.quadro;c.quadro=(dt)=>{e=0;dentro=true;try{q0(dt)}finally{dentro=false}};
 let ug,cel;const V=g.rig.camera.position.clone();window.trocas=0;
 window.medir=()=>{const a=g.agua,J=g.janela,m=g.scene.getObjectByName('pocas_relevo'),geo=m.geometry;if(geo!==ug){ug=geo;window.trocas++;cel=new Set();const p=geo.attributes.position,ix=geo.index;for(let i=0;i<(ix?.count??0);i++){const v=ix.getX(i);cel.add(Math.floor(p.getX(v))+','+Math.floor(p.getZ(v)))}}
  const cam=g.rig.camera;cam.updateMatrixWorld();let vis=0,falta=0;const y=g.rig.focus.y-.7;for(let z=0;z<a.altura;z++)for(let x=0;x<a.largura;x++){if(!(a.agua[z*a.largura+x]>.05))continue;V.set(J.origem[0]+x+.5,y,J.origem[1]+z+.5).project(cam);if(Math.abs(V.x)>.97||Math.abs(V.y)>.97)continue;vis++;if(!cel.has((J.origem[0]+x)+','+(J.origem[1]+z)))falta++}return[falta,vis]}});
const q=(yaw)=>j.ev((yaw)=>{const g=__GALAPAGO__;if(yaw!==undefined){g.rig.yaw=yaw;g.rig.updatePosition()}__caca.quadro(1000/60);return medir()},yaw);
// quadros por obra com d: giro continuo de 1 px, conta trocas
const quadrosPorObra=()=>j.ev(()=>{const g=__GALAPAGO__;let n=[],u=trocas,k0=null;for(let k=0;k<45;k++){g.rig.rotatePixels(10);__caca.quadro(1000/60);medir();if(trocas!==u){if(k0!==null)n.push(k-k0);k0=k;u=trocas}}n.sort((a,b)=>a-b);return n.length?n[n.length>>1]:99});
const op=await j.ev(()=>{let r;__GALAPAGO__.scene.traverse(o=>{if(o.name==='lago_rio')r=o.material.opacity});return r});
console.log('semente',sem,'sobeCheia',await j.ev(()=>__GALAPAGO__.agua.sobeCheia),'opacidade da lamina fixa',op,await j.ev(()=>JSON.stringify(onde())));
const calib=[[0,0]];for(const d of (process.argv[7]??'.1,.3').split(',')){await j.ev(x=>{window.d=x},+d);calib.push([+d,await quadrosPorObra()])}
let melhor=[0];
for(const [d,n] of calib)for(const nq of (process.argv[8]??'9,18').split(',').map(Number)){await j.ev(x=>{window.d=x},d);let linha=[];
 for(const yaw of [0,1.57,3.14,4.71])for(const s of [1,-1]){await q(yaw);await j.passar(400);const x0=s>0?30:230;await j.toque('touchStart',[[x0,12,1]]);let r=[];
  for(let k=1;k<=nq+20;k++){if(k<=nq)await j.toque('touchMove',[[x0+s*200*k/nq,12,1]]);if(k===nq+1)await j.toque('touchEnd',[]);const m=await q();r.push(m);
   if(foto&&m[0]>melhor[0]){melhor=m;await j.ev(()=>{window.P=aqui();window.foto('a',P)})}}
  const p=r.reduce((a,b)=>b[0]>a[0]?b:a);linha.push(`${p[0]}/${p[1]}(${r.filter(m=>m[0]>2).length}q)`)}
 console.log(`obra ${n} quadros (~${n*3} ms), 200 px (70 graus) em ${(nq*16.7).toFixed(0)} ms: pior falta por giro ${linha.join(' ')}`)}
if(melhor[0]){await j.ev(()=>{window.d=0;const g=__GALAPAGO__;g.rig.yaw=P.yaw;g.rig.updatePosition()});await j.passar(800);console.log('foto',melhor,await j.ev(()=>{foto('b',P);return JSON.stringify(dif('a','b'))}));await j.salvar('giro_a','a');await j.salvar('giro_b','b')}
console.log('fim: sobeCheia',await j.ev(()=>__GALAPAGO__.agua.sobeCheia));console.log(j.erros.slice(0,3));await j.fechar();process.exit(0);
