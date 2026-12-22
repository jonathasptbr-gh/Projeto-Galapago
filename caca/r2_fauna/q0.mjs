import { jogo } from './apoio.mjs';
const j = await jogo({});
await j.passar(3000);
console.log(await j.ev(() => { const g = __GALAPAGO__; const p = F.pos();
 const vis=[]; for (let r=1;r<40;r++){let n=0;for(let k=0;k<16;k++){const x=p.x+Math.cos(k*Math.PI/8)*r,z=p.z+Math.sin(k*Math.PI/8)*r; if(F.tela(x,g.rig.focus.y,z))n++;} vis.push(n);}
 return { p, altura: g.rig.height, vis, n: F.bichos?.size, s: F.seres?.size, dia: g.tempo.segundosReaisPorDia, e: g.tempo.estado(), jan: [g.janela.origem, g.janela.largura, g.janela.altura], ref: JSON.parse(g.registro()).perigo, livre: [...F.bichos.values()].slice(0,3)}; }));
console.log(j.erros); await j.fechar(); process.exit(0);
