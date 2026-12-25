// EP1: monta a sombra própria (malha grossa + tufos com renda e sorteio na textura) a partir do que o jogo desenha.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from '/tmp/ep1/mo/node_modules/meshoptimizer/index.js';
import { curvarPonto } from '../../../../web/src/sim/curva_arvore.ts';
await S.ready;
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d};
const ENT=arg('ent','/tmp/ep1/ext.json'),SAI=arg('sai','/tmp/ep1/assado.json');
const TOL=+arg('tol',0.03),EL=+arg('el',22),T=+arg('tile',64),VIS=+arg('vistas',1);
const e=JSON.parse(readFileSync(ENT,'utf8').split('\nLOG ')[0]);
const SO=arg('so','.');e.insts=e.insts.filter(i=>new RegExp(SO).test(i.chave));{const us=new Set(e.insts.map(i=>i.chave));for(const k in e.geos)if(!us.has(k))delete e.geos[k]}
const F=s=>new Float32Array(Uint8Array.from(Buffer.from(s,'base64')).buffer),U=s=>new Uint32Array(Uint8Array.from(Buffer.from(s,'base64')).buffer);
const at=e.atlas,AD=Uint8Array.from(Buffer.from(at.d,'base64'));
const alfa=(u,v)=>{let x=u*at.w-.5,y=v*at.h-.5;const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;const g=(a,b)=>AD[(Math.min(at.h-1,Math.max(0,b))*at.w+Math.min(at.w-1,Math.max(0,a)))*2+1]/255;return (g(x0,y0)*(1-fx)+g(x0+1,y0)*fx)*(1-fy)+(g(x0,y0+1)*(1-fx)+g(x0+1,y0+1)*fx)*fy};
let sem=12345;const rnd=()=>{sem=(sem*1664525+1013904223)>>>0;return sem/4294967296};
// ---- opaco: solda por posição e simplifica
function opaco(g,tol){const v=F(g.v),idx0=g.i?U(g.i):Uint32Array.from({length:v.length/3},(_,i)=>i);const mapa=new Map(),pos=[],re=new Uint32Array(v.length/3);
 for(let i=0;i<v.length/3;i++){const k=[v[i*3],v[i*3+1],v[i*3+2]].map(x=>Math.round(x*2000)).join();let j=mapa.get(k);if(j===undefined){j=pos.length/3;pos.push(v[i*3],v[i*3+1],v[i*3+2]);mapa.set(k,j)}re[i]=j}
 const idx=[];for(let i=0;i<idx0.length;i+=3){const a=re[idx0[i]],b=re[idx0[i+1]],c=re[idx0[i+2]];if(a!==b&&b!==c&&a!==c)idx.push(a,b,c)}
 const P=new Float32Array(pos);let [r]=S.simplify(new Uint32Array(idx),P,3,0,tol,['ErrorAbsolute','Prune']);
 const [rm,n]=S.compactMesh(r);const O=new Float32Array(n*3);for(let i=0;i<rm.length;i++)if(rm[i]!==0xffffffff){O.set(P.subarray(i*3,i*3+3),rm[i]*3)}
 return {p:O,i:r,t0:idx.length/3,v0:pos.length/3}}
