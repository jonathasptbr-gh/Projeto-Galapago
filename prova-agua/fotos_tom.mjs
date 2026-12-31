// node fotos.mjs <estacao> : quadro parado, um termo desligado por vez
import { writeFileSync } from 'node:fs';
const wt='/tmp/claude-0/s/721978890785/scratchpad/agua/wt-tom/';
const { abrirChromium, abrirPreview } = await import(wt+'tools/navegador.mjs');
const { desenhar } = await import(wt+'web/e2e/sem_desenho.mjs');
const saida='/tmp/claude-0/s/721978890785/scratchpad/agua/tom/fotos_b/';
const base=await abrirPreview(), b=await abrirChromium();
const p=await b.newPage({viewport:{width:412,height:826},hasTouch:true,isMobile:true});
p.on('pageerror',e=>console.error('pageerror',e.message));
await p.goto(`${base}?ensaio=1`,{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__GALAPAGO__?.mapaTestes?.(),null,{timeout:300000});
console.log(JSON.stringify(await p.evaluate(()=>window.__GALAPAGO__.mapaTestes().cfg.estacoes.map(e=>[e.id,e.lugar??e.x,e.semente,e.rotulo]))));
for(const id of process.argv[2].split(',')){
  await desenhar(p,false);
  await p.evaluate(id=>{const m=window.__GALAPAGO__.mapaTestes();return m.visitar(m.cfg.estacoes.find(e=>e.id===id))},id);
  await desenhar(p,true);
  const r=await p.evaluate(()=>{
    const g=window.__GALAPAGO__, r=g.pipeline.renderer, gl=r.getContext(), t=g.testeGpu, tela=r.domElement,w=tela.width,h=tela.height;
    const q=()=>{t.desenharParado();const px=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(tela,0,0);return{px,png:c.toDataURL('image/png')}};
    let cena=g.world.sun;while(cena.parent)cena=cena.parent;
    let chao=null;const lam=new Set(),chaos=new Set(),nomes={};
    cena.traverse(o=>{if(o.name==='terreno_gerado'){chao=o.material;chaos.add(o)}if(o.name==='lago_rio'||o.name==='pocas_relevo')lam.add(o.material);if(o.visible)nomes[o.name]=(nomes[o.name]||0)+1});
    const u=r.properties.get(chao).uniforms;
    q();q();
    const fotos={},dif={};
    const A=q();fotos.base=A.png;
    const B=q();
    const cmp=(x,y)=>{let n=0,m=0;for(let i=0;i<x.length;i+=4){const d=Math.max(Math.abs(x[i]-y[i]),Math.abs(x[i+1]-y[i+1]),Math.abs(x[i+2]-y[i+2]));if(d>3)n++;m=Math.max(m,d)}return[n,m]};
    dif.controle=cmp(A.px,B.px);
    const com=(n,f)=>{const v=f();const x=q();v();fotos[n]=x.png;dif[n]=cmp(A.px,x.px)};
    const m=u.tMascaraGrama.value, T=m.constructor;
    const mk=v=>{const x=new T(new Uint8Array([v]),1,1,m.format,m.type);x.unpackAlignment=1;x.needsUpdate=true;return x};
    const zero=mk(0);
    com('sem_agua',()=>{for(const k of lam)k.visible=false;return()=>{for(const k of lam)k.visible=true}});
    const cascas=new Set();cena.traverse(o=>{if(o.name==='relevo'&&o.material)cascas.add(o.material)});
    const casca=[...cascas][0];
    com('sem_casca',()=>{const v=[...cascas].map(c=>[c,c.visible]);for(const c of cascas)c.visible=false;return()=>{for(const[c,x]of v)c.visible=x}});
    com('sem_casca_sem_agua',()=>{const v=[...cascas].map(c=>[c,c.visible]);for(const c of cascas)c.visible=false;for(const k of lam)k.visible=false;return()=>{for(const[c,x]of v)c.visible=x;for(const k of lam)k.visible=true}});
    // candidatos derrubados: um por vez
    const L=[...lam], lu=n=>{for(const k of L){const x=r.properties.get(k).uniforms;if(x&&x[n])return x[n]}};
    const zera=(nome,un,val)=>{const x=lu(un);if(!x){dif[nome]='uniforme ausente';return}com(nome,()=>{const o=x.value;x.value=val;return()=>{x.value=o}})};
    zera('sem_caustica','uAguaCausticas',0);
    zera('sem_espelho','uAguaEspelhoLigado',0);
    zera('sem_refracao_desvio','uAguaRefracaoForca',0);
    zera('sem_pedras','uAguaObstN',0);
    zera('sem_marolas','uAguaMarolas',0);
    com('agua_cheia_720',()=>{const e=g.aguaMenor.escolha;g.aguaMenor.escolha=0;return()=>{g.aguaMenor.escolha=e}});
    com('sem_pocas',()=>{const m=[];cena.traverse(o=>{if(o.name==='pocas_relevo'&&o.visible){m.push(o);o.visible=false}});return()=>{for(const o of m)o.visible=true}});
    // conserto: a casca segue debaixo d'agua a regra da lama da beira (some ate 0,38 u da linha)
    com('conserto',()=>{const f=[];for(const casca of cascas){const o=casca.onBeforeCompile,k=casca.customProgramCacheKey;
      casca.onBeforeCompile=function(s,rr){o.call(this,s,rr);const de='relevoSp.g = max(relevoSp.g, relevoBeiraL);';if(!s.fragmentShader.includes(de))throw new Error('trecho');
        s.fragmentShader=s.fragmentShader.replace(de,'relevoSp.g *= 1.0 - smoothstep(1.04, 1.19, relevoBA.x);\n      '+de)};
      casca.customProgramCacheKey=()=>'conserto'+k.call(casca);casca.needsUpdate=true;
      f.push(()=>{casca.onBeforeCompile=o;casca.customProgramCacheKey=k;casca.needsUpdate=true})}
      return()=>f.forEach(x=>x())});
    // o alfa da cena: a casca grava 1 sobre o leito
    const Z=q();dif.volta=cmp(A.px,Z.px);
    const ch=[...document.querySelectorAll('x')];
    return{tela:[w,h],dif,fotos,terra:{f:u.uChaoTerraForca.value,e:u.uChaoTerraEscala.value,l:u.uChaoTerraLimiar.value},masc:[m.image.width,m.image.height],orig:[u.uChaoOrigem.value.x,u.uChaoOrigem.value.y],lobo:g.world.wolf.root.position.toArray(),semente:g.semente??g.janela?.semente,cascas:[...cascas].map(c=>[c.id,c.visible]),bytes:Array.from(m.image.data)};
  });
  for(const[n,url]of Object.entries(r.fotos))writeFileSync(`${saida}${id}_${n}.png`,Buffer.from(url.split(',')[1],'base64'));
  writeFileSync(`${saida}${id}.json`,JSON.stringify({...r,fotos:0}));
  console.log(id,JSON.stringify({dif:r.dif,cascas:r.cascas}));
}
await b.close();process.exit(0);
