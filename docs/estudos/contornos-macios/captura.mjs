import { abrirChromium, abrirPreview } from '../../../tools/navegador.mjs';
const [,, tag, query, cenasJ, dsf='2', larg='412', alt='900'] = process.argv;
const cenas = JSON.parse(cenasJ);
const base = await abrirPreview();
const b = await abrirChromium(); const t0=Date.now();
try {
  const p = await b.newPage({ viewport:{width:+larg,height:+alt}, deviceScaleFactor:+dsf });
  const erros=[]; p.on('console',m=>{if(m.type()==='error')erros.push(m.text().slice(0,300))}); p.on('pageerror',e=>erros.push(e.message));
  await p.addInitScript(()=>{window.__q=0;let g;Object.defineProperty(window,'__GALAPAGO__',{configurable:true,get(){return g},set(v){g=v;const o=v.pipeline.render.bind(v.pipeline);v.pipeline.render=(...a)=>{window.__q++;return o(...a)}}})});
  await p.goto(`${base}?semente=42&${query}`,{waitUntil:'domcontentloaded'});
  const quadros=async n=>{const q=await p.evaluate(()=>window.__q);await p.waitForFunction(k=>window.__q>=k,q+n,{timeout:180000})};
  await p.waitForFunction(()=>window.__q>=3,null,{timeout:180000});
  await p.evaluate(()=>{const G=window.__GALAPAGO__;G.tempo.pularPara({estacao:0,diaDaEstacao:14,hora:11});});
  let z0=1;
  for (const c of cenas) {
    const inf=await p.evaluate(({c,z0})=>{const G=window.__GALAPAGO__;const [ox,oz]=G.janela?.origem??[0,0];
      G.corpo.pos.x=(c.x-ox)*32;G.corpo.pos.y=(c.z-oz)*32;G.corpo.rota=[];if(c.zoom&&c.zoom!==z0)G.rig.zoomBy(c.zoom/z0);return [ox,oz]},{c,z0});
    if(c.zoom)z0=c.zoom;
    await quadros(3);
    await p.evaluate(()=>{const G=window.__GALAPAGO__,r=G.world.wolf.root.position;G.rig.focusOn(r.x,r.y+G.world.wolf.foot+0.55,r.z)});
    await quadros(4);
    await p.screenshot({path:`/tmp/${c.n}_${tag}.png`,timeout:180000});
    console.log(c.n,JSON.stringify(inf),((Date.now()-t0)/1000).toFixed(0)+'s',JSON.stringify(await p.evaluate(()=>window.__GALAPAGO__.pipeline.getStats())));
  }
  if(erros.length)console.log('ERROS',erros.slice(0,4));
} finally { await b.close(); } process.exit(0);