// ---- tronco: cada galho solto (tubo fino) vira uma fita virada para o sol; o fuste fica em malha grossa
function tronco(g,tol){const v=F(g.v),n=v.length/3,mp=new Map(),re=new Uint32Array(n),pos=[];
 for(let i=0;i<n;i++){const q=[0,1,2].map(j=>Math.round(v[i*3+j]*1000)).join();let j=mp.get(q);if(j===undefined){j=pos.length;pos.push([v[i*3],v[i*3+1],v[i*3+2]]);mp.set(q,j)}re[i]=j}
 const pai=pos.map((_,i)=>i),f=i=>{while(pai[i]!==i)i=pai[i]=pai[pai[i]];return i};for(let i=0;i<n;i+=3){pai[f(re[i])]=f(re[i+1]);pai[f(re[i+1])]=f(re[i+2])}
 const c={};for(let i=0;i<n;i+=3){const o=(c[f(re[i])]??={t:[],vs:new Set()});o.t.push(i);for(let j=0;j<3;j++)o.vs.add(re[i+j])}
 const resto=[],fitas=[];
 for(const o of Object.values(c)){const P=[...o.vs].map(i=>pos[i]);
  if(o.t.length>+arg('galho',36)){for(const i of o.t)for(let k=0;k<9;k++)resto.push(v[i*3+k]);continue}
  let A=0,B=0,bd=-1;for(let i=0;i<P.length;i++)for(let j=0;j<i;j++){const d=Math.hypot(P[i][0]-P[j][0],P[i][1]-P[j][1],P[i][2]-P[j][2]);if(d>bd){bd=d;A=i;B=j}}
  const D=[0,1,2].map(k=>(P[B][k]-P[A][k])/bd),s=P.map(p=>D[0]*(p[0]-P[A][0])+D[1]*(p[1]-P[A][1])+D[2]*(p[2]-P[A][2]));
  const est=(a,b)=>{const m=P.filter((_,i)=>s[i]>=a*bd&&s[i]<=b*bd);if(!m.length)return null;const q=[0,1,2].map(k=>m.reduce((x,p)=>x+p[k],0)/m.length);let r=0;for(const p of m){const d=[0,1,2].map(k=>p[k]-q[k]),h=d[0]*D[0]+d[1]*D[1]+d[2]*D[2];r+=Math.sqrt(Math.max(0,d[0]**2+d[1]**2+d[2]**2-h*h))}return{q,r:r/m.length*+arg('fita',.83)}};
  const a=est(-.01,.12),b=est(.88,1.01),m=est(.3,.7);const e=[a,b];
  if(m){const x=[0,1,2].map(k=>m.q[k]-(a.q[k]+b.q[k])/2),h=x[0]*D[0]+x[1]*D[1]+x[2]*D[2];if(Math.sqrt(Math.max(0,x[0]**2+x[1]**2+x[2]**2-h*h))>tol*.8||Math.abs(m.r-(a.r+b.r)/2)>tol*.5)e.splice(1,0,m)}
  fitas.push(e)}
 const malha=opaco({v:Buffer.from(Float32Array.from(resto).buffer).toString('base64'),i:null},tol);return {...malha,fitas,t0:n/3,v0:pos.length}}
