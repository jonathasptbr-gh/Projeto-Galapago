// Mesma ida e volta; argumento "separa" dá uma camada própria a cada gêmea do pré-passe (controle). Conta copas sem cor e os pixels que mudam quando a camada volta ao certo.
import { base } from './base.mjs';
const separa = process.argv[2]==='separa';
const j = await base();
await j.ev((separa)=>{const g=__GALAPAGO__; g.corpo._autoEspera=1e9; g.corpo.autonomia='parado'; relogio(false);
 const gr=g.scene.getObjectByName('chunks');
 window.arrumar=()=>{const L=g.scene.layers.constructor; g.scene.traverse(o=>{if(o.userData.gemeaPrepasse&&o.parent&&o.layers===o.parent.layers){const n=new L();n.mask=o.layers.mask;o.layers=n;}})};
 if(separa){arrumar(); gr.addEventListener('childadded',()=>arrumar());}
 window.ruins=()=>{const r=[];for(const c of gr.children)c.traverse(o=>{if(o.isInstancedMesh&&o.userData.tipo==='copa'&&!o.layers.test(g.rig.camera.layers))r.push(o)});return r};
 window.andar=(dx)=>{const c=g.mundo.celulaDe(g.corpo.pos); for(let k=0;k<8;k++)for(const s of [1,-1]){const p={x:c.x+dx,y:c.y+s*k}; if(g.mundo.andavel(p,'superficie')){g.corpo.pos=g.mundo.centro(p);return}}}},separa);
const espera=async(n=14)=>{for(let i=0;i<n;i++){await j.passar(300,30);await new Promise(r=>setTimeout(r,120));}};
for(const d of [20,-28]){await j.ev((d)=>andar(d),d);await espera();}
console.log(separa?'CONTROLE (camada própria)':'JOGO','copas sem cor (esperado 0):',await j.ev(()=>ruins().length));
if(!separa){
 await j.ev(()=>{const r=ruins();const m=r.find(o=>/Carvalho|Castanheiro|Tilia|Mata/.test(o.name))??r[0]; const g=__GALAPAGO__; const e=m.instanceMatrix.array; window.alvo=[e[12],e[14]]; const o=g.origem; const ce=g.mundo.celulaDe({x:0,y:0}); 
  // vai para perto da árvore, em chão andável
  const PX=g.mundo.centro({x:1,y:0}).x-g.mundo.centro({x:0,y:0}).x; let melhor=null; for(let a=0;a<64;a++){const rr=3+a%4, x=alvo[0]+Math.cos(a)*rr-o.x, z=alvo[1]+Math.sin(a)*rr-o.y; const p=g.mundo.celulaDe({x:x*PX,y:z*PX}); if(g.mundo.andavel(p,'superficie')){melhor=p;break}} if(melhor)g.corpo.pos=g.mundo.centro(melhor); return m.name});
 await espera(5);
 const r=await j.ev(()=>{const g=__GALAPAGO__; const url=(f)=>{const c=document.createElement('canvas');c.width=f.w;c.height=f.h;const d=c.getContext('2d');const im=d.createImageData(f.w,f.h);for(let y=0;y<f.h;y++)for(let x=0;x<f.w;x++){const i=((f.h-1-y)*f.w+x)*4,o=(y*f.w+x)*4;for(let k=0;k<3;k++)im.data[o+k]=255*Math.pow(f.b[i+k]/255,1/2.2);im.data[o+3]=255}d.putImageData(im,0,0);return c.toDataURL()};
  g.invalidarSombra('x');const A=foto(); const n=ruins().length; for(const o of ruins())o.layers.mask=1; g.invalidarSombra('x');const B=foto(); return {n,d:dif(A,B,12),total:A.w*A.h,a:url(A),b:url(B)}});
 const fs=await import('node:fs'); for(const k of ['a','b']){fs.writeFileSync(new URL(`b53_${k}.png`,import.meta.url),Buffer.from(r[k].split(',')[1],'base64'));delete r[k];}
 console.log(JSON.stringify(r));
}
await j.fechar(); process.exit(0);
