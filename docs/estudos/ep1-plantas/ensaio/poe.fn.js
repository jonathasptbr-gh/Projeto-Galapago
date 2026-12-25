// roda na página: instala window.EP1 com ligar(modo)
(async (s)=>{const G=__GALAPAGO__,r=G.pipeline.renderer,sol=G.world.sun;
const un=(b,T)=>new T(Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer);
let copa,mesh,arv;G.scene.traverse(o=>{if(o.customDepthMaterial?.name==='sombra-copa-t3')copa=o;if(o.customDepthMaterial?.name==='sombra-arvore')arv=o;if(o.isMesh&&o.type==='Mesh'&&!o.isInstancedMesh&&!mesh&&o.name==='terreno_gerado')mesh=o});
const base=(o,t)=>{let p=Object.getPrototypeOf(o);while(p&&p.constructor&&Object.getPrototypeOf(p)&&!(Object.prototype.hasOwnProperty.call(p,t)))p=Object.getPrototypeOf(p);return p.constructor};
const BG=base(mesh.geometry,'computeBoundingSphere'),MX=mesh.constructor,DM=copa.customDepthMaterial.constructor;
const attr=arv.geometry.index??mesh.geometry.index;const BA=base(attr,'setUsage');
let atl;{const x={uniforms:{},vertexShader:'#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main() {\n}'};copa.customDepthMaterial.onBeforeCompile(x,r);atl=x.uniforms.uAtlasT3.value}
if(window.EP1)window.EP1.tirar();
const tex=new atl.constructor(un(s.at.d,Uint8Array),s.at.w,s.at.h,atl.format);tex.minFilter=atl.minFilter;tex.magFilter=atl.magFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
const faz=(L,lace)=>{const g=new BG();g.setAttribute('position',new BA(un(L.p,Float32Array),3));const X=un(L.x,Float32Array),n=X.length/(lace?6:4);
 if(lace){const a=new Float32Array(n*4),b=new Float32Array(n*2);for(let i=0;i<n;i++){a.set(X.subarray(i*6,i*6+4),i*4);b[i*2]=X[i*6+4];b[i*2+1]=X[i*6+5]}g.setAttribute('aTufo',new BA(a,4));g.setAttribute('aCai',new BA(b,2))}else g.setAttribute('aFita',new BA(X,4));
 g.setIndex(new BA(un(L.i,Uint32Array),1));
 const old=arv.customDepthMaterial,m=new DM({depthPacking:old.depthPacking});m.name=lace?'ep1-renda':'ep1-cheio';
 m.onBeforeCompile=sh=>{if(lace){sh.uniforms.uTufos={value:tex};sh.vertexShader='attribute vec4 aTufo;attribute vec2 aCai;varying vec2 vT;varying float vC;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n vT=aTufo.zw;vC=aCai.x;{vec3 ps=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);vec3 dr=normalize(vec3(ps.z,0.0,-ps.x));mvPosition.xyz+=mat3(viewMatrix)*(dr*aTufo.x+cross(ps,dr)*aTufo.y);}mvPosition.z+=aCai.y;gl_Position=projectionMatrix*mvPosition;');
   sh.fragmentShader='uniform sampler2D uTufos;varying vec2 vT;varying float vC;\nvoid main(){vec4 t=texture2D(uTufos,vT);if(t.r<'+(s.lim)+'||t.g<vC)discard;gl_FragColor=vec4(1.0);}'}
  else{sh.vertexShader='attribute vec4 aFita;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n if(aFita.w!=0.0){vec3 ps=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);transformed+=normalize(cross(aFita.xyz,ps))*aFita.w;}');sh.fragmentShader='void main(){gl_FragColor=vec4(1.0);}'}};
 m.customProgramCacheKey=()=>m.name+s.lim;
 const src=lace?copa.material:arv.material,vis=new src.constructor();if(lace)vis.side=copa.material.side;
 const o=new MX(g,[vis]);o.name='ep1:'+m.name;o.customDepthMaterial=m;o.frustumCulled=false;o.castShadow=true;o.receiveShadow=false;o.layers.mask=0;o.position.set(...s.org);o.updateMatrix();o.updateMatrixWorld(true);o.matrixAutoUpdate=false;o.userData.inst=L.inst;return o};
