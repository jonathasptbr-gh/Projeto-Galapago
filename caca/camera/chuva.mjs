// Opcional: BASE=http://127.0.0.1:PORTA/ usa um vite preview ja aberto; sem ela a bancada abre o seu.
// Chuva: quantos pingos (peso = opacidade do shader) caem em cada faixa vertical da tela. A caixa é 40 x 26 x 40 u no foco.
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 360, altura: 740, base: process.env.BASE });
for (const [w,h] of [[360,740],[800,360],[1280,720]]) {
  await j.page.setViewportSize({width:w,height:h}); await new Promise(r=>setTimeout(r,300));
  for (const yawG of [0,45]) {
    const r=await j.ev((yawG)=>{const g=window.__GALAPAGO__,c=window.__caca; g.clima.forcar?.('tempestade'); g.rig.yaw=yawG*Math.PI/180; c.quadro(17);
      const m=g.scene.getObjectByName('particulas_chuva'),u=m.material.uniforms,p=m.geometry.attributes.position,V=g.rig.focus.constructor,v=new V();
      const C=u.uCentro.value,B=u.uCaixa.value,cols=new Array(10).fill(0),passo=(p.array.length/3)/3200;
      const cam=g.rig.camera;cam.updateMatrixWorld();const mod=(a,b)=>a-b*Math.floor(a/b);
      for(let i=0;i<p.count;i+=passo){v.fromBufferAttribute(p,i);v.x=mod(v.x+u.uDesloc.value.x-C.x,B.x)-B.x/2+C.x;v.y=mod(v.y-u.uQuedaDesloc.value-C.y,B.y)-B.y/2+C.y;v.z=mod(v.z+u.uDesloc.value.y-C.z,B.z)-B.z/2+C.z;
        const b=Math.min(B.x/2-Math.abs(v.x-C.x),B.y/2-Math.abs(v.y-C.y),B.z/2-Math.abs(v.z-C.z));let a=Math.max(0,Math.min(1,b/1.6));a=a*a*(3-2*a);
        v.project(cam);if(Math.abs(v.x)<1&&Math.abs(v.y)<1&&v.z<1)cols[Math.floor((v.x+1)*5)]+=a;}
      return {passo,visivel:m.visible,cols:cols.map(x=>+x.toFixed(0))};},yawG);
    console.log(w+'x'+h,'yaw',yawG,'pingos por décimo da largura',JSON.stringify(r));
  }
}
await j.fechar(); process.exit(0);
