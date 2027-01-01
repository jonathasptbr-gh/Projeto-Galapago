import * as THREE from '/home/user/Projeto-Galapago/web/node_modules/three';
import { criarChamaFluida } from '/home/user/Projeto-Galapago/web/src/chama_fluida';
const r = new THREE.WebGLRenderer({ preserveDrawingBuffer: true }); r.setSize(1152, 768); document.body.style.margin = '0'; document.body.append(r.domElement);
const f = criarChamaFluida(r), cena = new THREE.Scene(), cam = new THREE.Camera();
const m = new THREE.ShaderMaterial({ uniforms: { t: f.textura, cru: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D t; uniform float cru; varying vec2 u;
vec3 rampa(float h){ vec3 c=vec3(0.3,0.014,0.002); c=mix(c,vec3(.86,.085,.006),smoothstep(.02,.24,h)); c=mix(c,vec3(1.,.27,.014),smoothstep(.2,.46,h)); c=mix(c,vec3(1.,.56,.05),smoothstep(.46,.74,h)); return mix(c,vec3(1.,.86,.34),smoothstep(.7,1.,h)); }
void main(){ vec2 d=texture2D(t,u).rg; if(cru>.5){gl_FragColor=vec4(d,0.,1.);return;} vec3 c=vec3(.10,.13,.07); float s=smoothstep(.02,.6,d.g)*.7; c=mix(c,vec3(.25),s); float a=smoothstep(.04,.16,d.r); c=mix(c,rampa(d.r),a); gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.);}` });
const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; cena.add(q);
let t = 0; (window as any).anda = (n: number) => { for (let i = 0; i < n; i++) f.andar(t += 1 / 30); r.render(cena, cam); const g = r.getContext() as WebGL2RenderingContext; return g.getError(); };
