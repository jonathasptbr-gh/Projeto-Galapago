// node prova.mjs <dist> <modo> <prefixo> '<json de lugares {id | n,x,z,yaw,cena,zoom,onda}>'
import { writeFileSync } from 'node:fs';
const R='/home/user/Projeto-Galapago/';
const { abrirChromium, abrirPreview } = await import(R+'tools/navegador.mjs');
const { desenhar } = await import(R+'web/e2e/sem_desenho.mjs');
const [dist,modo,saida,json]=process.argv.slice(2), lugares=JSON.parse(json);
const url=new URL(await abrirPreview(dist));url.searchParams.set('ensaio','1');url.searchParams.set('modo',modo);
if(process.env.SEMENTE)url.searchParams.set('semente',process.env.SEMENTE);
const b=await abrirChromium();
const p=await b.newPage({viewport:{width:412,height:640},hasTouch:true,isMobile:true});
p.on('pageerror',e=>console.error('pageerror',e.message));
await p.goto(url.href,{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__GALAPAGO__?.mapaTestes?.(),null,{timeout:300000});
for(const l of lugares){
  const t0=Date.now();
  await desenhar(p,false);
  const est=await p.evaluate(async l=>{const m=window.__GALAPAGO__.mapaTestes(),e=l.id?m.cfg.estacoes.find(e=>e.id===l.id):{id:l.n,rotulo:l.n,por_que:'',esperado:{chamadas:1,triangulos:1},yaw:0,cena:{clima:'limpo',mes:1,hora:10},...l};await m.visitar(e);return e.id},l);
  await desenhar(p,true);
  const r=await p.evaluate(({onda,mexe})=>{
    const g=window.__GALAPAGO__,r=g.pipeline.renderer,gl=r.getContext(),t=g.testeGpu,tela=r.domElement;
    if(onda!==undefined)g.fixarTempoDaBeira?.(onda);
    if(mexe)new Function('g',mexe)(g);
    t.desenharParado();t.desenharParado();t.desenharParado();
    const c=document.createElement('canvas');c.width=tela.width;c.height=tela.height;c.getContext('2d').drawImage(tela,0,0);
    return{png:c.toDataURL('image/png'),lobo:g.world.wolf.root.position.toArray(),semente:g.semente??g.janela?.semente,modo:document.documentElement.dataset.modo};
  },l);
  writeFileSync(`${saida}_${l.n??l.id}.png`,Buffer.from(r.png.split(',')[1],'base64'));
  console.log(est,l.n??'',r.lobo.map(v=>+v.toFixed(1)).join(','),r.semente,(Date.now()-t0)/1000|0,'s');
}
await b.close();process.exit(0);
