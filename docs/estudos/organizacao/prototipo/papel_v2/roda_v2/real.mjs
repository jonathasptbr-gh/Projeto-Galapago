import { createServer } from '/home/user/Projeto-Galapago/web/node_modules/vite/dist/node/index.js';
import { readFileSync } from 'node:fs';
const R='/tmp/claude-0/s/526548379658/scratchpad/', G='/home/user/Projeto-Galapago/';
const s=await createServer({configFile:false,root:R+'papel_v2',cacheDir:R+'roda_v2/cache',logLevel:'error',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,watch:null,hmr:false,ws:false},
 resolve:{alias:[{find:'@web',replacement:G+'web/src'},{find:'@dados',replacement:G+'dados'},{find:/^three$/,replacement:G+'web/node_modules/three/build/three.module.js'},{find:/^three\/(.*)/,replacement:G+'web/node_modules/three/$1'}]}});
const L=(p)=>s.ssrLoadModule(p);
try{
  const THREE=await L('three'); const {ligarCentral}=await L('/central.ts');
  const mc=await L(G+'web/src/mundo_chunks.ts'); const {GerenciadorJanela}=await L(G+'web/src/sim/mapa/gerenciador.ts'); const {Tempo}=await L(G+'web/src/sim/tempo.ts');
  const js=(f)=>JSON.parse(readFileSync(G+'dados/'+f+'.json','utf8'));
  const lido=[]; const linhas={}; const chama=[];
  const falso=(nome)=>new Proxy({},{get:(_,k)=>(...a)=>{chama.push(nome+'.'+String(k)); if(nome==='corpo'&&k==='fatos')return {quem:'eu',eventos:[],tiroComElemento:false,impactos:[]}; return k==='batida'?null:{x:0,z:0,chaoY:0};}});
  const nomes=['corpo','sobrevivencia','barra','streaming_','arvores','frutos','relevo','caminho','animal','camera','oclusao','tempo','ceu','folhagem','superficie','grama','caminhoNaTela','vento','pedras','folhasDoChao','pegadas','particulas','nuvens','nuvemDaCratera','estilo','som'];
  for(const n of nomes) linhas[n]=falso(n);
  linhas.streaming=Object.fromEntries(['descartar','refazer','refazerDeNovo','descartarDeNovo'].map(k=>[k,()=>chama.push('streaming.'+k)]));
  const T=js('terrenos'), prep={mudou:{janela:()=>chama.push('restos ouviu janela'),salto:'não o afeta',relevo:'não o afeta',queimada:()=>chama.push('restos ouviu queimada'),copas:'não o afeta',lajes:'não o afeta'},
    preparar(em){ em.mundo??=mc.mundoDaJanela(em.mapa,T,em.vegetacao); em.superficie??=mc.superficieDaJanela(em.mapa,em.vegetacao);} };
  linhas.sistema=prep;
  const casca={sistemas:[],palco:{cena:new THREE.Scene(),pipeline:{fundoAgua:{},antesDaCena:null,getSize:()=>({w:1,h:1}),render(){}}},camera:{rig:{camera:new THREE.PerspectiveCamera(),focus:new THREE.Vector3()}},medicao:{registro:{marca(){},etapa(){}}},hud:null};
  const velho=new Proxy({tempo:new Tempo(js('calendario'),{segundos:0}),mudancas:{edicoes:[]},streaming:{workerVivo:()=>false,formasVem:()=>false,quadrosDaTroca:9}},{get(o,k){ if(k in o)return o[k]; lido.push(String(k)); return undefined;}});
  let pedida=null;
  const laco={emSalto:()=>false,entrada:()=>1,climaDe:()=>null,pedida:()=>pedida,saltou:()=>null,cabeTrocar:()=>true,fechar(){}};
  const c=ligarCentral(casca,velho,linhas,laco);
  console.log('nasceu; o que as fábricas leram do que é do mundo:',lido); 
  try{ c.jogo.janela }catch(e){console.log('janela cedo:',e.message)}
  const em=(ox,oz)=>{const g=new GerenciadorJanela(ox,oz,42);return {mapa:g.mapa,vegetacao:mc.gerarVegetacaoDaJanela(g.mapa),estatico:undefined,mundo:null,superficie:null,agua:null,fogo:null}};
  // só os que não tocam DOM nem o modelo: sem `aquecer` e sem `tela`
  for(const x of c.mundo.sistemas){ x.aquecerReal=x.aquecer; delete x.aquecer; delete x.tela; }
  const um=em(0,0); c.abrir(um,{},{modo:'natural',largura:1,altura:1},{todas:[],peloRelevo:false});
  const j1=c.jogo.janela, w=[...Array(80*80).keys()].find(i=>j1.agua.agua[i]===0 && i%80>50 && i%80<70 && i>80*20);
  const x=w%80+j1.origem.x+.5, z=Math.floor(w/80)+j1.origem.y+.5;
  j1.fogo.calor; c.jogo.agua.deitar(x,z,2,1); console.log('deitou; água antes do passo:',c.jogo.agua.crua(x,z));
  c.mundo.agua.passo({real:.016,dt:0,tempo:0,calendario:0,agora:0}); const antes=c.jogo.agua.crua(x,z); console.log('depois do passo do dono:',antes.toFixed(3));
  const passo={real:.016,dt:0,tempo:0,calendario:0,agora:0};
  // a troca de verdade, pelas linhas do central
  pedida=em(32,0); chama.length=0; let n=0;
  while(c.jogo.janela===j1 && n<30){ n++; try{ c.quadro(n*16) }catch(e){ if(n===1)console.log('quadro inteiro parou em:',e.message.slice(0,120), '| depois de', chama.at(-1)); }
    if(n===1) laco.emSalto=()=>true; }
  console.log('trocou no quadro',n,'origem',c.jogo.janela.origem,'| a mesma água no mesmo ponto do mundo:',c.jogo.agua.crua(x,z).toFixed(3),'| ouviram:',chama.filter(y=>y.startsWith('restos')));
}catch(e){console.log('ERRO',e.stack.slice(0,1500))}
await s.close(); process.exit(0);
