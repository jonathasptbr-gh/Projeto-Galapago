// Só leitura: passa os papéis pelo guardião em construção, como se fossem web/src/sistemas/.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const T='/home/user/Projeto-Galapago/', P='/tmp/claude-0/s/526548379658/scratchpad/papel_v2/';
const { medir } = await import(T+'tools/padrao.mjs');
const ts=createRequire(T+'web/package.json')('typescript');
const abrir=(arquivo,texto)=>{const sf=ts.createSourceFile(arquivo,texto,ts.ScriptTarget.Latest,true),nos=[];(function v(n){nos.push(n);n.forEachChild(v)})(sf);return {arquivo,texto,sf,nos,comentarios:[]}};
const m=new Map(); for (const f of ['fogo/fogo','agua/agua','agua/agua_contato','agua/agua_vista','agua/vizinhos','fauna/fauna','lista','tipos','casca']) {
  let t=readFileSync(P+f+'.ts','utf8').replaceAll("'@web/","'../").replaceAll("'@dados/","'../../../dados/").replace(/'\.\.?\/(?:fogo|agua|fauna)\/([\w]+)'/g,"'./$1'").replaceAll("'../tipos'","'./tipos'").replaceAll("'./tipos_fauna'","'./tipos'");
  m.set('web/src/sistemas/'+f.split('/').pop()+'.ts',t); }
m.set('web/src/main.ts', "import { x } from './sistemas/lista';\nconst jogo: Jogo = { get a() { return 1; }, get b() { return 2; }, c: 3 };\nfunction criarJogo(): Jogo { return { get a() { return 1; }, get b() { return 2; } }; }\n");
for (const f of ['microfauna','cenario_vivo']) m.set(`dados/${f}.json`, readFileSync(T+`dados/${f}.json`,'utf8'));
const r=medir(m,abrir); for(const e of r.erros) console.log(e.arquivo.split('/').pop()+':'+e.linha, e.mensagem.slice(0,150)); console.log(r.achados.map(a=>a.regra+' '+a.arquivo.split('/').pop()+':'+a.linha+' '+a.chave).join('\n'));
