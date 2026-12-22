import { base } from './base.mjs';
const t0=Date.now(); const T=()=>((Date.now()-t0)/1000).toFixed(1);
const j = await base(); console.log('boot',T());
await j.passar(500); 
console.log(T(), JSON.stringify(await j.ev(()=>conferir('inicio'))));
console.log(T(), JSON.stringify(await j.ev(()=>{const g=__GALAPAGO__; const m={}; g.scene.traverse(o=>{if(o.isMesh&&o.castShadow){const k=o.name.replace(/[\d_-]+$/,'').slice(0,30)+(o.isSkinnedMesh?'*':'');m[k]=(m[k]||0)+1}}); return {m, clima:g.clima, t:g.tempo.estado()}})).slice(0,2500));
await j.fechar(); process.exit(0);
