// imprime os lugares das quedas: câmera rio abaixo, olhando a borda
const q=[['q1',-531.94,284.18,.086,.996,10.36],['q2',-634.32,419.09,.528,-.849,34.48],['q3',-814.49,399.3,-.973,-.23,43.7],['q4',-640.57,424.24,.866,-.5,41.79]];
const [h,p]=[process.argv[2]??4.5,process.argv[3]??-38];
console.log(JSON.stringify(q.map(([n,x,z,dx,dz,t])=>({n,x:+(x+dx*4-dz*3).toFixed(1),z:+(z+dz*4+dx*3).toFixed(1),cena:{clima:'limpo',mes:1,hora:11},onda:3,
 mexe:`const r=g.rig;r.elasticFollow=()=>{};r.yaw=Math.atan2(${dx},${dz});r.height=${h};r.pitch=${p}*Math.PI/180;r.ajustePitch=0;r.focusOn(${x-dx*.4},${t},${z-dz*.4});r.updateProjection();g.scene.traverse(m=>{if(m.material?.uniforms?.uQuedaT)m.material.uniforms.uQuedaT.value=5});`}))));
