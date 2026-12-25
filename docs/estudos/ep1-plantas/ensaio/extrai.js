return p.evaluate(()=>{const G=__GALAPAGO__;const b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const geos={},insts=[];const at=(g,n,k)=>{const a=g.attributes[n];if(!a)return null;const o=new Float32Array(a.count*k),f=['getX','getY','getZ','getW'];for(let i=0;i<a.count;i++)for(let j=0;j<k;j++)o[i*k+j]=a[f[j]](i);return b64(o)};
let atlas=null;const dm={};
G.scene.updateMatrixWorld?.();
G.scene.traverse(o=>{ if(!o.name.startsWith('flora:')||!o.isInstancedMesh||!o.castShadow) return; let q=o,blk=null; while(q){ if(q.userData?.blocoSombra) blk=q.userData.blocoSombra; if(q.name==='')0; q=q.parent;}
 const g=o.geometry,n=o.userData.malha; const chave=n==='Pedras_da_agua'?n+':'+g.uuid:n;
 if(!geos[chave]) geos[chave]={v:at(g,'position',3),t:at(g,'aT3',4),uv:at(g,'aUvT3',2),i:g.index?b64(Uint32Array.from(g.index.array)):null,esf:[...g.boundingSphere.center.toArray(),g.boundingSphere.radius]};
 const d=o.customDepthMaterial; const c=g.attributes.aCurva; const N=o.userData.quantidade??o.count;
 insts.push({chave,tipo:o.userData.tipo,mat:d?.name??'rocha',uuid:d?.uuid,mundo:o.matrixWorld.toArray(),m:b64(Float32Array.from(o.instanceMatrix.array.subarray(0,N*16))),c:c?b64(Float32Array.from({length:N*4},(_,i)=>c[['getX','getY','getZ','getW'][i%4]](i>>2))):null,n:N,count:o.count,blk,vis:o.visible});
});
// uniformes: compila-se por onBeforeCompile num shader falso
const u={};G.scene.traverse(o=>{const d=o.customDepthMaterial;if(d?.name==='sombra-copa-t3'&&!u[d.uuid]){const s={uniforms:{},vertexShader:'#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main() {\n}'};try{d.onBeforeCompile(s,G.pipeline.renderer);}catch(e){s.err=e.message}
 const x=s.uniforms;u[d.uuid]={queda:x.uQuedaT3?.value,retem:x.uRetem?.value?.toArray?.(),malha:o.userData.malha,err:s.err};if(x.uAtlasT3?.value&&!atlas){const im=x.uAtlasT3.value.image;atlas={w:im.width,h:im.height,flipY:x.uAtlasT3.value.flipY,d:b64(im.data)}}}
 if(d?.name==='sombra-arbusto'&&!u.arb){const s={uniforms:{},vertexShader:'#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main() {\n}'};d.onBeforeCompile(s,G.pipeline.renderer);u.arb=s.uniforms.uSombraLargura?.value}});
return {geos,insts,u,atlas,dir:G.world.sun.position.clone().sub(G.world.sun.target.position).normalize().toArray()}})
