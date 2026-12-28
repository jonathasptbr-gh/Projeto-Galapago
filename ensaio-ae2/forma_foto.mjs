// forma_foto.mjs PORTA nome '{cena}' alt [regras js]
import {readFileSync} from 'node:fs';
const [porta,nome,cena,alt='999',antes='0']=process.argv.slice(2), S='/tmp/claude-0/s/150849691645/scratchpad';
const regras=readFileSync(S+'/regras.js','utf8'), formas=readFileSync(S+'/ensaio/formas.js','utf8');
const code=`await h.cena({fogo:false,foco:[0,0],clima:'limpo',...${cena}}); await h.js((a)=>__GALAPAGO__.rig.setHeight(a), ${alt}); await h.quadros(3); await p.waitForTimeout(1200); await h.quadros(2);
${process.argv[7] ?? ''}
if (${antes}) await h.foto('${S}/${nome}-hoje.png');
const f = await h.plano({grama:true,chao:true,copa:true,casca:true,planta:true,flor:true,fruto:true,folha:true,sombra:true,bicho:true});
await p.evaluate(${JSON.stringify(regras)}); const r = await p.evaluate(${JSON.stringify(formas)}); await h.quadros(4); await h.foto('${S}/${nome}.png'); return [f, r, await h.dados()];`;
console.log(nome,(await (await fetch(`http://127.0.0.1:${porta}/`,{method:'POST',body:code})).text()).slice(0,6000));
