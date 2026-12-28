// Tremor: a mesma cena com a câmera 1, 2 e 3 px (de 720) para o lado, com o tempo parado. Cada foto volta os mesmos px e se
// compara com a primeira: [diferença média de luz (0..255), % de pixels que mudam mais de 16]. Zero = o desenho anda junto.
// "presa": a câmera anda em passos inteiros da imagem menor e o passe final devolve a sobra.
await h.cena({clima:'limpo',fogo:false,mes:1,hora:10,foco:[0,0]}); await p.evaluate(()=>__GALAPAGO__.rig.setHeight(999)); await h.plano(true); await h.quadros(2);
return p.evaluate(()=>{
  const G=__GALAPAGO__, pi=G.pipeline, cena=window.__cena, cam=window.__cam, cv=pi.renderer.domElement, W=cv.width,H=cv.height;
  const c2=document.createElement('canvas'); c2.width=W; c2.height=H; const x=c2.getContext('2d',{willReadFrequently:true});
  const e=cam.matrixWorld.elements, d=[e[0],e[1],e[2]], px=(cam.right-cam.left)/cam.zoom/W, p0=cam.position.clone(), proto=Object.getPrototypeOf(pi).render;
  const tira=(k,lado,presa)=>{ const tx=k*lado/720, n=presa?Math.round(tx):tx, s=n*720/lado; if(pi.uniforms.uPlanoResto) pi.uniforms.uPlanoResto.value.x=presa?tx-n:0;
    cam.position.set(p0.x+d[0]*px*s,p0.y+d[1]*px*s,p0.z+d[2]*px*s); cam.updateMatrixWorld(true); proto.call(pi,cena,cam); x.drawImage(cv,0,0);
    const o=x.getImageData(0,0,W,H).data, l=new Float32Array(W*H); for(let i=0;i<l.length;i++) l[i]=0.2126*o[i*4]+0.7152*o[i*4+1]+0.0722*o[i*4+2]; return l; };
  const out={};
  // 720 com passo de meio pixel: o jogo não anda em pixels inteiros, e essa é a comparação justa.
  for (const [n,l,cont,presa,m0] of [['720 meio px',720,false,false,0.5],['540 sem',540,false,false,1],['540 contorno',540,true,false,1],['540 contorno presa',540,true,true,1],['360 contorno',360,true,false,1],['360 contorno presa',360,true,true,1]]) {
    PLANO.resolucao(l,cont,0); tira(0,l,presa); const a=tira(0,l,presa); let soma=0,muda=0,m=0;
    for (const k of [1,2,3]) { const b=tira(k*m0,l,presa), q0=k*m0, i0=Math.floor(q0), f=q0-i0; for(let y=60;y<H-60;y+=2) for(let i=40;i<W-40;i+=2){ const A=a[y*W+i+i0]*(1-f)+a[y*W+i+i0+1]*f, q=Math.abs(b[y*W+i]-A); soma+=q; if(q>16) muda++; m++; } }
    out[n]=[+(soma/m).toFixed(2), +(100*muda/m).toFixed(2)];
  }
  cam.position.copy(p0); if(pi.uniforms.uPlanoResto) pi.uniforms.uPlanoResto.value.x=0; return JSON.stringify(out); });
