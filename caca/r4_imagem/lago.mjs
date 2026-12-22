// Manchas retas no fundo do lago: que malha as desenha e o que o splat diz ali.
import { base, assentar } from './base.mjs';
const j = await base({semente:42});
await j.ev(()=>{__GALAPAGO__.tempo.pularPara({estacao:1,diaDaEstacao:10,hora:10});__GALAPAGO__.clima.forcar('limpo');relogio(false)});
await assentar(j,1500); const q={x:160,y:2.02,z:-70,yaw:0,h:18.75};
await j.ev(q=>{const g=__GALAPAGO__;foto('com',q);const e=[];g.scene.traverse(o=>{if(o.name==='relevo'&&o.visible){o.visible=false;e.push(o)}});foto('sem',q);for(const o of e)o.visible=true;},q);
console.log('sem a casca',JSON.stringify(await j.ev(()=>dif('com','sem'))));
console.log(await j.ev(()=>{const g=__GALAPAGO__;const r=[];for(let z=-82;z<=-54;z+=2){let l=String(z).padStart(4)+' ';for(let x=146;x<=176;x+=2){const s=g.superficie.amostrar(x,z);l+=g.superficie.lamaEm(x,z).toFixed(1)+'/'+s.umidade.toFixed(1)+(g.profundidadeAgua(x,z)>.05?'~ ':'  ')}r.push(l)}return r.join('\n')}));
await j.salvar('lago_com','com');await j.salvar('lago_sem','sem');await j.fechar();process.exit(0);
