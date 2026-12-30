// Régua de escala. node escala.mjs [--auto] : lê só `git`. Um commit = uma amostra (sem merges, --no-renames).
import { execFileSync } from 'node:child_process';
const R='/home/user/Projeto-Galapago', g=(...a)=>execFileSync('git',['-C',R,...a],{encoding:'utf8',maxBuffer:1<<28});
export const classe=f=>f==='web/src/main.ts'?'central':f==='web/index.html'||f==='web/src/style.css'?'pagina':/\.md$/.test(f)?'doc':/^web\/(tests|e2e|bench)\/|\.test\.mjs$/.test(f)?'teste':/^dados\/|^web\/src\/data\//.test(f)?'dados':/^web\/src\/.*\.(ts|mjs)$/.test(f)?'codigo':'outro';
export function mede(h){const st=new Map(g('show','--no-renames','--name-status','--format=',h).trim().split('\n').map(l=>{const[s,f]=l.split('\t');return[f,s]}));
 const nu=new Map(g('show','--no-renames','--numstat','--format=',h).trim().split('\n').map(l=>{const[a,b,f]=l.split('\t');return[f,[a,b]]}));
 const r={central:0,codN:0,codE:0,dadN:0,dadE:0,teste:0,doc:0,pagina:0,outro:0,mais:0,menos:0,novos:[],edit:[]};
 for(const[f,s]of st){if(f.startsWith('web/src/data/')&&st.has('dados/'+f.slice(13)))continue; // cópia que existiu até d73690adf
  const c=classe(f);if(c==='central'){r.central=1;[r.mais,r.menos]=nu.get(f).map(Number);r.edit.push(f)}
  else if(c==='codigo'){if(s==='A'){r.codN++;r.novos.push(f)}else{r.codE++;r.edit.push(f)}}
  else if(c==='dados'){if(s==='A')r.dadN++;else r.dadE++}
  else r[c]++}
 r.E=r.central+r.codE+r.pagina; r.J=r.E+r.codN+r.dadN+r.dadE; r.T=r.J+r.teste+r.doc+r.outro; return r}
export const med=v=>{v=[...v].sort((a,b)=>a-b);const n=v.length;return n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2};
const A={
 'SISTEMA (limpo)':['15e133680 partículas','206633b7c fogo no jogo','a824ef469 frutos','d7998aba9 pegadas','923c6ee53 necessidades','9e599453c som','7840197f5 vento visível','ec003b4df cenário vivo','4e23064d2 salvar a vida','d351bcb70 folhas soltas','ad73f4c36 pedras soltas','4ce32fc66 respingos da chuva'],
 'SISTEMA (misto)':['4bee0f292 clima','fe61a7f85 silhueta+caçador na parede','dc3f77214 vapor do vento','200e45bb9 folhas do chão','28a80b518 rastro na água','09db80715 beira viva'],
 'ANIMAL (com o sistema dele)':['f6c985f64 predador+presa','ea5e2a03d carnívoro+herbívoro','aeefb0e29 microfauna, 8 espécies','ec003b4df cenário vivo, 4 espécies'],
 'ANIMAL (bicho ganha corpo/regra num sistema pronto)':['7b46d6dcf peixe/lagostim/sapo visíveis','a2e7e72a4 peixe e sapo 3D','442bab850 esquilo e rato 3D, saem 2 espécies'],
 'HABILIDADE':['06d9aa070 cratera e aterro','26f355e52 água do corpo','206633b7c fogo e vento','80d99a978 seletor/gestos/bote','c1e54d293 rosnado'],
};
const linha=(h,n,r)=>`${h} ${n.padEnd(38)} E=${String(r.E).padStart(2)} J=${String(r.J).padStart(2)} T=${String(r.T).padStart(2)} | central ${r.central?`+${r.mais}/-${r.menos}`:'não'} | cód novo ${r.codN} editado ${r.codE} | dados novo ${r.dadN} edit ${r.dadE} | pagina ${r.pagina} teste ${r.teste} doc ${r.doc} outro ${r.outro}`;
const resumo=v=>`  MEDIANA n=${v.length}: E=${med(v.map(r=>r.E))} J=${med(v.map(r=>r.J))} T=${med(v.map(r=>r.T))} central em ${v.filter(r=>r.central).length}/${v.length}, linhas + no central=${med(v.map(r=>r.mais))}, cód editado (sem central)=${med(v.map(r=>r.codE))}, cód novo=${med(v.map(r=>r.codN))}`;
if(process.argv[2]==='--auto'){const desde=process.argv[3]??'2026-12-01',ate=process.argv[4]??'2027-12-31';
 const cs=g('log','--no-merges','--reverse','--format=@%h %ad %s','--date=short','--no-renames','--name-status','--since='+desde,'--until='+ate,'HEAD').split('@').slice(1);const v=[];
 for(const c of cs){const[ca,...fs]=c.trim().split('\n');const f=fs.filter(Boolean).map(l=>l.split('\t'));const nov=f.filter(x=>x[0]==='A').map(x=>x[1]);
  if(nov.some(x=>/^web\/src\/sim\/[^/]+\.ts$/.test(x))&&nov.some(x=>/^web\/src\/(audio\/)?[^/]+\.ts$/.test(x))&&f.some(x=>x[1]==='web/src/main.ts')){const h=ca.split(' ')[0];const r=mede(h);v.push(r);console.log(linha(h,ca.slice(h.length+1,h.length+39),r))}}
 console.log(resumo(v))}
else for(const[k,l]of Object.entries(A)){console.log('\n# '+k);const v=l.map(x=>{const h=x.slice(0,9),r=mede(h);console.log(linha(h,x.slice(10),r));if(process.argv[2]==='-v')console.log('      editados:',r.edit.join(' '),'\n      novos:',r.novos.join(' '));return r});console.log(resumo(v))}
