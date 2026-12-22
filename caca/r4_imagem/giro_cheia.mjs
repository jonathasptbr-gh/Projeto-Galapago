// Cheia (60 s de chuva forte): girar a camera depressa. A agua a vista tem malha em todo quadro?
// O orcamento de 3 ms da obra das pocas le performance.now, parado no relogio virtual: aqui ele anda de verdade dentro do quadro.
import { base, assentar, ir, espera } from './base.mjs';
const [sem='42',pxq='12',larg='240',altu='480',chuva='60',fator='1']=process.argv.slice(2);
const j = await base({semente:+sem,largura:+larg,altura:+altu});
await j.ev((ch)=>{const g=__GALAPAGO__;relogio(false);g.tempo.pularPara({estacao:1,diaDaEstacao:12,hora:10});g.clima.forcar('limpo');g.simularChuva(1,ch);},+chuva);
await assentar(j,2000);
await j.ev((fator)=>{window.__fator=fator;const g=__GALAPAGO__,c=__caca;const real=()=>new Event('x').timeStamp;let t0=real();
 performance.now=()=>c.t+(real()-t0)*window.__fator; const q0=c.quadro; c.quadro=(dt)=>{t0=real();c.dur=0;q0(dt);c.dur=real()-t0;};
 // celulas de agua (> 5 cm) a vista e as que a malha da grade nao cobre
 window.medir=()=>{const a=g.agua,J=g.janela,m=g.scene.getObjectByName('pocas_relevo');const geo=m.geometry;if(geo!==window.__ug){window.__ug=geo;geo.computeBoundingBox();window.__cel=new Set();const p=geo.attributes.position,ix=geo.index;for(let i=0;i<ix.count;i++){const v=ix.getX(i);window.__cel.add(Math.floor(p.getX(v))+','+Math.floor(p.getZ(v)))}}
  const cam=g.rig.camera;cam.updateMatrixWorld();const V=cam.position.clone();let vis=0,falta=0;const y=g.rig.focus.y-.7;for(let z=0;z<a.altura;z++)for(let x=0;x<a.largura;x++){const i=z*a.largura+x;if(!(a.agua[i]>.05))continue;V.set(J.origem[0]+x+.5,y,J.origem[1]+z+.5).project(cam);if(Math.abs(V.x)>1||Math.abs(V.y)>1)continue;vis++;const X=J.origem[0]+x,Z=J.origem[1]+z;if(!__cel.has(X+','+Z))falta++;}return{vis,falta}};
},+fator);
// um lugar com muita agua a vista
const lugar=await j.ev(()=>{const g=__GALAPAGO__,a=g.agua,J=g.janela;let b=[-1];for(let z=26;z<54;z+=2)for(let x=26;x<54;x+=2){if(!g.mundo.andavel({x,y:z},'superficie'))continue;if(a.agua[z*a.largura+x]>.05)continue;let n=0;for(let d=-12;d<=12;d++)for(let e=-12;e<=12;e++){if(a.agua[(z+d)*a.largura+x+e]>.05)n++}if(n>b[0])b=[n,J.origem[0]+x+.5,J.origem[1]+z+.5]}return b});
if(process.argv[8]){lugar[1]=+process.argv[8];lugar[2]=+process.argv[9];}await ir(j,lugar[1],lugar[2]);await j.passar(4000,33); await espera(500); await j.passar(1000,33);
console.log('obra inteira da malha nesta maquina (ms):',await j.ev(()=>{const g=__GALAPAGO__,c=__caca;const f=window.__fator;window.__fator=0;const r=[];const real=()=>new Event('x').timeStamp;for(let i=0;i<8;i++){g.rig.yaw+=.4;c.quadro(1000/60);const a=c.dur;c.quadro(1);r.push(+(a-c.dur).toFixed(1))}window.__fator=f;return r.join(' ')}));
console.log('lugar',lugar,'sobeCheia',await j.ev(()=>__GALAPAGO__.agua.sobeCheia),'parado',JSON.stringify(await j.ev(()=>medir())));
const casos=[['giro',0,1],['giro',0,-1],['giro',1.57,1],['giro',3.14,1],['giro',3.14,-1],['giro',4.71,1],['afastar',0,0],['afastar',3.14,0]];
console.log('malha trocou nos quadros (giro continuo):',await j.ev(()=>{const g=__GALAPAGO__,c=__caca;let u=null;const r=[];for(let k=0;k<30;k++){g.rig.rotatePixels(12);c.quadro(1000/60);const m=g.scene.getObjectByName('pocas_relevo').geometry;if(m!==u){r.push(k);u=m}}return r.join(' ')}));
console.log('conferencia da medida (gira sem dar quadro):',JSON.stringify(await j.ev(()=>{const g=__GALAPAGO__;const r=[];const y=g.rig.yaw;for(let k=0;k<8;k++){g.rig.yaw=y+k*.4;g.rig.updatePosition();r.push(medir())}g.rig.yaw=y;g.rig.updatePosition();return r})));
let pior={f:0};
const rodar=(cs,ate,px)=>j.ev(async([[tipo,yaw,sinal],ate,px])=>{const g=__GALAPAGO__,c=__caca;g.rig.yaw=yaw;g.rig.setHeight(tipo==='afastar'?6:18.75);for(let i=0;i<60;i++){c.quadro(1000/60);if(i%10===0)await new Promise(r=>setTimeout(r,0))}
 const s=[];for(let k=0;k<=ate;k++){if(tipo==='giro'){if(k<240/px)g.rig.rotatePixels(px*sinal)}else g.rig.zoomBy(1.08);c.quadro(1000/60);const m=medir();s.push([m.falta,m.vis]);if(m.falta>(window.__max??3)){window.__max=m.falta;window.__pose=aqui();window.__txt=tipo+' yaw '+yaw+' quadro '+k+' '+m.falta+'/'+m.vis;foto('pior',__pose)}}return s},[cs,ate,px]);
for(const cs of casos){const s=await rodar(cs,40,+pxq);let k=s.reduce((a,b,i)=>b[0]>s[a][0]?i:a,0);console.log(cs[0],'yaw',cs[1],'sentido',cs[2],'quadros com falta',s.filter(x=>x[0]).length,'pior',s[k].join('/'),'no quadro',k);if(s[k][0]>(pior.f||0))pior={f:s[k][0],k,cs};}
if(await j.ev(()=>!!window.__pose)){console.log('foto do pior quadro',await j.ev(()=>{const g=__GALAPAGO__,c=__caca;g.rig.yaw=__pose.yaw;g.rig.setHeight(__pose.h);for(let i=0;i<90;i++)c.quadro(1000/60);foto('depois',__pose);return __txt+' '+JSON.stringify(dif('pior','depois'))}));
await j.salvar('giro_pior','pior');await j.salvar('giro_depois','depois');}console.log(j.erros);await j.fechar();process.exit(0);