const V3=sol.position.constructor;
const E=window.EP1={malhas:[s.op,s.co].map((L,i)=>L.inst.length?faz(L,!!i):null).filter(Boolean),tex,flora:[],
 cortar(folga=1){const cam=G.rig.camera;cam.updateMatrixWorld();sol.updateMatrixWorld();const d=sol.position.clone().sub(sol.target.position).normalize();const y0=(Number.isFinite(G.corteSombra.yChao)?G.corteSombra.yChao:0),foco=sol.target.position;
  let y1=-1e9;for(const m of this.malhas)for(const q of m.userData.inst)if(Math.hypot(q[0]-foco.x,q[2]-foco.z)<40)y1=Math.max(y1,q[1]+q[3]);
  const ex=new V3().crossVectors(new V3(0,1,0),d).normalize(),ey=new V3().crossVectors(d,ex);const P=[];
  for(const [a,b] of[[-1,-1],[1,-1],[1,1],[-1,1]]){const p=new V3(a,b,-1).unproject(cam),q=new V3(a,b,1).unproject(cam),v=q.sub(p);for(const y of[y0,y1]){const t=Math.min(1,Math.max(0,(y-p.y)/v.y));const w=p.clone().addScaledVector(v,t);P.push([w.dot(ex),w.dot(ey)])}}
  P.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),H=[];for(const lado of[P,[...P].reverse()]){const k=H.length;for(const q of lado){while(H.length-k>=2&&cr(H[H.length-2],H[H.length-1],q)<=0)H.pop();H.push(q)}H.pop()}
  let tri=0,vert=0,ch=0,inst=0;for(const m of this.malhas){const g=m.geometry;g.clearGroups();let a=-1,fim=-1;const JUNTA=this.junta??900;for(const q of m.userData.inst){const x=q[0]*ex.x+q[1]*ex.y+q[2]*ex.z,y=q[0]*ey.x+q[1]*ey.y+q[2]*ey.z;let ok=true;for(let i=0;i<H.length&&ok;i++){const A=H[i],B=H[(i+1)%H.length],l=Math.hypot(B[0]-A[0],B[1]-A[1]);if(cr(A,B,[x,y])/l<-(q[3]+folga))ok=false}
    if(this.mesmas?!this.mesmas.has(q[6]):!ok)continue;inst++;if(a>=0&&q[4]-fim<=JUNTA)fim=q[4]+q[5];else{if(a>=0){g.addGroup(a,fim-a,0);tri+=(fim-a)/3;ch++}a=q[4];fim=q[4]+q[5]}}
   if(a>=0){g.addGroup(a,fim-a,0);tri+=(fim-a)/3;ch++}}
  return this.conta={tri,ch,inst}},
 ligar(on){if(on&&!this.on){this.flora=[];G.scene.traverse(o=>{if(o.name.startsWith('flora:')&&o.isInstancedMesh&&o.castShadow&&new RegExp(s.so).test(o.userData.malha)){this.flora.push(o);o.castShadow=false}});for(const m of this.malhas){m.layers.mask=copa.layers.mask;m.material[0].visible=true;m.material[0].colorWrite=true;G.scene.add(m)}}
  if(!on&&this.on){for(const o of this.flora)o.castShadow=true;for(const m of this.malhas)G.scene.remove(m)}this.on=on},
 tirar(){this.ligar(false)},
 quadro(){if(this.on)this.cortar();G.invalidarSombra('ep1');
  // só na sombra: na tela a malha some
  const f=r.renderBufferDirect,c=sol.shadow.camera;r.renderBufferDirect=(cam,...a)=>{if(cam!==c&&a[3]?.name?.startsWith('ep1:'))return;return f.call(r,cam,...a)};try{G.testeGpu.desenharParado()}finally{r.renderBufferDirect=f}},
 foto(q){this.quadro();return r.domElement.toDataURL('image/png')}};
return 'ok '+E.malhas.map(m=>m.geometry.index.count/3)})