// ---- copa: elementos, tufos por k-médias, sprite de cada tufo visto de lado
const ELV=arg('sol','')?Math.asin(e.dir[1]):+arg('elv',35)*Math.PI/180;console.log('sol',Math.asin(e.dir[1])*57.3);
const tiles=[];
function copa(g,EL=+arg('el',22)){const v=F(g.v),solida=!g.t,n=v.length/3,t=solida?new Float32Array(n*4):F(g.t),uv=solida?new Float32Array(n*2):F(g.uv),els=[];
 for(let i=0;i<n;){const bill=t[i*4+2]>0,k=bill?6:3;let x=0,y=0,z=0;for(let j=i;j<i+k;j++){x+=v[j*3];y+=v[j*3+1];z+=v[j*3+2]}els.push({i,k,bill,c:[x/k,y/k,z/k],w:solida?1:t[i*4+3]});i+=k}
 const K=Math.max(6,Math.round(els.length/EL));sem=777;
 let C=[els[0].c.slice()];while(C.length<K){let bd=-1,bi=0;for(let i=0;i<els.length;i++){let d=1e9;for(const c of C)d=Math.min(d,(c[0]-els[i].c[0])**2+(c[1]-els[i].c[1])**2+(c[2]-els[i].c[2])**2);d*=.5+rnd();if(d>bd){bd=d;bi=i}}C.push(els[bi].c.slice())}
 let dono;for(let it=0;it<12;it++){dono=els.map(q=>{let b=0,bd=1e9;C.forEach((c,j)=>{const d=(c[0]-q.c[0])**2+(c[1]-q.c[1])**2+(c[2]-q.c[2])**2;if(d<bd){bd=d;b=j}});return b});const s=C.map(()=>[0,0,0,0]);els.forEach((q,i)=>{const a=s[dono[i]];a[0]+=q.c[0];a[1]+=q.c[1];a[2]+=q.c[2];a[3]++});C=C.map((c,j)=>s[j][3]?[s[j][0]/s[j][3],s[j][1]/s[j][3],s[j][2]/s[j][3]]:c)}
 const tufos=[];C.forEach((c,j)=>{const meus=els.filter((_,i)=>dono[i]===j);if(!meus.length)return;const vs=[];
  if(arg('modo','sol')==='plano'){let a=[0,0,0,0,0,0];for(const m of meus)for(let k=0;k<m.k;k++){const p=[0,1,2].map(j=>v[(m.i+k)*3+j]-c[j]);a[0]+=p[0]*p[0];a[1]+=p[0]*p[1];a[2]+=p[0]*p[2];a[3]+=p[1]*p[1];a[4]+=p[1]*p[2];a[5]+=p[2]*p[2]}
   const tr3=a[0]+a[3]+a[5]+1e-9,A=x=>[a[0]*x[0]+a[1]*x[1]+a[2]*x[2],a[1]*x[0]+a[3]*x[1]+a[4]*x[2],a[2]*x[0]+a[4]*x[1]+a[5]*x[2]];let nn=[.3,.8,.5];for(let it=0;it<60;it++){const y=A(nn);nn=nn.map((q,k)=>tr3*q-y[k]);const l=Math.hypot(...nn);nn=nn.map(q=>q/l)}
   var PL=nn}
  for(let q=0;q<VIS;q++){const el=35*Math.PI/180,az=q*2*Math.PI/VIS;const D=[Math.cos(el)*Math.sin(az),Math.sin(el),Math.cos(el)*Math.cos(az)],R=[Math.cos(az),0,-Math.sin(az)],Up=[-Math.sin(el)*Math.sin(az),Math.cos(el),-Math.sin(el)*Math.cos(az)];if(PL){const h=Math.hypot(PL[0],PL[2]);const r=h>.05?[PL[2]/h,0,-PL[0]/h]:[1,0,0];const u=[PL[1]*r[2]-PL[2]*r[1],PL[2]*r[0]-PL[0]*r[2],PL[0]*r[1]-PL[1]*r[0]];for(let k=0;k<3;k++){D[k]=PL[k];R[k]=r[k];Up[k]=u[k]}}
   const tr=[];let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const m of meus)for(let s=0;s<m.k;s+=3){const T3=[];for(let k=0;k<3;k++){const a=m.i+s+k,p=[v[a*3]-c[0],v[a*3+1]-c[1],v[a*3+2]-c[2]];let X=p[0]*R[0]+p[1]*R[1]+p[2]*R[2],Y=p[0]*Up[0]+p[1]*Up[1]+p[2]*Up[2];if(m.bill){X+=t[a*4]*t[a*4+2];Y+=t[a*4+1]*t[a*4+2]}T3.push([X,Y,uv[a*2],uv[a*2+1]]);x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,Y);y1=Math.max(y1,Y)}tr.push({T3,w:m.w})}
   // aperta à renda: rasteriza e corta
   const SS=3,N=T*SS,cob=new Uint8Array(N*N),lot=new Float32Array(T*T);const W=x1-x0,H=y1-y0;
   for(const {T3,w} of tr){const q3=T3.map(a=>[(a[0]-x0)/W*N,(a[1]-y0)/H*N,a[2],a[3]]);const [A,B,Cc]=q3,ar=(B[0]-A[0])*(Cc[1]-A[1])-(Cc[0]-A[0])*(B[1]-A[1]);if(Math.abs(ar)<1e-6)continue;
    const xa=Math.max(0,Math.floor(Math.min(A[0],B[0],Cc[0]))),xb=Math.min(N-1,Math.ceil(Math.max(A[0],B[0],Cc[0]))),ya=Math.max(0,Math.floor(Math.min(A[1],B[1],Cc[1]))),yb=Math.min(N-1,Math.ceil(Math.max(A[1],B[1],Cc[1])));
    for(let y=ya;y<=yb;y++)for(let x=xa;x<=xb;x++){const px=x+.5,py=y+.5;const l1=((px-A[0])*(Cc[1]-A[1])-(Cc[0]-A[0])*(py-A[1]))/ar,l2=((B[0]-A[0])*(py-A[1])-(px-A[0])*(B[1]-A[1]))/ar,l0=1-l1-l2;if(l0<0||l1<0||l2<0)continue;
     if(solida||alfa(l0*A[2]+l1*B[2]+l2*Cc[2],l0*A[3]+l1*B[3]+l2*Cc[3])>=.5){cob[y*N+x]=1;const o=((y/SS)|0)*T+((x/SS)|0);if(w>lot[o])lot[o]=w}}}
   const px=new Uint8Array(T*T*2);for(let y=0;y<T;y++)for(let x=0;x<T;x++){let s=0;for(let a=0;a<SS;a++)for(let b=0;b<SS;b++)s+=cob[(y*SS+a)*N+x*SS+b];if(x===0||y===0||x===T-1||y===T-1)s=0;px[(y*T+x)*2]=Math.round(s/SS/SS*255);px[(y*T+x)*2+1]=Math.round(lot[y*T+x]*255)}
   for(let pas=0;pas<3;pas++){const cp=px.slice();for(let y=1;y<T-1;y++)for(let x=1;x<T-1;x++){const o=(y*T+x)*2+1;if(cp[o])continue;let m=0;for(const d of[-1,1,-T,T])m=Math.max(m,cp[o+d*2]);px[o]=m}}
   tiles.push(px);vs.push({tile:tiles.length-1,x0,x1,y0,y1,...(PL?{R,Up}:{})})}
  const fr=(()=>{const el=ELV;let m=0,n=0;for(const q of meus)for(const az of[0,1.57,3.14,4.71]){const D=[Math.cos(el)*Math.sin(az),Math.sin(el),Math.cos(el)*Math.cos(az)];const d=(q.c[0]-c[0])*D[0]+(q.c[1]-c[1])*D[1]+(q.c[2]-c[2])*D[2];m+=d*d;n++}return Math.sqrt(m/n)})();tufos.push({c,vs,fr,w:Math.max(...meus.map(m=>m.w))})});return tufos}
