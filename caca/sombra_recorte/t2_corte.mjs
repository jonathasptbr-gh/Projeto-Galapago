// Falsos cortes: a imagem do jogo × a mesma sem recorte nenhum (chunk, instância, frustum do three, corte da sombra), em muitas poses.
import { base, saltar } from './base.mjs';
const t0=Date.now(); const lim=+(process.argv[4]??150)*1000;
const j = await base({semente:+(process.argv[2]??42), largura: process.argv[3]==='h'?480:240, altura: process.argv[3]==='h'?240:480});
await j.ev(()=>{const g=__GALAPAGO__; g.corpo._autoEspera=1e9; g.corpo.autonomia='parado'; relogio(false);
 window.soCorte=(rot)=>{const s=g.cacheSombra; g.invalidarSombra('caca'); const N=foto(); const f=s.folgaCaixa; const L=semCorte(()=>{g.invalidarSombra('caca');return foto()}); g.invalidarSombra('caca'); return {rot,h:+g.rig.height.toFixed(1),yaw:+g.rig.yaw.toFixed(2),folga:+f.toFixed(2),tes:s.tesoura,...dif(N,L)}}});
const horas=[7,9,12,16,17.5]; let fm=1e9,n=0, ruins=0; let r=1; const rnd=()=>{r=(r*16807)%2147483647;return r/2147483647};
while(Date.now()-t0<lim){
  if(n%5===4) await saltar(j, 14+Math.floor(rnd()*14));
  const h=horas[n%5];
  await j.ev(([h,y,z,est,c])=>{const g=__GALAPAGO__; g.tempo.pularPara({estacao:est,diaDaEstacao:10,hora:h}); g.clima.forcar(c); g.rig.yaw=y; g.rig.setHeight(z);},[h,rnd()*6.28,6+rnd()*12.7,Math.floor(n/5)%4,['limpo','ventania','tempestade'][n%3]]);
  await j.passar(200,33);
  const x=await j.ev((rot)=>soCorte(rot),'h'+h); n++;
  if(x.n) ruins++; fm=Math.min(fm,x.folga);
  if(x.n||n<4) console.log(((Date.now()-t0)/1000).toFixed(0), JSON.stringify(x));
}
console.log('folga minima da caixa',fm,'poses',n,'com falso corte (esperado 0)',ruins,j.erros);
await j.fechar(); process.exit(0);
