const pega=()=>p.evaluate(()=>{ const r=__GALAPAGO__.pipeline.renderer, gl=r.getContext(), o={};
 window.__cena.traverse(q=>{ if(!q.visible) return; for(const m of [].concat(q.material||[])){ const n=m.name||q.name; if(!n||o[n]) continue; const pr=r.properties.get(m).currentProgram; if(pr) o[n]=gl.getShaderSource(pr.fragmentShader); }}); return o; });
await h.plano(false); await h.quadros(2); const a=await pega(); await h.plano(true); await h.quadros(2); const b=await pega();
const fin=await p.evaluate(()=>{const pi=__GALAPAGO__.pipeline,r=pi.renderer;return r.getContext().getShaderSource(r.properties.get(pi.material).currentProgram.fragmentShader)});
return {hoje:a,plano:b,fin:{final:fin}};