const mod={};let t0=performance.now();
for(const [k,g] of Object.entries(e.geos))mod[k]=g.t?{copa:copa(g)}:/^Troncos_[A-Z]/.test(k)?{op:tronco(g,TOL)}:/^F2_|^Sub_|^Samam/.test(k)?{copa:copa(g,+arg('elm',18))}:{op:opaco(g,+arg('tolp',.04))};
console.log('modelos',Object.keys(mod).length,'tiles',tiles.length,Math.round(performance.now()-t0)+'ms');
for(const k in mod){const o=mod[k].op;if(o&&!k.startsWith('Pedras'))console.log(k,o.t0,'->',o.i.length/3,'+fitas',(o.fitas??[]).reduce((a,f)=>a+f.length*2-2,0),'v',o.v0,'->',o.p.length/3);if(mod[k].copa)console.log(k,'tufos',mod[k].copa.length)}
const LADO=Math.ceil(Math.sqrt(tiles.length)),AW=LADO*T,AH=Math.max(1,Math.ceil(tiles.length/LADO))*T,AT=new Uint8Array(AW*AH*2);
tiles.forEach((px,q)=>{const ox=(q%LADO)*T,oy=Math.floor(q/LADO)*T;for(let y=0;y<T;y++)AT.set(px.subarray(y*T*2,(y+1)*T*2),((oy+y)*AW+ox)*2)});
// ---- mundo
const hash=(x,z)=>{const s=Math.sin(x*12.9898+z*78.233)*43758.5453;return s-Math.floor(s)};
const suave=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
const mul=(a,b)=>{const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o};
const [ox,oy,oz]=(()=>{const m=F(e.insts[0].m),w=mul(e.insts[0].mundo,m);return [Math.round(w[12]),Math.round(w[13]),Math.round(w[14])]})();
const morton=(x,z)=>{let r=0;for(let b=0;b<10;b++)r|=((x>>b)&1)<<(2*b)|((z>>b)&1)<<(2*b+1);return r};
const inst=[];for(const o of e.insts){const M=F(o.m),Cc=o.c?F(o.c):null;for(let i=0;i<o.n;i++){const m=mul(o.mundo,M.subarray(i*16,i*16+16));inst.push({o,m,cur:Cc?[...Cc.subarray(i*4,i*4+4)]:null,ord:morton(Math.floor((m[12]-ox)/6)+300,Math.floor((m[14]-oz)/6)+300)})}}
inst.sort((a,b)=>a.ord-b.ord);
const lote=()=>({p:[],x:[],i:[],inst:[]}),OP=lote(),CO=lote();
for(const {o,m,cur} of inst){const loc=[0,1,2].map(k=>(m[k*4]*e.dir[0]+m[k*4+1]*e.dir[1]+m[k*4+2]*e.dir[2])),azl=Math.atan2(loc[0],loc[2]),qv=((Math.round(azl/(2*Math.PI/VIS))%VIS)+VIS)%VIS;const md=mod[o.chave],arb=o.mat==='sombra-arbusto'?(e.u.arb??1):1,esc=Math.hypot(m[4],m[5],m[6]);
 const C=cur&&cur[2]>0?{dx:cur[0],dz:cur[1],angulo:cur[2],comprimento:cur[3]}:null;const P=(x,y,z)=>{if(C)[x,y,z]=curvarPonto([x,y,z],C);x*=arb;z*=arb;return [m[0]*x+m[4]*y+m[8]*z+m[12]-ox,m[1]*x+m[5]*y+m[9]*z+m[13]-oy,m[2]*x+m[6]*y+m[10]*z+m[14]-oz]};
 const L=md.op?OP:CO,i0=L.i.length,v0=L.p.length/3;
 if(md.op){for(let i=0;i<md.op.p.length;i+=3)L.p.push(...P(md.op.p[i],md.op.p[i+1],md.op.p[i+2]));for(const k of md.op.i)L.i.push(v0+k);for(let i=0;i<md.op.p.length/3;i++)L.x.push(0,0,0,0);
  for(const f of md.op.fitas??[]){const Q=f.map(s=>P(...s.q)),b=L.p.length/3;Q.forEach((q,j)=>{const a=Q[Math.max(0,j-1)],z=Q[Math.min(Q.length-1,j+1)],d=[0,1,2].map(k=>z[k]-a[k]),l=Math.hypot(...d)||1;for(const s of[-1,1]){L.p.push(...q);L.x.push(d[0]/l,d[1]/l,d[2]/l,s*f[j].r*esc)}if(j)L.i.push(b+j*2-2,b+j*2,b+j*2-1,b+j*2-1,b+j*2,b+j*2+1)})}}
 else{const u=e.u[o.uuid]??{queda:0,retem:[0,1]};const q=u.queda*(1-u.retem[0]*(1-suave(.7,1.05,esc*u.retem[1]))),h=hash(m[12],m[14]),corte=(q-.25*h)/.75;let b=L.p.length/3;
  for(const t of md.copa){if(q>0&&t.w<corte)continue;const c=P(...t.c),s=t.vs[qv]??t.vs[0],tx=(s.tile%LADO)*T,ty=Math.floor(s.tile/LADO)*T;
   for(const [a,d] of[[0,0],[1,0],[1,1],[0,1]]){if(s.R){const X=a?s.x1:s.x0,Y=d?s.y1:s.y0;L.p.push(...P(...[0,1,2].map(k=>t.c[k]+s.R[k]*X+s.Up[k]*Y)));L.x.push(0,0,(tx+a*T)/AW,(ty+d*T)/AH,q>0?Math.max(0,corte):0,0);continue}L.p.push(...c);L.x.push((a?s.x1:s.x0)*esc*arb,(d?s.y1:s.y0)*esc*(arb>1?1.12:1),(tx+a*T)/AW,(ty+d*T)/AH,q>0?Math.max(0,corte):0,t.fr*esc*+arg('frente',0))}
   L.i.push(b,b+1,b+2,b,b+2,b+3);b+=4}}
 // esfera folgada do que ficou
 let r=0;const n=L.p.length/3;const cx=[0,0,0];for(let i=v0;i<n;i++)for(let k=0;k<3;k++)cx[k]+=L.p[i*3+k]/(n-v0);for(let i=v0;i<n;i++)r=Math.max(r,Math.hypot(L.p[i*3]-cx[0],L.p[i*3+1]-cx[1],L.p[i*3+2]-cx[2])+(L===CO?Math.max(...[0,1].map(k=>Math.abs(L.x[i*6+k]))):0));
 if(n>v0)L.inst.push([cx[0]+ox,cx[1]+oy,cx[2]+oz,r,i0,L.i.length-i0,Math.round(m[12]*50)+','+Math.round(m[14]*50)+(/^Folhas/.test(o.chave)?'F':'T')])}
const B=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const s={lim:(+arg('lim',.5)).toFixed(3),so:SO,org:[ox,oy,oz],op:{p:B(Float32Array.from(OP.p)),x:B(Float32Array.from(OP.x)),i:B(Uint32Array.from(OP.i)),inst:OP.inst},co:{p:B(Float32Array.from(CO.p)),x:B(Float32Array.from(CO.x)),i:B(Uint32Array.from(CO.i)),inst:CO.inst},at:{w:AW,h:AH,d:B(AT)}};
writeFileSync(SAI,JSON.stringify(s));
console.log('janela: opaco tri',OP.i.length/3,'vert',OP.p.length/3,'| copa tri',CO.i.length/3,'vert',CO.p.length/3,'atlas',AW,AH,'inst',inst.length);
