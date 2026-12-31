// Efeitos de ENSAIO da chama fluida, do lençol de fumaça e poeira e da queimada (VF1d), por cima dos do primeiro
// ensaio (`ensaio-vf1/efeitos.js`): dali vêm o fogo que anda, o mato seco, as brasas e a luz da noite.
(() => {
  const G = window.__GALAPAGO__, V = G.vf1, T = V.THREE, E = window.VF1, grupo = E.grupo, est = E.estado;
  const sv = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let s0 = 11;
  const rnd = () => { s0 = (s0 + 0x6d2b79f5) | 0; let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ent = (a, b) => a + (b - a) * rnd(), alt = V.altura;
  E.pecas.fumaca.nasce = () => {}; // as bolas do primeiro ensaio saem

  // ---- o ruído: uma textura que se repete, com 4 canais (nuvem, nuvem, crista, célula) ----
  const LR = 256, tRuido = (() => {
    const D = new Uint8Array(LR * LR * 4), cel = (P, s) => { const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) { const v = Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453; g[i] = v - Math.floor(v); } return g; };
    const val = (g, P, x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, h = y - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h); const a = (u, v) => g[(((v % P) + P) % P) * P + (((u % P) + P) % P)]; return (a(i, j) * (1 - f) + a(i + 1, j) * f) * (1 - h) + (a(i, j + 1) * (1 - f) + a(i + 1, j + 1) * f) * h; };
    const camada = (P, n, s, crista) => { const gs = Array.from({ length: n }, (_, k) => cel(P << k, s + k * 3.7)), o = new Float32Array(LR * LR); let mi = 9, ma = -9;
      for (let y = 0; y < LR; y++) for (let x = 0; x < LR; x++) { let v = 0, a = 0.5; for (let k = 0; k < n; k++) { const q = P << k; let w = val(gs[k], q, (x / LR) * q, (y / LR) * q); if (crista) w = 1 - Math.abs(2 * w - 1); v += a * w; a *= 0.5; } o[y * LR + x] = v; mi = Math.min(mi, v); ma = Math.max(ma, v); }
      return o.map((v) => (v - mi) / (ma - mi)); };
    const cd = camada(6, 4, 1), cd2 = camada(8, 4, 5.3), cr = camada(6, 4, 9.1, true), PW = 12, px = cel(PW, 2.2), py = cel(PW, 8.8);
    for (let y = 0; y < LR; y++) for (let x = 0; x < LR; x++) {
      const u = (x / LR) * PW, w = (y / LR) * PW; let d1 = 9, d2 = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const ci = Math.floor(u) + i, cj = Math.floor(w) + j, k = (((cj % PW) + PW) % PW) * PW + (((ci % PW) + PW) % PW), d = Math.hypot(ci + px[k] - u, cj + py[k] - w); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      const k = y * LR + x; D.set([cd[k] * 255, cd2[k] * 255, cr[k] * 255, Math.min(1, (d2 - d1) * 1.6) * 255], k * 4);
    }
    const t = new T.DataTexture(D, LR, LR, T.RGBAFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  })();
  const UC = V.UNIFORMES_QUEIMA_CHAO; UC.tVfRuido.value = tRuido;

  // ---- os mapas do lugar: o chão (altura) e o calor de cada célula, amaciado no espaço e no tempo ----
  const LC = 80, mapa = { ox: null, oz: null, y0: 0 };
  const LA = 160, dAlt = new Float32Array(LA * LA), tAlt = new T.DataTexture(new Uint16Array(LA * LA), LA, LA, T.RedFormat, T.HalfFloatType); tAlt.minFilter = tAlt.magFilter = T.LinearFilter;
  const calor = new Float32Array(LC * LC), porte = new Float32Array(LC * LC), tCalor = new T.DataTexture(new Uint8Array(LC * LC * 4), LC, LC, T.RGBAFormat, T.UnsignedByteType); tCalor.minFilter = tCalor.magFilter = T.LinearFilter;
  const U = { tR: { value: tRuido }, tC: { value: tCalor }, tA: { value: tAlt }, uCx: { value: new T.Vector4() }, uT: { value: 0 }, uV: { value: new T.Vector2() }, uNoite: { value: 0 } };
  const chaoEm = (x, z) => { const i = Math.min(LA - 1, Math.max(0, Math.round((x - mapa.ox) * 2 - 0.5))), j = Math.min(LA - 1, Math.max(0, Math.round((z - mapa.oz) * 2 - 0.5))); return dAlt[j * LA + i]; };
  function mapear() {
    const [ox, oz] = G.fogo.origem; if (mapa.ox === ox && mapa.oz === oz) return;
    Object.assign(mapa, { ox, oz, y0: alt(G.rig.focus.x, G.rig.focus.z) });
    for (let j = 0; j < LA; j++) for (let i = 0; i < LA; i++) { const y = alt(ox + (i + 0.5) / 2, oz + (j + 0.5) / 2) - mapa.y0; dAlt[j * LA + i] = y; tAlt.image.data[j * LA + i] = T.DataUtils.toHalfFloat(y); }
    tAlt.needsUpdate = true; U.uCx.value.set(ox, oz, 1 / LC, mapa.y0);
  }
  const forcaDe = (F, i) => {
    if (!(F.calor[i] > 0)) return 0;
    const arv = F.carga.arvore[i] > 0 && F.resta.arvore[i] > 0.05, arb = F.carga.arbusto[i] > 0.3 && F.resta.arbusto[i] > 0.1, cap = F.resta.capim[i] / Math.max(0.01, F.carga.capim[i]);
    const ra = F.carga.arbusto[i] > 0.3 ? F.resta.arbusto[i] / F.carga.arbusto[i] : 0, rv = F.carga.arvore[i] > 0 ? F.resta.arvore[i] / F.carga.arvore[i] : 0;
    return Math.max(arv ? sv(0.35, 0.75, rv) : 0, arb ? 0.9 * sv(0.4, 0.8, ra) : 0, sv(0.34, 0.85, cap)) * Math.min(1, 0.45 + 0.6 * F.calor[i]);
  };
  function aquecer(dt) {
    const F = G.fogo, alvo = new Float32Array(LC * LC), k = 1 - Math.exp(-dt * 5), D = tCalor.image.data;
    for (const i of F.ativos()) { const x = i % F.largura, z = Math.floor(i / F.largura); if (x < LC && z < LC) alvo[z * LC + x] = forcaDe(F, i); }
    for (let i = 0; i < calor.length; i++) { calor[i] += (alvo[i] - calor[i]) * k; const p = F.carga.arvore[i] > 0 ? 1 : F.carga.arbusto[i] > 0.3 ? 0.7 : 0.35; porte[i] = p; }
    const W = [0.25, 0.5, 0.25];
    for (let z = 1; z < LC - 1; z++) for (let x = 1; x < LC - 1; x++) {
      let c = 0, p = 0, mx = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = (z + b) * LC + x + a, w = W[a + 1] * W[b + 1]; c += w * calor[j]; p += w * porte[j] * calor[j]; mx = Math.max(mx, calor[j]); }
      const o = (z * LC + x) * 4; D[o] = Math.min(255, c * 1.25 * 255); D[o + 1] = c > 0.01 ? (p / c) * 255 : 90; D[o + 2] = mx * 255; D[o + 3] = 255;
    }
    tCalor.needsUpdate = true;
  }

  const GLSL_COMUM = `uniform sampler2D tR,tC,tA; uniform vec4 uCx; uniform float uT,uNoite; uniform vec2 uV;
  vec2 cuv(vec2 p){return (p-uCx.xy)*uCx.z;} float chao(vec2 p){return textureLod(tA,cuv(p),0.).r+uCx.w;}
  // A altura das línguas num ponto: larga e lenta (frente que respira) com picos mais estreitos, em ritmos diferentes.
  float porteEm(vec2 p,float g){ float a=textureLod(tR,p*.055+vec2(uT*.021,-uT*.034),0.).r,b=textureLod(tR,p*.17+vec2(-uT*.09,uT*.06)+.3,0.).g; return mix(.75,2.15,g)*(.22+.7*smoothstep(.25,.8,a)+1.*smoothstep(.45,.9,b)); }
  vec3 corDaChama(float k){ vec3 c=mix(vec3(.72,.085,.008),vec3(1.,.27,.02),smoothstep(.0,.32,k)); c=mix(c,vec3(1.,.5,.06),smoothstep(.3,.66,k)); return mix(c,vec3(1.,.76,.26),smoothstep(.66,1.,k)); }`;

  // ---- chama 1, FAIXAS: poucas tiras contínuas atravessadas na vista; a altura sai do mapa de calor, então a tira só
  // existe onde há fogo e liga um foco ao outro. Uma chamada de desenho. ----
  const NF = 20, NC = 72, PASSO = 1.05, LARG = 0.3;
  const geoF = (() => { const p = [], ix = []; for (let r = 0; r < NF; r++) { const b = p.length / 3; for (let c = 0; c <= NC; c++) for (let v = 0; v < 3; v++) p.push(c - NC / 2, v / 2, r - NF / 2); for (let c = 0; c < NC; c++) for (let v = 0; v < 2; v++) { const a = b + c * 3 + v; ix.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; })();
  const uF = { ...U, uCentro: { value: new T.Vector2() }, uLado: { value: new T.Vector2(1, 0) }, uFundo: { value: new T.Vector2(0, 1) } };
  const premult = { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
  const faixas = new T.Mesh(geoF, new T.ShaderMaterial({ ...premult, uniforms: uF,
    vertexShader: `${GLSL_COMUM} uniform vec2 uCentro,uLado,uFundo; varying vec4 vF; varying vec2 vL;
    void main(){ float r=position.z+uCentro.y,s=position.x*${LARG}+uCentro.x; vec2 p=uLado*s+uFundo*(r*${PASSO});
      vec2 o=textureLod(tR,p*.09+r*.317,0.).rg-.5; p+=uFundo*o.x*1.5;
      vec4 c=textureLod(tC,cuv(p),0.); float q=smoothstep(.06,.68,c.r),h=q*porteEm(p+uFundo*r*.7,c.g),v=position.y; h*=step(.05,h);
      vec3 b=vec3(p.x,chao(p)+.03,p.y); b.xz+=uV*h*v*(.3+.4*v); b.y+=h*v*(1.-.12*v);
      // A tira olha um pouco para a câmera: de cima ela não some nem vira parede.
      vec4 m=viewMatrix*vec4(b,1.); m.y+=h*v*.3; m.z+=.2; gl_Position=projectionMatrix*m; vF=vec4(s,h*v,v,q); vL=vec2(r,h); }`,
    fragmentShader: `${GLSL_COMUM} varying vec4 vF; varying vec2 vL;
    void main(){ float s=vF.x+vL.x*3.71,y=vF.y,v=vF.z; float w=texture2D(tR,vec2(s*.11,y*.1-uT*.16)).r-.5;
      float n=texture2D(tR,vec2(s*.2+w*.34,y*.105-uT*.27)).g*.62+texture2D(tR,vec2(s*.47-w*.5,y*.23-uT*.52)).b*.38;
      float d=1.-v*1.12+(n-.55)*(.9+1.7*v); d*=vF.w; float a=smoothstep(.05,.5,d)*smoothstep(.0,.3,v+(n-.55)*.45+.03)*smoothstep(0.,.13,v)*(1.-smoothstep(.62,.98,v))*smoothstep(0.,.3,vL.y)*smoothstep(.02,.3,vF.w); if(a<.012) discard;
      float k=clamp(d*.95-v*.3+(n-.5)*.7,0.,1.); a*=mix(.22,.56,smoothstep(.1,.8,k)); gl_FragColor=vec4(corDaChama(k),1.);
      #include <colorspace_fragment>
      a=min(.9,a*mix(1.,1.5,uNoite)); gl_FragColor.rgb*=a*mix(1.06,1.22,uNoite); gl_FragColor.a=a*mix(.86,.92,uNoite); }` }));

  // ---- chama 2, VOLUME: uma tampa por cima da área em chamas; cada pixel anda poucos passos dentro da chama e soma o
  // que acha. Cada ponto da tela é pintado uma vez só, e a conta é por pixel. ----
  const NV = 56, CEL = 0.55, geoV = (() => { const p = [], ix = []; for (let j = 0; j <= NV; j++) for (let i = 0; i <= NV; i++) p.push((i - NV / 2) * CEL, 0, (j - NV / 2) * CEL); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(NV * NV * 6), 1).setUsage(T.DynamicDrawUsage)); return g; })();
  const uVo = { ...U, uCentro: { value: new T.Vector2() } };
  const volume = new T.Mesh(geoV, new T.ShaderMaterial({ ...premult, side: T.FrontSide, uniforms: uVo,
    vertexShader: `${GLSL_COMUM} uniform vec2 uCentro; varying vec3 vP;
    float topo(vec2 p){ vec4 c=textureLod(tC,cuv(p),0.); return smoothstep(.02,.5,c.b)*mix(.75,2.6,c.g)*1.25; }
    void main(){ vec2 p=position.xz+uCentro; float h=0.; for(int k=0;k<4;k++){ float y=float(k)*.55; float t=topo(p-uV*y*.8); h=max(h,min(t,y+.55)); } h*=step(.06,h);
      vP=vec3(p.x,chao(p)+h,p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `${GLSL_COMUM} varying vec3 vP;
    const int N=9;
    void main(){ vec3 d=normalize(vP-cameraPosition); float g=chao(vP.xz),h=vP.y-g; if(h<.05) discard; float L=min(h/max(-d.y,.25),3.4),e=L/float(N); vec3 p=vP+d*e*(.25+.5*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453));
      vec3 C=vec3(0.); float A=0.;
      for(int i=0;i<N;i++){ float y=p.y-chao(p.xz); vec2 q=p.xz-uV*y*.8; vec4 c=textureLod(tC,cuv(q),0.); float f=smoothstep(.12,.6,c.r);
        if(f>0.&&y>-.1){ float H=f*porteEm(q,c.g),v=max(y,0.)/max(H,.05); if(v<1.5){
          vec2 w=textureLod(tR,q*.16+vec2(y*.09-uT*.13,uT*.05),0.).rg-.5;
          float n=textureLod(tR,q*.33+w*.42+vec2(uT*.03,y*.12-uT*.26),0.).g*.6+textureLod(tR,q.yx*.71-w*.6+vec2(y*.2-uT*.5,uT*.04),0.).b*.4;
          float r=(1.-v)*.9+(n-.55)*(.7+1.7*v); float a=smoothstep(.05,.5,r)*f; float k=clamp(r*1.05-v*.3,0.,1.); a=1.-exp(-a*e*mix(1.1,3.2,k)); C+=(1.-A)*a*corDaChama(k); A+=(1.-A)*a; } }
        p+=d*e; }
      if(A<.012) discard; gl_FragColor=vec4(C/A,1.);
      #include <colorspace_fragment>
      float a=min(A,.72); gl_FragColor.rgb*=a*1.06; gl_FragColor.a=a*mix(.86,.7,uNoite); }` }));
  for (const [m, n] of [[faixas, 'chama-faixas'], [volume, 'chama-volume']]) { m.name = `vf1:${n}`; m.frustumCulled = false; m.renderOrder = 4; m.visible = false; grupo.add(m); }

  // ---- o LENÇOL: fumaça ou poeira como uma folha só, que o vento leva. O mapa anda junto com o ar (a moldura desliza),
  // então nada se borra nem se repete em bolas; o fio sai do ruído esticado no rumo do vento. A folha só tem malha onde
  // há fumaça, e cada ponto da tela é pintado uma vez. ----
  const NL = 64;
  class Lencol {
    constructor(nome, ordem, o) {
      Object.assign(this, { cel: 0.6, vel: 1.25, vida: 7, sobe: 0.62, base: 0.5, alfa: 0.8, ...o }); this.lado = NL * this.cel; this.des = [0, 0];
      this.d = new Float32Array(NL * NL); this.i = new Float32Array(NL * NL); this.tex = new T.DataTexture(new Uint8Array(NL * NL * 4), NL, NL, T.RGBAFormat, T.UnsignedByteType); this.tex.wrapS = this.tex.wrapT = T.RepeatWrapping; this.tex.minFilter = this.tex.magFilter = T.LinearFilter;
      const NG = (this.ng = 52), p = []; for (let j = 0; j <= NG; j++) for (let i = 0; i <= NG; i++) p.push((i - NG / 2) * 0.6, 0, (j - NG / 2) * 0.6);
      const g = (this.g = new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(NG * NG * 6), 1).setUsage(T.DynamicDrawUsage));
      this.u = { ...U, tD: { value: this.tex }, uDes: { value: new T.Vector3() }, uRumo: { value: new T.Vector2(1, 0) }, uCentro: { value: new T.Vector2() }, uLuz: { value: new T.Color() }, uSol: { value: new T.Vector2(0.5, 0.5) }, uNovo: { value: new T.Color(...this.novo) }, uVelho: { value: new T.Color(...this.velho) }, uP: { value: new T.Vector4(this.base, this.sobe * this.vida, this.alfa, this.fio ?? 1) } };
      this.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.u,
        vertexShader: `${GLSL_COMUM} uniform sampler2D tD; uniform vec3 uDes; uniform vec2 uCentro; uniform vec4 uP; varying vec4 vQ; varying vec3 vM;
        void main(){ vec2 p=position.xz+uCentro,a=p-uDes.xy; vec4 t=textureLod(tD,a*uDes.z,0.); float n=textureLod(tR,a*.07,0.).r-.5; float y=uP.x+uP.y*t.g*(1.+.5*n)+n*.5*t.g;
          vQ=vec4(a,t.g,y); vM=vec3(p.x,chao(p)+y,p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vM,1.); }`,
        fragmentShader: `${GLSL_COMUM} uniform sampler2D tD; uniform vec3 uDes,uLuz,uNovo,uVelho; uniform vec2 uRumo,uSol; uniform vec4 uP; varying vec4 vQ; varying vec3 vM;
        void main(){ vec4 t=texture2D(tD,vQ.xy*uDes.z); if(t.r<.24) discard; float id=t.g; vec2 a=vec2(dot(vQ.xy,uRumo),dot(vQ.xy,vec2(-uRumo.y,uRumo.x)));
          vec2 w=texture2D(tR,a*vec2(.05,.075)+vec2(0.,uT*.012)).rg-.5; vec2 q=a*vec2(.045,.13)*uP.w+w*vec2(.1,.2); q.x-=uT*.01;
          float n=texture2D(tR,q).r,f=texture2D(tR,q*vec2(2.1,2.7)+w*.3+.4).b,s=n*.74+f*.26; float l=n-texture2D(tR,q+vec2(dot(uSol,uRumo),dot(uSol,vec2(-uRumo.y,uRumo.x)))*.035).r;
          // O vento penteia a mancha: cada fio lê a densidade mais à frente ou mais atrás, e a borda deixa de ser redonda.
          vec2 lado=vec2(-uRumo.y,uRumo.x); t.r=min(t.r*1.5,texture2D(tD,(vQ.xy+(uRumo*(n-.5)*5.5/uP.w+lado*(f-.5)*1.6)*smoothstep(.03,.4,id))*uDes.z).r*1.15);
          float d=t.r*1.1+(s-.6)*mix(.9,1.9,smoothstep(0.,.55,id)); float o=smoothstep(.05,.85,d)*smoothstep(.27,.47,t.r)*uP.z*(1.-.3*id)*(1.-smoothstep(.5,.85,id))*smoothstep(0.,.13,id+.02); o*=smoothstep(2.2,5.5,distance(vM,cameraPosition)); if(o<.012) discard;
          float brilho=dot(uLuz,vec3(.3,.59,.11)); vec3 c=mix(uNovo,uVelho,smoothstep(.0,.55,id+(s-.5)*.35))*mix(vec3(brilho),uLuz,.25)*clamp(1.+l*2.6,.55,1.5);
          float cl=textureLod(tC,cuv(vM.xz-uV*vQ.w*.5),0.).b; c+=vec3(1.,.33,.07)*(cl*(1.-smoothstep(.0,.4,id))*mix(.16,.22,uNoite)); gl_FragColor=vec4(c,o);
          #include <colorspace_fragment>
        }` }));
      this.m.name = `vf1:${nome}`; this.m.frustumCulled = false; this.m.renderOrder = ordem; this.m.visible = false; grupo.add(this.m);
    }
    /** Solta `q` de fumaça no ponto do mundo (x, z), numa mancha de raio `r`. */
    solta(x, z, q, r = 0.6) {
      const a = (x - this.des[0]) / this.cel - 0.5, b = (z - this.des[1]) / this.cel - 0.5, R = Math.ceil(r / this.cel) + 1;
      for (let j = Math.floor(b) - R; j <= b + R + 1; j++) for (let i = Math.floor(a) - R; i <= a + R + 1; i++) {
        const w = Math.exp(-((i - a) ** 2 + (j - b) ** 2) / ((r / this.cel) ** 2 + 0.3)); if (w < 0.03) continue;
        const k = (((j % NL) + NL) % NL) * NL + (((i % NL) + NL) % NL), s = q * w, n = this.d[k] + s; if (!(s > 0)) continue; this.i[k] = (this.i[k] * this.d[k]) / n; this.d[k] = Math.min(1.4, n);
      }
    }
    passo(dt) {
      const v = E.vento, D = this.tex.image.data; this.des[0] += v.x * this.vel * dt; this.des[1] += v.z * this.vel * dt;
      const d0 = this.d, i0 = this.i, d1 = (this.d2 ??= new Float32Array(NL * NL)), i1 = (this.i2 ??= new Float32Array(NL * NL)), t = U.uT.value, esp = 1 - Math.exp(-dt * (this.espalha ?? 0.5)); let vivo = 0;
      for (let j = 0; j < NL; j++) for (let i = 0; i < NL; i++) {
        const k = j * NL + i, e = ((j + 1) % NL) * NL + i, w = ((j + NL - 1) % NL) * NL + i, n = j * NL + ((i + 1) % NL), s = j * NL + ((i + NL - 1) % NL), m = (d0[e] + d0[w] + d0[n] + d0[s]) / 4;
        let d = d0[k] + (m - d0[k]) * esp, id = i0[k]; if (d < 0.004) { d1[k] = 0; i1[k] = m > 0.004 ? (i0[e] * d0[e] + i0[w] * d0[w] + i0[n] * d0[n] + i0[s] * d0[s]) / (4 * m) : 0; continue; }
        id = (id * d0[k] * (1 - esp) + ((i0[e] * d0[e] + i0[w] * d0[w] + i0[n] * d0[n] + i0[s] * d0[s]) / 4) * esp) / Math.max(1e-4, d); id = Math.min(1, id + dt / this.vida); d *= Math.exp((-dt / this.vida) * (0.35 + 3.6 * id * id)); if (id >= 1) d *= Math.exp(-dt * 3); d1[k] = d; i1[k] = id; vivo = Math.max(vivo, d);
      }
      this.d = d1; this.i = i1; this.d2 = d0; this.i2 = i0;
      for (let k = 0; k < NL * NL; k++) { D[k * 4] = Math.min(255, d1[k] * 200); D[k * 4 + 1] = i1[k] * 255; }
      this.tex.needsUpdate = true;
      // A malha: só os quadrados com fumaça.
      const f = G.rig.focus, cx = Math.round(f.x / 0.6) * 0.6, cz = Math.round(f.z / 0.6) * 0.6, N = this.ng, X = this.g.index.array; let c = 0; this.u.uCentro.value.set(cx, cz); this.u.uDes.value.set(this.des[0], this.des[1], 1 / this.lado);
      const em = (x, z) => { const a = Math.floor((x - this.des[0]) / this.cel - 0.5), b = Math.floor((z - this.des[1]) / this.cel - 0.5); let m = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) m = Math.max(m, d1[((((b + j) % NL) + NL) % NL) * NL + ((((a + i) % NL) + NL) % NL)]); return m; };
      const cheio = new Uint8Array((N + 1) * (N + 1)); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) cheio[j * (N + 1) + i] = em(cx + (i - N / 2) * 0.6, cz + (j - N / 2) * 0.6) > 0.36 ? 1 : 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; if (cheio[a] || cheio[a + 1] || cheio[b] || cheio[b + 1]) { X[c++] = a; X[c++] = b; X[c++] = a + 1; X[c++] = a + 1; X[c++] = b; X[c++] = b + 1; } }
      this.g.setDrawRange(0, c); this.g.index.needsUpdate = true; this.m.visible = c > 0;
      this.u.uLuz.value.copy(V.ceu.luzCena); this.u.uRumo.value.set(v.x, v.z).normalize(); const S = V.ceu.luminaresAgua.sol; this.u.uSol.value.set(S.x, S.z).normalize();
    }
    limpa() { this.d.fill(0); this.i.fill(0); this.g.setDrawRange(0, 0); this.m.visible = false; }
  }
  const fumo = new Lencol('fumaca-lencol', 6, { novo: [0.1, 0.095, 0.1], velho: [0.5, 0.53, 0.58], alfa: 0.82, vida: 5.2, espalha: 0.22, sobe: 0.75 });
  const po = new Lencol('poeira-lencol', 5, { novo: [0.74, 0.55, 0.34], velho: [0.86, 0.73, 0.53], alfa: 0.8, vel: 3.1, vida: 2.8, sobe: 0.32, base: 0.34, fio: 1.35, espalha: 0.45 });

  // ---- o que resta no chão: hastes tostadas, galhos e carvão, opacos, uma chamada cada ----
  const geoDe = (p) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
  const geoTufo = (() => { const p = []; for (const [a, i, h, l] of [[0.2, 0.35, 1, 0.055], [1.7, 0.55, 0.7, 0.05], [2.9, 0.2, 0.85, 0.05], [4.1, 0.75, 0.55, 0.055], [5.3, 0.45, 0.4, 0.05]]) { const c = Math.cos(a), s = Math.sin(a), q = 0.12, x = c * q, z = s * q; p.push(x - s * l, 0, z + c * l, x + s * l, 0, z - c * l, x + c * i * h, h, z + s * i * h); } return geoDe(p); })();
  const geoGalho = (() => { // Vara torta de 3 trechos e 3 lados, com um ramo: 24 triângulos.
    const p = [], tubo = (a, b, r0, r1) => { const d = new T.Vector3().subVectors(b, a).normalize(), u = new T.Vector3(0, 1, 0).cross(d).normalize(), w = new T.Vector3().crossVectors(d, u), v = (o, r, k) => o.clone().addScaledVector(u, Math.cos(k * 2.094) * r).addScaledVector(w, Math.sin(k * 2.094) * r).toArray(); for (let k = 0; k < 3; k++) p.push(...v(a, r0, k), ...v(a, r0, k + 1), ...v(b, r1, k), ...v(a, r0, k + 1), ...v(b, r1, k + 1), ...v(b, r1, k)); };
    const n = [[-0.5, 0.02, 0], [-0.15, 0.05, 0.05], [0.2, 0.03, -0.02], [0.52, 0.06, 0.06]].map((q) => new T.Vector3(...q)); tubo(n[0], n[1], 0.034, 0.03); tubo(n[1], n[2], 0.03, 0.024); tubo(n[2], n[3], 0.024, 0.008); tubo(n[1], new T.Vector3(0.12, 0.13, 0.26), 0.018, 0.005); return geoDe(p); })();
  const geoPedaco = new T.DodecahedronGeometry(1, 0);
  const m4 = new T.Matrix4(), q4 = new T.Quaternion(), e3 = new T.Euler(), v3 = new T.Vector3(), z3 = new T.Vector3(), cor = new T.Color();
  class Restos {
    constructor(nome, geo, max) { this.m = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide }), max); this.max = max; this.m.name = `vf1:${nome}`; this.m.frustumCulled = false; this.m.count = 0; this.m.setColorAt(0, cor); this.m.receiveShadow = true; grupo.add(this.m); }
    poe(x, y, z, rx, ry, rz, sx, sy, sz, c) { const n = this.m.count; if (n >= this.max) return; m4.compose(v3.set(x, y, z), q4.setFromEuler(e3.set(rx, ry, rz)), z3.set(sx, sy, sz)); this.m.setMatrixAt(n, m4); this.m.setColorAt(n, cor.setRGB(...c)); this.m.count = n + 1; this.m.instanceMatrix.needsUpdate = this.m.instanceColor.needsUpdate = true; }
  }
  const tufos = new Restos('restos-haste', geoTufo, 2600), galhos = new Restos('restos-galho', geoGalho, 600), pedacos = new Restos('restos-carvao', geoPedaco, 420);
  const semente = (x, z, k) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const postas = new Set();
  /** O resto da célula (x, z): sai da posição, então o mesmo lugar dá sempre o mesmo resto. `k`: 0 acabou de queimar, 1 já verde. */
  function restosDaCelula(x, z, k) {
    const id = `${x},${z}`; if (postas.has(id)) return; postas.add(id); const h = (n) => semente(x, z, n), F = G.fogo, i = (z - F.origem[1]) * F.largura + (x - F.origem[0]);
    const mancha = semente(Math.floor(x / 2.3), Math.floor(z / 2.3), 3), n = Math.round((2 + 7 * mancha) * (1 - 0.75 * k));
    for (let j = 0; j < n; j++) { const px = x + h(j * 5 + 1), pz = z + h(j * 5 + 2), t = h(j * 5 + 3), cl = 0.012 + 0.05 * t * t; tufos.poe(px, alt(px, pz) - 0.015, pz, 0, t * 6.28, 0, 0.13 + 0.12 * t, 0.07 + 0.16 * h(j * 5 + 4), 0.13 + 0.12 * t, [cl * 1.15, cl * 0.95, cl * 0.85]); }
    const mato = F.carga.arvore[i] > 0 ? 3 : F.carga.arbusto[i] > 0.3 ? 2 : h(91) > 0.8 ? 1 : 0;
    for (let j = 0; j < mato; j++) { const px = x + h(j + 40), pz = z + h(j + 50), s = 0.45 + 0.75 * h(j + 60), cz = h(j + 65) > 0.72 ? 0.13 : 0.02; galhos.poe(px, alt(px, pz) + 0.015, pz, 0, h(j + 70) * 6.28, (h(j + 80) - 0.5) * 0.25, s, s * 0.75, s * 0.75, [cz + 0.012, cz + 0.008, cz + 0.006]); }
    if (h(33) > 0.45) for (let j = 0; j < 3; j++) { const px = x + h(j + 100), pz = z + h(j + 110), s = 0.012 + 0.03 * h(j + 120); pedacos.poe(px, alt(px, pz) + s * 0.3, pz, 0, h(j + 1) * 6, h(j) - 0.5, s * (1.2 + 2 * h(j + 130)), s * 0.7, s, [0.016, 0.014, 0.014]); }
  }
  function semRestos() { postas.clear(); for (const r of [tufos, galhos, pedacos]) r.m.count = 0; }

  // ---- queimada posta à mão, numa idade só ou numa rampa ----
  const chaoRico = new Map();
  /** `idade(x, z)`: 0 acabou de queimar … 1 verde; `dentro(x, z)`: o que queimou. */
  function queimar(idade, dentro) {
    semRestos(); chaoRico.clear(); const F = G.fogo, [ox, oz] = F.origem, L = F.largura, f = G.rig.focus; E.apagar();
    for (let z = Math.floor(f.z - 10); z < f.z + 10; z++) for (let x = Math.floor(f.x - 16); x < f.x + 16; x++) {
      const i = (z - oz) * L + (x - ox); if (x < ox || z < oz || x >= ox + L || !dentro(x + 0.5, z + 0.5) || F.umidadeBase[i] > 0.6 || !(F.carga.capim[i] > 0 || F.carga.arbusto[i] > 0 || F.carga.arvore[i] > 0)) continue;
      const k = idade(x + 0.5, z + 0.5), r = k + (semente(x, z, 7) - 0.5) * 0.22 * (k > 0.05 ? 1 : 0);
      F.resta.capim[i] = F.carga.capim[i] * sv(0.3, 1.02, r); F.resta.arbusto[i] = F.carga.arbusto[i] * sv(0.55, 1.05, r); F.resta.arvore[i] = F.carga.arvore[i] * sv(0.92, 1, k); F.queimado[i] = Math.max(0.02, 1 - 0.95 * sv(0.55, 1, k)); F._ativos.add(i);
      chaoRico.set(i, k); if (k < 0.75) restosDaCelula(x, z, sv(0.2, 0.9, k));
    }
    F.versao++; V.fogoView.floraMudou(); est.chaoRico = true; V.UNIFORMES_QUEIMA.uVfBroto.value = idade(f.x, f.z) > 0.2 ? 1 : 0;
    return chaoRico.size;
  }

  // ---- por quadro ----
  const cfg = { chama: null, poeira: 0, seco: 1, sf: 0 };
  const quando = new Map();
  est.passos.push((dt) => {
    E.chamaA.visible = E.chamaB.visible = false; const F = G.fogo; if (!F || !(cfg.chama || est.chaoRico || cfg.poeira)) { faixas.visible = volume.visible = false; return; }
    mapear(); U.uT.value += dt; U.uV.value.set(E.vento.x, E.vento.z).multiplyScalar(0.62); U.uNoite.value = E.fogo.luz ? 1 : 0; aquecer(dt);
    const [ox, oz] = F.origem, L = F.largura, f = G.rig.focus; UC.uVfRica.value.set(V.ceu.luminaresAgua.sol.x, V.ceu.luminaresAgua.sol.z, 1); const ru = Math.hypot(UC.uVfRica.value.x, UC.uVfRica.value.y) || 1; UC.uVfRica.value.x /= ru; UC.uVfRica.value.y /= ru;
    // Chama: a faixa se prende numa malha do mundo atravessada na vista; o volume, numa malha fixa.
    const d = G.rig.camera.getWorldDirection(new T.Vector3()), n = Math.hypot(d.x, d.z) || 1, fx = -d.x / n, fz = -d.z / n;
    uF.uFundo.value.set(fx, fz); uF.uLado.value.set(-fz, fx); const a = f.x * -fz + f.z * fx, b = f.x * fx + f.z * fz; uF.uCentro.value.set(Math.round(a / LARG) * LARG, Math.round(b / PASSO));
    faixas.visible = cfg.chama === 'faixas';
    if (cfg.chama === 'volume') {
      const cx = Math.round(f.x / CEL) * CEL, cz = Math.round(f.z / CEL) * CEL, X = geoV.index.array, D = tCalor.image.data, v = U.uV.value; uVo.uCentro.value.set(cx, cz); let c = 0;
      const tem = (x, z) => { for (let k = 0; k < 4; k++) { const i = Math.round(x - v.x * k * 0.5 - ox - 0.5), j = Math.round(z - v.y * k * 0.5 - oz - 0.5); if (i >= 0 && j >= 0 && i < LC && j < LC && D[(j * LC + i) * 4 + 2] > 8) return true; } return false; };
      const M = NV + 1, ch = new Uint8Array(M * M); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) ch[j * M + i] = tem(cx + (i - NV / 2) * CEL, cz + (j - NV / 2) * CEL) ? 1 : 0;
      for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) { const p = j * M + i; if (ch[p] || ch[p + 1] || ch[p + M] || ch[p + M + 1]) { X[c++] = p; X[c++] = p + M; X[c++] = p + 1; X[c++] = p + 1; X[c++] = p + M; X[c++] = p + M + 1; } }
      geoV.setDrawRange(0, c); geoV.index.needsUpdate = true; volume.visible = c > 0;
    } else volume.visible = false;
    // Fumaça: cada foco solta um pouco; o que acabou de queimar, um resto.
    if (cfg.chama) for (const i of F.ativos()) {
      const x = i % L, z = Math.floor(i / L), q = x < LC && z < LC ? calor[z * LC + x] : 0, wx = ox + x + 0.5, wz = oz + z + 0.5; if (Math.abs(wx - f.x) > 17 || Math.abs(wz - f.z) > 17) continue;
      const pulso = 0.35 + 1.3 * Math.max(0, Math.sin(U.uT.value * 0.7 + semente(Math.floor(x / 3), Math.floor(z / 3), 1) * 6.28)), mato = F.carga.arbusto[i] > 0.3 || F.carga.arvore[i] > 0 ? 1.7 : 0.8;
      if (q > 0.15) fumo.solta(wx + E.vento.x * 0.9 + ent(-0.4, 0.4), wz + E.vento.z * 0.9 + ent(-0.4, 0.4), dt * q * pulso * mato * 0.235, 0.42); else if (F.queimado[i] > 0.9 && semente(x, z, 5) > 0.991) fumo.solta(wx, wz, dt * 0.26, 0.25);
      if (F.queimado[i] > 0.6 || (F.calor[i] > 0 && F.resta.capim[i] < 0.08 * F.carga.capim[i])) { if (!quando.has(i)) quando.set(i, U.uT.value); if (U.uT.value - quando.get(i) > 0.2) restosDaCelula(ox + x, oz + z, 0); }
    }
    if (est.chaoRico && est.fumega) for (const [i, k] of chaoRico) if (k < 0.12 && semente(i % L, Math.floor(i / L), 5) > 0.97) fumo.solta(ox + (i % L) + 0.5, oz + Math.floor(i / L) + 0.5, dt * 1.3, 0.25);
    fumo.passo(dt);
    // Poeira: o vento varre a terra; a úmida quase não solta.
    if (cfg.poeira) for (cfg.sf += dt * 1500; cfg.sf >= 1; cfg.sf--) {
      const x = f.x + ent(-9, 9), z = f.z + ent(-15, 15); const tp = E.tipoEm(x, z); if (tp !== 'terra' && !(tp === 'rocha' && rnd() < 0.3)) continue; const i = (Math.floor(z) - oz) * L + Math.floor(x) - ox, um = cfg.umidoEm ? cfg.umidoEm(x, z) : F.umidadeBase[i] ?? 0, sopro = sv(0.35, 0.75, 0.5 + 0.5 * Math.sin((x * E.vento.x + z * E.vento.z) * 0.55 - U.uT.value * 1.7 + semente(Math.floor(z / 2), 0, 2) * 2));
      // Sai em veios ao longo do vento, não em mancha.
      const lat = z * E.vento.x - x * E.vento.z, veio = sv(0.35, 0.95, 0.5 + 0.5 * Math.sin(lat * 3.1 + 1.6 * Math.sin(lat * 1.3)));
      po.solta(x, z, cfg.poeira * (0.4 + 0.6 * sopro) * veio * (1 - 0.72 * sv(0.35, 0.6, um)) * 1.7, 0.42);
    }
    po.passo(dt);
  });
  // O chão: calor, cinza e broto por célula. Vem depois da pintura do primeiro ensaio, que guardava a cor.
  const pintar = () => {
    const F = G.fogo; if (!window.VF1?.vivo || !F || !(cfg.chama || est.chaoRico)) return; const L = F.largura; V.UNIFORMES_QUEIMA.uVfAfunda.value = 6;
    const t = UC.tQueimaChao.value, Q = t.image.data; if (t.image.width !== L) return;
    for (const i of F.ativos()) {
      const A = Q[i * 4 + 3] / 255; if (!A) continue; const x = i % L, z = Math.floor(i / L), k = chaoRico.get(i) ?? 0, passou = quando.has(i) ? U.uT.value - quando.get(i) : 0;
      const q = est.chaoRico ? (est.fumega ? 0.5 * (semente(x, z, 9) > 0.8 ? 1 : 0) * (1 - sv(0, 0.1, k)) : 0) : Math.max(calor[Math.min(LC - 1, z) * LC + Math.min(LC - 1, x)], 0.9 * (1 - sv(0.5, 5, passou)));
      const cz = est.chaoRico ? 0.5 * (1 - sv(0.25, 0.7, k)) : 0.18 + 0.35 * sv(1, 6, passou); Q[i * 4] = q * A * 255; Q[i * 4 + 1] = cz * A * 255; Q[i * 4 + 2] = k * A * 255;
    }
    t.needsUpdate = true;
  };
  const depoisAntes = window.__depois; window.__depois = () => { depoisAntes(); pintar(); };
  const ligar = (chama) => { cfg.chama = chama; E.fogo.estilo = chama ? 'C' : null; V.UNIFORMES_QUEIMA.uVfBroto.value = 0; };
  const limparAntes = E.limpar.bind(E);
  Object.assign(E, { cfg, ligar, queimar, fumo, po, faixas, volume, tufos, galhos, pedacos, calor, limpar() { cfg.chama = null; cfg.poeira = 0; est.chaoRico = est.fumega = false; chaoRico.clear(); quando.clear(); semRestos(); fumo.limpa(); po.limpa(); calor.fill(0); UC.uVfRica.value.z = 0; limparAntes(); } });
})();
