// Relogio, quadros e relogio da obra REAIS (nada virtual), toque real na barra de girar, CPU freada pelo Chromium.
// Mede, depois de cada quadro, celulas de rio/lago a vista sem malha da grade. Controle: sem cheia (a lamina fixa cobre).
import { abrir } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
const [sem='13',freio='4',dur='200',dpx='260',chuva='60',ax='',az='']=process.argv.slice(2);
const espera=(ms)=>new Promise(r=>setTimeout(r,ms));
const j=await abrir({base:await servir(),semente:+sem,relogio:false,largura:412,altura:892,query:'debug=1'});
const cdp=await j.ctx.newCDPSession(j.page);
await j.ev((ch)=>{const g=__GALAPAGO__;g.corpo._autoEspera=1e9;g.corpo.autonomia='parado';g.tempo.pularPara({estacao:1,diaDaEstacao:12,hora:10});g.tempo.avancar=()=>{};g.clima.forcar(ch>0?'tempestade':'limpo');if(ch>0)g.simularChuva(1,ch);},+chuva);
if(ax){await j.ev(([x,z])=>{const g=__GALAPAGO__,PX=g.mundo.centro({x:1,y:0}).x-g.mundo.centro({x:0,y:0}).x;g.corpo.limparRota?.();g.corpo.pos={x:(x-g.origem.x)*PX,y:(z-g.origem.y)*PX}},[+ax,+az]);await espera(8000);}
const barra=await j.ev(()=>{for(let x=0,a=-1;x<360;x++){const e=document.elementFromPoint(x,12);if(x%30===0)(window.B??=[]).push(x+':'+(e?.id||e?.className||e?.tagName))}return B.join(' ')});console.log(barra);
const lugar=await j.ev(()=>{const g=__GALAPAGO__,a=g.agua,J=g.janela;let b=[-1];const PX=g.mundo.centro({x:1,y:0}).x-g.mundo.centro({x:0,y:0}).x;
 for(let z=24;z<56;z+=2)for(let x=24;x<56;x+=2){if(!g.mundo.andavel({x,y:z},'superficie')||a.agua[z*a.largura+x]>.05)continue;let n=0;for(let d=-10;d<=10;d++)for(let e=-10;e<=10;e++)if(a.agua[(z+d)*a.largura+x+e]>.05)n++;if(n>b[0])b=[n,x,z]}
 if(b[0]>0){g.corpo.limparRota?.();g.corpo.pos={x:(J.origem[0]+b[1]+.5-g.origem.x)*PX,y:(J.origem[1]+b[2]+.5-g.origem.y)*PX}}return b});
await espera(5000);
await j.ev(()=>{const g=__GALAPAGO__;let ug,cel;const V=g.rig.camera.position.clone();window.S=[];
 window.medir=()=>{const a=g.agua,J=g.janela,m=g.scene.getObjectByName('pocas_relevo'),geo=m.geometry;if(geo!==ug){ug=geo;cel=new Set();const p=geo.attributes.position,ix=geo.index;for(let i=0;i<(ix?.count??0);i++){const v=ix.getX(i);cel.add(Math.floor(p.getX(v))+','+Math.floor(p.getZ(v)))}}
  const cam=g.rig.camera;cam.updateMatrixWorld();let vis=0,falta=0;const y=g.rig.focus.y-.7;for(let z=0;z<a.altura;z++)for(let x=0;x<a.largura;x++){const i=z*a.largura+x;if(!(a.agua[i]>.05))continue;V.set(J.origem[0]+x+.5,y,J.origem[1]+z+.5).project(cam);if(Math.abs(V.x)>.97||Math.abs(V.y)>.97)continue;vis++;if(!cel.has((J.origem[0]+x)+','+(J.origem[1]+z)))falta++}return[falta,vis]};
 const r0=g.pipeline.render;g.pipeline.render=function(...x){const r=r0.apply(this,x);if(window.L){const m=medir();S.push([Math.round(performance.now()),...m,+g.rig.yaw.toFixed(2)])}return r}});
// opacidade da lamina fixa: 0 = so a malha da grade desenha a agua
console.log('semente',sem,'freio',freio,'lugar',lugar,'sobeCheia',await j.ev(()=>__GALAPAGO__.agua.sobeCheia),'laminas fixas',await j.ev(()=>{const r=[];__GALAPAGO__.scene.traverse(o=>{if(o.isMesh&&/agua|lago|rio|water/i.test(o.name)&&o.material?.opacity!==undefined)r.push(o.name+':'+o.material.opacity.toFixed(2)+(o.material.visible?'':'(invisivel)'))});return[...new Set(r)].slice(0,8)}),'parado',await j.ev(()=>medir()));
await cdp.send('Emulation.setCPUThrottlingRate',{rate:+freio});await espera(1500);
for(let k=0;k<8;k++){
 const s=k%2?-1:1,x0=s>0?20:20+ +dpx;await j.ev(()=>{S.length=0;window.L=1});
 await j.toque('touchStart',[[x0,12,1]]);const t0=Date.now();let f=0;
 while(f<1){f=Math.min(1,(Date.now()-t0)/+dur);await j.toque('touchMove',[[x0+s*f*+dpx,12,1]]);await espera(4)}
 await j.toque('touchEnd',[]);await espera(900);
 const q=await j.ev(()=>{window.L=0;return S});const ruins=q.map((a,i)=>[a[1],i]).filter(a=>a[0]>2);
 let ms=0;for(const[,i]of ruins)ms+=(q[i+1]?.[0]??q[i][0])-q[i][0];const p=q.reduce((a,b)=>b[1]>a[1]?b:a,[0,0,0]);
 console.log(`giro ${k}: ${q[0][3]} -> ${q.at(-1)[3]} rad; quadro medio ${((q.at(-1)[0]-q[0][0])/(q.length-1)).toFixed(0)} ms; ESPERADO 0 sem agua, OBTIDO pior ${p[1]}/${p[2]}, ${ruins.length} quadros, ${ms} ms; fim ${q.at(-1)[1]}/${q.at(-1)[2]}`);
}
console.log(j.erros.slice(0,3));await j.fechar();process.exit(0);
