// Mínimo do compilador: edições em memória até 0 erros. node minimo.mjs <caso>
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const R='/home/user/Projeto-Galapago',W=R+'/web';const ts=createRequire(W+'/package.json')('typescript');
const cfg=ts.getParsedCommandLineOfConfigFile(W+'/tsconfig.json',{noEmit:true,incremental:false},{...ts.sys,onUnRecoverableConfigFileDiagnostic(){}});
const C={
 cacador:[['sim/cacadores.ts',"'carnivoro' | 'herbivoro';","'carnivoro' | 'herbivoro' | 'sonda';"],['sim/cacadores.ts',"= ['carnivoro', 'herbivoro'];","= ['carnivoro', 'herbivoro', 'sonda'];"],
  ['sim/cacadores.ts',"  herbivoro: DefEspecie & {","  sonda: DefEspecie;\n  herbivoro: DefEspecie & {"],
  ['sim/cacadores.ts',"= { carnivoro: null, herbivoro: null };","= { carnivoro: null, herbivoro: null, sonda: null };"],['sim/cacadores.ts',"= { carnivoro: [], herbivoro: [] };","= { carnivoro: [], herbivoro: [], sonda: [] };"],['sim/cacadores.ts',"= { carnivoro: 0, herbivoro: 0 };","= { carnivoro: 0, herbivoro: 0, sonda: 0 };"],
  ['perigo_view.ts',"  herbivoro: { corpo: 0x8b7355,","  sonda: { corpo: 1, cabeca: 1, cria: 1 },\n  herbivoro: { corpo: 0x8b7355,"],['perigo_view.ts',"    herbivoro: montarCacador(scene, 'herbivoro'),","    sonda: montarCacador(scene, 'sonda'),\n    herbivoro: montarCacador(scene, 'herbivoro'),"],
  ['main.ts',"herbivoro: 18 };","herbivoro: 18, sonda: 9 };"]],
 micro:[['sim/microfauna.ts',"| 'sapo' | 'peixe';","| 'sapo' | 'peixe' | 'sonda';"],['sim/microfauna.ts',"= ['insetos', 'cigarra', 'rato', 'passaro', 'sapo', 'peixe'];","= ['insetos', 'cigarra', 'rato', 'passaro', 'sapo', 'peixe', 'sonda'];"],['sim/microfauna.ts',"sapo: 0, peixe: 0 };","sapo: 0, peixe: 0, sonda: 0 };"],
  ['sim/dieta.ts',"| 'fruta' | 'presa';\n\n/** A categoria","| 'fruta' | 'presa' | 'sonda';\n\n/** A categoria"],['sim/dieta.ts',"peixe: 'PEIXE',","peixe: 'PEIXE', sonda: 'SONDA',"],
  ['microfauna_view.ts',"  sapo: { e: [0.12,","  sonda: { e: [1, 1, 1], cor: 1, alto: 0 },\n  sapo: { e: [0.12,"]],
 cena:[['sim/cenario_vivo.ts',"| 'esquilo';","| 'esquilo' | 'sonda';"],['sim/cenario_vivo.ts',"'libelula', 'esquilo'];","'libelula', 'esquilo', 'sonda'];"]],
 habilidade:[['sim/marca.ts',"| 'agua' | 'vento';","| 'agua' | 'vento' | 'sonda';"],['sim/marca.ts',"= ['fogo', 'cratera', 'agua', 'vento'];","= ['fogo', 'cratera', 'agua', 'vento', 'sonda'];"],['sim/marca.ts',"  vento: 'BOTE',","  vento: 'BOTE',\n  sonda: 'X',"],
  ['hud.ts',"  vento: { id: 'habVento', nome: 'VENTO' },","  vento: { id: 'habVento', nome: 'VENTO' },\n  sonda: { id: 'habSonda', nome: 'SONDA' },"]],
};
for(const n of process.argv.slice(2)){const ov=new Map();for(const[f,a,b]of C[n]){const p=W+'/src/'+f,t=ov.get(p)??fs.readFileSync(p,'utf8');if(t.split(a).length!==2)throw Error(`não única: ${f} ${a}`);ov.set(p,t.replace(a,b))}
 const h=ts.createCompilerHost(cfg.options,true),g=h.getSourceFile.bind(h);h.getSourceFile=(f,l)=>{const t=ov.get(path.resolve(f));return t!==undefined?ts.createSourceFile(f,t,l,true):g(f,l)};
 const d=ts.getPreEmitDiagnostics(ts.createProgram(cfg.fileNames,cfg.options,h));console.log(n,'erros restantes',d.length,'| arquivos editados',ov.size,[...ov.keys()].map(p=>path.relative(R,p)).join(' '),'| edições',C[n].length);for(const x of d.slice(0,8))console.log('  ',path.relative(R,x.file.fileName)+':'+(x.file.getLineAndCharacterOfPosition(x.start).line+1),ts.flattenDiagnosticMessageText(x.messageText,' ').slice(0,140))}
