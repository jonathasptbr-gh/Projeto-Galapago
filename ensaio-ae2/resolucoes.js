await h.plano(false); await h.cena({x:577,z:-832.5,yaw:0,mes:1,hora:10,clima:'limpo',fogo:false,foco:[0,0]}); await h.js(()=>__GALAPAGO__.rig.setHeight(999)); await h.plano(true); const out=[];
for (const [n,l,c,t] of [['720',720,false,0],['540s',540,false,0],['540c',540,true,0],['360s',360,false,0],['360c',360,true,0]]) {
 await p.evaluate(([l,c,t])=>PLANO.resolucao(l,c,t),[l,c,t]); await h.quadros(2); await h.foto(`/tmp/r-${n}.png`);
 out.push(await p.evaluate(()=>[__GALAPAGO__.pipeline.target.width,__GALAPAGO__.pipeline.target.height])); }
await p.evaluate(()=>PLANO.resolucao(720,false,0)); return JSON.stringify([out,h.erros]);
