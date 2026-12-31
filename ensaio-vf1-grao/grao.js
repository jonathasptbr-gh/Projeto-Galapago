// Efeitos de ENSAIO do fogo em grão (VF1d, terceira imagem), por cima do primeiro ensaio (`ensaio-vf1/efeitos.js`: o fogo
// que anda, o mato seco, as folhas ao vento e a luz do fogo). Um caminho só para cada peça:
//  - chama: uma nuvem de grumos macios com lugar no mundo (leito, línguas e soltos), desenhada de trás para a frente num
//    quadro menor, com cor e fundo; o quadro do jogo a recebe numa camada só, tapada pelo que está na frente;
//  - fumaça e halo: nuvens somadas num quadro pequeno, e uma camada só no quadro do jogo;
//  - queimada: conta no material do chão, por grão (`web/src/queima_chao.ts`), mais galho e haste finos;
//  - poeira: fios de grãos opacos rente à terra nua.
(() => {
  const G = window.__GALAPAGO__, V = G.vf1, T = V.THREE, E = window.VF1, grupo = E.grupo, est = E.estado, R = G.pipeline.renderer, alt = V.altura;
  const sv = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let s0 = 11;
  const rnd = () => { s0 = (s0 + 0x6d2b79f5) | 0; let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ent = (a, b) => a + (b - a) * rnd();
  const semente = (x, z, k) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const suave = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = sv(0, 1, x - i), g = sv(0, 1, z - j), a = (u, v) => semente(i + u, j + v, 13); return (a(0, 0) * (1 - f) + a(1, 0) * f) * (1 - g) + (a(0, 1) * (1 - f) + a(1, 1) * f) * g; };
  for (const p of ['fumaca', 'brasas', 'poeira']) E.pecas[p].nasce = () => {}; // bolas e losangos do primeiro ensaio saem

  /** O que as cenas mudam. `grao`: lado, em pixels do quadro de 720p, do pó do chão e do ponto da fumaça; `quadro`: o do ponto da chama; `miudo` e `corpo`: quantos grumos e de que tamanho; `forma(x, z)`: calor posto à mão (foco, cordão); `vida(x, z)`: quanto resta dele. */
  const cfg = { liga: false, grao: 3, ritmo: 30, miudo: 1, corpo: 1, quadro: 2, vida: null, forma: null, fumaca: 1, halo: 1, noite: false, fios: 0, seco: 1, para: false };

  // ---- o ruído: 4 canais que se repetem (nuvem, nuvem, crista, nuvem fina) ----
  const LR = 128, tRuido = (() => {
    const D = new Uint8Array(LR * LR * 4), grad = (P, s) => Array.from({ length: P * P }, (_, i) => { const a = semente(i, s, 5) * 6.2832; return [Math.cos(a), Math.sin(a)]; });
    const per = (g, P, x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = h * h * h * (h * (h * 6 - 15) + 10), d = (a, b) => { const q = g[((j + b) % P) * P + ((i + a) % P)]; return q[0] * (f - a) + q[1] * (h - b); }; return (d(0, 0) * (1 - u) + d(1, 0) * u) * (1 - v) + (d(0, 1) * (1 - u) + d(1, 1) * u) * v; };
    const camada = (P, n, s, crista) => { const gs = Array.from({ length: n }, (_, k) => grad(P << k, s + k * 3.7)), o = new Float32Array(LR * LR); let mi = 9, ma = -9;
      for (let y = 0; y < LR; y++) for (let x = 0; x < LR; x++) { let v = 0, a = 1; for (let k = 0; k < n; k++) { const q = P << k; let w = per(gs[k], q, (x / LR) * q, (y / LR) * q); if (crista) w = 0.5 - Math.abs(w); v += a * w; a *= 0.5; } o[y * LR + x] = v; mi = Math.min(mi, v); ma = Math.max(ma, v); }
      return o.map((v) => (v - mi) / (ma - mi)); };
    [camada(5, 3, 1), camada(7, 3, 5.3), camada(6, 3, 9.1, true), camada(14, 2, 4.4)].forEach((c, k) => c.forEach((v, i) => { D[i * 4 + k] = v * 255; }));
    const t = new T.DataTexture(D, LR, LR, T.RGBAFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  })();

  // ---- o calor de cada célula, amaciado no espaço e no tempo (o do ensaio anterior) ----
  const LC = 80, calor = new Float32Array(LC * LC), macio = new Float32Array(LC * LC), tCalor = new T.DataTexture(new Uint8Array(LC * LC * 4), LC, LC, T.RGBAFormat, T.UnsignedByteType); tCalor.minFilter = tCalor.magFilter = T.LinearFilter;
  const U = { tR: { value: tRuido }, tC: { value: tCalor }, uCx: { value: new T.Vector3() }, uT: { value: 0 }, uV: { value: new T.Vector2() } };
  const forcaDe = (F, i) => {
    if (!(F.calor[i] > 0)) return 0;
    const cap = F.resta.capim[i] / Math.max(0.01, F.carga.capim[i]), ra = F.carga.arbusto[i] > 0.3 ? F.resta.arbusto[i] / F.carga.arbusto[i] : 0, rv = F.carga.arvore[i] > 0 ? F.resta.arvore[i] / F.carga.arvore[i] : 0;
    return Math.max(sv(0.5, 0.85, rv), 0.9 * sv(0.5, 0.88, ra), sv(0.5, 0.92, cap)) * Math.min(1, 0.45 + 0.6 * F.calor[i]);
  };
  function aquecer(dt) {
    const F = G.fogo, [ox, oz] = F.origem, alvo = new Float32Array(LC * LC), porte = new Float32Array(LC * LC), k = 1 - Math.exp(-dt * 5), D = tCalor.image.data, W = [0.25, 0.5, 0.25];
    for (const i of F.ativos()) { const x = i % F.largura, z = Math.floor(i / F.largura); if (x < LC && z < LC) alvo[z * LC + x] = forcaDe(F, i); }
    if (cfg.forma) for (let z = 0; z < LC; z++) for (let x = 0; x < LC; x++) alvo[z * LC + x] = cfg.forma(ox + x + 0.5, oz + z + 0.5);
    for (let i = 0; i < calor.length; i++) { calor[i] += (alvo[i] - calor[i]) * k; porte[i] = F.carga.arvore[i] > 0 ? 1 : F.carga.arbusto[i] > 0.3 ? 0.7 : 0.35; }
    for (let z = 1; z < LC - 1; z++) for (let x = 1; x < LC - 1; x++) {
      let c = 0, p = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = (z + b) * LC + x + a, w = W[a + 1] * W[b + 1] * calor[j]; c += w; p += w * porte[j]; }
      const o = z * LC + x, v = c * (cfg.vida ? cfg.vida(ox + x + 0.5, oz + z + 0.5) : 1); macio[o] = v; D[o * 4] = Math.min(255, v * 1.3 * 255); D[o * 4 + 1] = c > 0.01 ? (p / c) * 255 : 90; D[o * 4 + 3] = 255;
    }
    tCalor.needsUpdate = true; U.uCx.value.set(ox, oz, 1 / LC);
  }

  // ---- o quadro pequeno: R calor, G calor x fundo, B fumaça, A fumaça x fundo ----
  const alvo = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false });
  const cenaG = new T.Scene(), camP = new T.Camera(), MARG = 16, LAD = 8;
  const quadrado = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const inst = (g, n, k, max) => g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(max * k), k).setUsage(T.DynamicDrawUsage));
  const soma = { transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor };
  const COMUM = `uniform sampler2D tR,tC; uniform vec3 uCx; uniform float uT,uConta; uniform vec2 uV;
  float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }`;
  U.uConta = { value: 0 };
  // ---- a chama: uma nuvem de grumos com lugar no mundo, de trás para a frente, num quadro próprio (cor e fundo) ----
  const alvoF = new T.WebGLRenderTarget(8, 8, { count: 2, type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true });
  const MAXG = 14000, gGrumo = quadrado(); inst(gGrumo, 'iA', 4, MAXG); inst(gGrumo, 'iB', 4, MAXG);
  const cenaF = new T.Scene(), grumos = new T.Mesh(gGrumo, new T.ShaderMaterial({ glslVersion: T.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor, uniforms: U,
    // iA: centro e raio; iB: calor, sorteio, força e o quanto é comprido.
    vertexShader: `attribute vec4 iA,iB; varying vec2 vP; varying vec4 vD;
    void main(){ vec4 m=viewMatrix*vec4(iA.xyz,1.); vP=position.xy; vD=vec4(iB.xyz,-m.z-.1); m.xy+=position.xy*iA.w*vec2(1.,iB.w); gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform sampler2D tR; uniform float uConta,uT; varying vec2 vP; varying vec4 vD; layout(location=0) out vec4 oC; layout(location=1) out vec4 oD;
    vec3 brasa(float h){ vec3 c=mix(vec3(.3,.014,.002),vec3(.86,.085,.006),smoothstep(.02,.24,h)); c=mix(c,vec3(1.,.27,.014),smoothstep(.2,.46,h)); c=mix(c,vec3(1.,.62,.075),smoothstep(.46,.74,h)); return mix(c,vec3(1.,.95,.72),smoothstep(.68,.94,h)); }
    void main(){ if(uConta>.5){ oC=vec4(1.,0.,0.,0.); oD=vec4(0.); return; } float d=1.-dot(vP,vP); if(d<=0.) discard;
      // Cada grumo é uma bola macia de beira irregular: quente no meio e em baixo, mais fria na volta, o que deixa ver um por um.
      float n=texture(tR,vP*.2+vD.y*7.+vec2(0.,uT*.12)).g-.5,a=smoothstep(.0,.95,d+n*1.1*(1.15-d))*vD.z; vec3 c=brasa(vD.x*(.74+.32*d)+n*.2-.06*vP.y); oC=vec4(c*a,a*.86); oD=vec4(vD.w*a*.86,0.,0.,a*.86); }` }));
  grumos.frustumCulled = grumos.visible = false; cenaF.add(grumos);
  const MAXF = 260, gFumo = quadrado(); inst(gFumo, 'iA', 4, MAXF); inst(gFumo, 'iB', 4, MAXF);
  const fumo = new T.Mesh(gFumo, new T.ShaderMaterial({ ...soma, uniforms: { ...U, uRumo: { value: new T.Vector2(1, 0) } },
    vertexShader: `${COMUM} uniform vec2 uRumo; attribute vec4 iA,iB; varying vec2 vP; varying vec4 vD;
    void main(){ vec2 o=position.xy,l=vec2(-uRumo.y,uRumo.x); o=uRumo*o.x*iB.w+l*o.y; vec4 m=viewMatrix*vec4(iA.xyz,1.); m.xy+=o*iA.w; vP=position.xy; vD=vec4(iB.x*9.,iA.w,iB.y,-m.z-.3); vD.x+=iB.z*.0; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `${COMUM} varying vec2 vP; varying vec4 vD;
    // O desfiado: ruído esticado no rumo do vento, que anda dentro da nuvem.
    void main(){ if(uConta>.5){ gl_FragColor=vec4(1.); return; } float d=1.-dot(vP,vP); if(d<=0.) discard; vec2 q=vP*vD.y*vec2(.2,.29)+vD.x; vec2 w=texture2D(tR,q*.6+uT*.01).rg-.5; float n=texture2D(tR,q+w*.22-vec2(uT*.03,0.)).r*.62+texture2D(tR,q*2.3-w*.3).b*.38;
      float s=smoothstep(0.,.7,d)*smoothstep(.38,.62,n+.24*d-.07)*vD.z; gl_FragColor=vec4(0.,0.,s,s*vD.w); }` }));
  fumo.frustumCulled = fumo.visible = false; cenaG.add(fumo);

  // ---- no quadro do jogo: uma malha de ladrilhos presa ao mundo, onde o quadro pequeno fica colado até o próximo passo ----
  const uC = { ...U, tG: { value: alvo.texture }, tF: { value: alvoF.textures[0] }, tD: { value: alvoF.textures[1] }, uCel: { value: new T.Vector2() }, uGr: { value: new T.Vector2() }, uO0: { value: new T.Vector3() }, uOx: { value: new T.Vector3() }, uOy: { value: new T.Vector3() }, uPersp: { value: 0 }, uR0: { value: new T.Vector3() }, uRx: { value: new T.Vector3() }, uRy: { value: new T.Vector3() }, uPl: { value: new T.Vector3() }, uVP: { value: new T.Matrix4() }, uDeg: { value: new T.Vector3() }, uLuz: { value: new T.Color() }, uSolT: { value: new T.Vector2() }, uHalo: { value: 1 }, uNoite: { value: 0 } };
  const MALHA_V = `uniform vec2 uCel; uniform vec3 uO0,uOx,uOy,uR0,uRx,uRy,uPl; uniform float uPersp; uniform mat4 uVP; varying vec3 vQ;
    void main(){ vec2 u=min(position.xy*${LAD}.,uCel)/uCel; vec3 o=uO0+u.x*uOx+u.y*uOy,d=uR0+u.x*uRx+u.y*uRy; float k=d.y<-.02?clamp((uPl.x-o.y)/d.y,uPl.y*.45,uPl.y*1.9):uPl.y*1.9; vQ=vec3(u,1.)*mix(1.,k,uPersp); gl_Position=uVP*vec4(o+d*k,1.); }`;
  const MALHA_F = `${COMUM} precision highp sampler2D; uniform sampler2D tG,tF,tD; uniform vec2 uCel,uGr,uSolT; uniform vec3 uO0,uOx,uOy,uR0,uRx,uRy,uDeg,uLuz; uniform mat4 uVP; uniform float uHalo,uNoite; varying vec3 vQ;
    float fundo(vec2 u,float k){ vec4 p=uVP*vec4(uO0+u.x*uOx+u.y*uOy+(uR0+u.x*uRx+u.y*uRy)*k,1.); return clamp(p.z/p.w*.5+.5,0.,1.); }`;
  const malha = (nome, frag, op) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(3), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(6), 1)); const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: uC, vertexShader: MALHA_V, fragmentShader: MALHA_F + frag, ...op })); m.name = `vf1:${nome}`; m.frustumCulled = false; m.visible = false; grupo.add(m); return m; };
  const chama = malha('grao-chama', `
    void main(){ vec2 u=vQ.xy/vQ.z; vec4 f=textureLod(tF,u,0.); if(f.a<.02) discard; float k=textureLod(tD,u,0.).r/f.a,a=smoothstep(.02,.7,f.a);
      gl_FragColor=vec4(f.rgb/f.a,1.); gl_FragDepth=fundo(u,k);
      #include <colorspace_fragment>
      gl_FragColor=vec4(gl_FragColor.rgb*a,a); }`, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor }); // o alfa que sobra diz ao passe final o quanto deixar cru
  const veu = malha('grao-veu', `
    void main(){ vec2 u=vQ.xy/vQ.z; ivec2 c=ivec2(floor(u*uCel)); vec2 px=1./uCel; vec4 v=textureLod(tG,u,0.); float fg=textureLod(tF,u,0.).a;
      float hl=textureLod(tF,u,3.8).r*.42+textureLod(tF,u+px*vec2(7.,4.),4.4).r*.34+textureLod(tF,u+px*vec2(-5.,-8.),5.1).r*.6; hl=max(0.,hl*hl/(hl+.09)-.035); vec2 b=textureLod(tD,u,4.6).ra;
      // Fumaça: densa e macia, com um resto de grão na beira.
      float so=h1(vec2(c)+uGr+400.),s=v.b*(.93+.14*so)+(so-.5)*.03,a=.95*smoothstep(.1,.95,s); a*=1.-.9*smoothstep(.15,.8,fg);
      vec2 ds=uSolT*3.*px; float l=clamp(.38+.55*((v.b-textureLod(tG,u+ds,0.).b)*1.5+(v.b-textureLod(tG,u+ds*3.,0.).b)*.7)+(so-.5)*.05,0.,1.);
      vec3 k=mix(vec3(.0145,.0108,.0082),vec3(.075,.059,.045),l)*mix(1.5,.8,smoothstep(.3,1.3,v.b))*mix(vec3(dot(uLuz,vec3(.3,.59,.11))),uLuz,.3);
      k+=vec3(1.,.27,.04)*min(hl,1.)*mix(.13,.24,uNoite);
      vec3 luz=vec3(1.,.36,.06)*hl*uHalo*(1.-a*.75); if(a<.01&&hl<.012) discard;
      gl_FragColor=vec4(k,1.);
      #include <colorspace_fragment>
      gl_FragColor=vec4(gl_FragColor.rgb*a+luz,a); gl_FragDepth=a>.01?fundo(u,v.a/max(v.b,1e-4)):fundo(u,b.x/max(b.y,1e-4)-.5); }`, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
  veu.renderOrder = 6; chama.renderOrder = 3;

  // ---- o passo: 12 vezes por segundo ----
  const nuvens = []; let sobraF = 0, passoFeito = -1, passoTela = -1, tFogo = 0; const grade = { x: 0, y: 0, ant: new T.Matrix4(), tem: false }, tam = new T.Vector2(), v4 = new T.Vector4();
  const quando = new Map();
  let fogos = [];
  function listar() {
    const F = G.fogo, [ox, oz] = F.origem, f = G.rig.focus; fogos = [];
    for (let z = 1; z < LC - 1; z++) for (let x = 1; x < LC - 1; x++) {
      const m = z * LC + x, q = macio[m]; if (q < 0.05) continue; const wx = ox + x, wz = oz + z; if (Math.abs(wx - f.x) > 22 || Math.abs(wz - f.z) > 22) continue;
      // Onde o calor é uma ponta (foco) ou uma crista (cordão), as raízes se juntam no meio dela: massa única, e não um anel.
      const junta = (d) => { const a = macio[m - d], b = macio[m + d], k = 0.6 * Math.min(1, Math.max(0, q - (a + b) / 2) * 3.2), g = Math.max(-0.4, Math.min(0.4, (b - a) * 0.9)); return (u) => 0.5 + (u - 0.5) * (1 - k) + g; };
      fogos.push([wx + 0.5, wz + 0.5, q, tCalor.image.data[m * 4 + 1] / 255, junta(1), junta(LC)]);
    }
  }
  /** O calor num ponto qualquer, macio: é ele, e não a célula, que diz o tamanho e a cor de cada grumo. */
  const calorEm = (x, z) => { const [ox, oz] = G.fogo.origem, a = x - ox - 0.5, b = z - oz - 0.5, i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, m = j * LC + i; return (macio[m] * (1 - f) + macio[m + 1] * f) * (1 - g) + (macio[m + LC] * (1 - f) + macio[m + LC + 1] * f) * g; };
  // Cada célula acesa tem um leito que ferve (baixo e largo), línguas (colunas redondas que sobem, afinam e se partem) e soltos.
  const X = new Float32Array(MAXG * 8), ordem = new Uint32Array(MAXG), fundos = new Float32Array(MAXG); let nG = 0;
  function grumar() {
    const M = G.rig.camera.matrixWorld.elements, vx = M[8], vy = M[9], vz = M[10], px = M[12], py = M[13], pz = M[14], T0 = tFogo, wv = U.uV.value; nG = 0;
    const poe = (x, y, z, r, h, s, a, e) => { if (r < 0.012 || a < 0.03 || nG >= MAXG) return; const o = nG * 8; X[o] = x + wv.x * (y * 0.25 + y * y * 0.12); X[o + 1] = y; X[o + 2] = z + wv.y * (y * 0.25 + y * y * 0.12); X[o + 3] = r; X[o + 4] = h; X[o + 5] = s; X[o + 6] = a; X[o + 7] = e; ordem[nG] = nG++; };
    const PV = new T.Matrix4().multiplyMatrices(camP.projectionMatrix, camP.matrixWorldInverse);
    for (const [cx, cz, q, p, jx, jz] of fogos) {
      v4.set(cx, alt(cx, cz) + 0.6, cz, 1).applyMatrix4(PV); if (v4.w <= 0.1 || Math.max(Math.abs(v4.x), Math.abs(v4.y)) > v4.w * 1.12 + 2 * camP.projectionMatrix.elements[5]) continue; // fora da vista
      const wx = cx - 0.5, wz = cz - 0.5, porte = 0.62 + 1.13 * p, H = cfg.miudo, s = (i, k) => semente(wx + i * 0.137, wz + i * 0.071, k);
      const respira = 0.45 + 0.9 * sv(0.25, 0.75, suave(cx * 0.31 + T0 * 0.22, cz * 0.31 - T0 * 0.17));
      const NL = Math.round(28 * H), NT = 4, NK = Math.round(28 * H), NS = 6;
      for (let i = 0; i < NL; i++) { const v = 0.6 + 0.6 * s(i, 1), u = T0 / v + s(i, 2), g = Math.floor(u), t = u - g, a1 = s(i, g + 3), a2 = s(i, g + 31), w = Math.sin(3.14 * Math.sqrt(t)), gx = wx + jx(a1 * 1.24 - 0.12), gz = wz + jz(a2 * 1.24 - 0.12), qs = sv(0.15, 0.64, calorEm(gx, gz)); if (s(i, 8) > qs * 1.7) continue; poe(gx, 0.06 + (0.12 + 0.42 * porte * respira * qs) * t * (0.5 + s(i, g + 7)), gz, (0.11 + 0.08 * s(i, 5)) * w * (0.5 + 0.5 * qs) * cfg.corpo, (0.24 + 0.86 * qs) * (1 - 0.35 * t) * (0.86 + 0.2 * s(i, 6)), s(i, g + 9), 0.75, 1.25); }
      for (let j = 0; j < NT; j++) {
        const lx = wx + jx(s(j, 41)), lz = wz + jz(s(j, 42)), qs = sv(0.15, 0.64, calorEm(lx, lz)); if (s(j, 46) > qs * 1.25 + 0.05) continue;
        const pulso = suave(lx * 1.7 + T0 * 1.25, lz * 1.7 + j * 9.1), alto = porte * respira * (0.4 + 2.7 * pulso * pulso) * (0.25 + 0.8 * qs), v = 0.5 + 0.45 * alto, R0 = (0.19 + 0.1 * s(j, 43)) * (0.6 + 0.4 * qs);
        for (let k = 0; k < NK; k++) {
          const i = 100 + j * 40 + k, u = T0 / v + (k + s(i, 1)) / NK, g = Math.floor(u), t = u - g, an = 6.283 * s(i, g + 3), ra = Math.sqrt(s(i, g + 5)), y = alto * t * (0.85 + 0.3 * s(i, 4)), R = R0 * (1.05 - 0.8 * t), tn = T0 - t * v; // o vaivém nasce na raiz e sobe com o grumo: a coluna serpenteia
          const dx = Math.cos(an) * ra * R, dz = Math.sin(an) * ra * R, bx = Math.sin(tn * 3.3 + s(j, 44) * 6.28) * 0.2 * t, bz = Math.cos(tn * 2.7 + s(j, 45) * 6.28) * 0.2 * t, rasga = 1 - sv(0.45, 1, t) * 1.5 * s(i, g + 8);
          // Frio na volta da coluna vista daqui (e não na frente dela): o miolo aparece claro de qualquer lado.
          const pr = dx * vx + dz * vz, vol = Math.hypot(dx - pr * vx, pr * vy, dz - pr * vz) / R0;
          poe(lx + dx + bx, 0.05 + y, lz + dz + bz, (0.12 + 0.055 * s(i, 6)) * Math.pow(1 - t, 0.6) * sv(-0.1, 0.12, t) * rasga * (0.7 + 0.3 * qs) * cfg.corpo, (0.36 + 0.98 * qs) * (1 - 0.7 * Math.pow(t, 1.25)) * (1 - 0.55 * vol) + 0.12 * (s(i, 7) - 0.5), s(i, g + 9), 0.8 - 0.1 * t, 1.5 + 0.6 * t);
        }
      }
      for (let k = 0; k < NS; k++) { const i = 300 + k, v = 0.7 + 0.6 * s(i, 1), u = T0 / v + s(i, 2), g = Math.floor(u), t = u - g, a1 = s(i, g + 3); const qs = sv(0.1, 0.62, q); if (a1 > 0.12 + 0.4 * qs) continue; const y = porte * respira * (0.35 + 0.35 * s(i, g + 4)) * (0.6 + 1.7 * t), ox = jx(s(i, g + 5)), oz = jz(s(i, g + 6)); for (let c = 0; c < 3; c++) poe(wx + ox + (s(i + c, g + 11) - 0.5) * 0.12 + 0.1 * Math.sin(T0 * 5 + i), 0.1 + y + (s(i + c, g + 12) - 0.5) * 0.16, wz + oz + (s(i + c, g + 13) - 0.5) * 0.12, (0.045 + 0.05 * s(i + c, g + 14)) * (1 - t) * cfg.corpo, 0.5 - 0.36 * t, s(i + c, g + 9), 0.95, 1.2); }
    }
    for (let i = 0; i < nG; i++) { const o = i * 8, x = X[o], z = X[o + 2]; X[o + 1] += alt(x, z); fundos[i] = (x - px) * vx + (X[o + 1] - py) * vy + (z - pz) * vz; }
    const vis = ordem.subarray(0, nG).sort((a, b) => fundos[a] - fundos[b]), A = gGrumo.attributes.iA, B = gGrumo.attributes.iB;
    for (let i = 0; i < nG; i++) { const o = vis[i] * 8; A.array.set(X.subarray(o, o + 4), i * 4); B.array.set(X.subarray(o + 4, o + 8), i * 4); }
    gGrumo.instanceCount = nG; A.needsUpdate = B.needsUpdate = true; grumos.visible = nG > 0;
  }
  function solta(x, z, forca, o = {}) { if (nuvens.length < MAXF) nuvens.push({ x, z, y: alt(x, z) + ent(0.35, 0.8), t: 0, vida: ent(3.2, 5), r0: ent(0.3, 0.45), r1: ent(0.95, 1.6), a: forca, s: rnd(), vx: E.vento.x * ent(1.0, 1.7), vz: E.vento.z * ent(1.0, 1.7), vy: ent(0.7, 1.15), es: ent(1.3, 1.9), ...o }); }
  function fumegar(dt) {
    const F = G.fogo, [ox, oz] = F.origem;
    if (cfg.fumaca && fogos.length) { const total = fogos.reduce((s, c) => s + c[2] * (0.6 + c[3]), 0); for (sobraF += dt * Math.min(46, 5 + total * 0.9) * Math.min(1, total * 1.6) * cfg.fumaca; sobraF >= 1; sobraF--) { let k = rnd() * total, i = 0; while (i < fogos.length - 1 && (k -= fogos[i][2] * (0.6 + fogos[i][3])) > 0) i++; const [x, z, q, p] = fogos[i], pulso = suave(x * 0.4 + tFogo * 0.35, z * 0.4); if (pulso > 0.34) solta(x + ent(-0.5, 0.5), z + ent(-0.5, 0.5), (0.55 + 0.5 * p) * (0.5 + 0.5 * q) * sv(0.3, 0.65, pulso), { r1: ent(0.9, 1.45) * (0.85 + 0.4 * p) }); } }
    if (est.fumega) for (const [i, k] of chaoRico) { const x = i % F.largura, z = Math.floor(i / F.largura); if (k < 0.12 && semente(x, z, 5) > 0.985 && rnd() < dt * 5) solta(ox + x + 0.5 + ent(-0.12, 0.12), oz + z + 0.5 + ent(-0.12, 0.12), 0.5, { y: alt(ox + x, oz + z) + 0.1, r0: 0.1, r1: ent(0.4, 0.65), vy: 0.5, vida: ent(2, 3.2) }); }
    let n = 0; const A = gFumo.attributes.iA, B = gFumo.attributes.iB;
    for (let i = nuvens.length - 1; i >= 0; i--) { const p = nuvens[i]; p.t += dt; if (p.t >= p.vida) { nuvens.splice(i, 1); continue; } p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy *= Math.exp(-0.25 * dt); }
    for (const p of nuvens) { const u = p.t / p.vida, r = p.r0 + (p.r1 - p.r0) * (1 - (1 - u) * (1 - u)); p.r = r; A.setXYZW(n, p.x, p.y, p.z, r); B.setXYZW(n++, p.s, p.a * Math.min(1, u / 0.1) * (1 - sv(0.4, 1, u)) * 1.15, u, p.es); }
    gFumo.instanceCount = n; A.needsUpdate = B.needsUpdate = true; fumo.visible = n > 0;
  }
  /** Refaz o quadro pequeno pela câmera de agora. A grade dos grãos anda com o chão do fogo, não com a tela. */
  function pintarQuadro() {
    const cam = G.rig.camera; cam.updateMatrixWorld(); R.getDrawingBufferSize(tam); const W = tam.x, H = tam.y, g = cfg.grao, nx = Math.ceil((W / g + 2 * MARG) / LAD) * LAD, ny = Math.ceil((H / g + 2 * MARG) / LAD) * LAD;
    if (alvo.width !== nx || alvo.height !== ny) { alvo.setSize(nx, ny); alvoF.setSize(Math.round(nx * g / cfg.quadro), Math.round(ny * g / cfg.quadro)); for (const m of [chama, veu]) { const a = nx / LAD, b = ny / LAD, p = new Float32Array((a + 1) * (b + 1) * 3); for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) p.set([i, j, 0], (j * (a + 1) + i) * 3); m.geometry.dispose(); m.geometry.setAttribute('position', new T.BufferAttribute(p, 3)); m.geometry.setIndex(new T.BufferAttribute(new Uint16Array(a * b * 6), 1).setUsage(T.DynamicDrawUsage)); } }
    let cx = 0, cz = 0, s = 0; for (const [x, z, q] of fogos) { cx += x * q; cz += z * q; s += q; } if (!s) for (const p of nuvens) { cx += p.x; cz += p.z; s++; } if (!s) { cx = G.rig.focus.x; cz = G.rig.focus.z; s = 1; } cx /= s; cz /= s; const cy = alt(cx, cz) + 0.3;
    const vp = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), tela = (M) => { v4.set(cx, cy, cz, 1).applyMatrix4(M); return [(v4.x / v4.w * 0.5 + 0.5) * W, (0.5 - v4.y / v4.w * 0.5) * H]; };
    if (grade.tem) { const a = tela(grade.ant), b = tela(vp); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < W) { grade.x += b[0] - a[0]; grade.y += b[1] - a[1]; } } grade.ant.copy(vp); grade.tem = true;
    const fx = Math.round(((grade.x % g) + g) % g), fy = Math.round(((grade.y % g) + g) % g), x0 = -MARG * g + fx, y0 = -MARG * g + fy;
    // A câmera do jogo traz a própria matriz: aqui ela só ganha o recorte (margem e fração de grão).
    const sx = W / (nx * g), sy = H / (ny * g); camP.projectionMatrix.set(sx, 0, 0, sx - 1 - (2 * x0) / (nx * g), 0, sy, 0, 1 - sy + (2 * y0) / (ny * g), 0, 0, 1, 0, 0, 0, 0, 1).multiply(cam.projectionMatrix); camP.projectionMatrixInverse.copy(camP.projectionMatrix).invert();
    camP.matrixAutoUpdate = false; camP.matrix.copy(cam.matrixWorld); camP.matrixWorld.copy(cam.matrixWorld); camP.matrixWorldInverse.copy(cam.matrixWorldInverse); camP.matrixWorldNeedsUpdate = false;
    uC.uCel.value.set(nx, ny); uC.uGr.value.set(-Math.round((grade.x - fx) / g), Math.round((grade.y - fy) / g)); 
    // O raio de cada canto (origem + direção x fundo): serve à câmera de longe, sem perspectiva, e à de perto.
    const raio = (x, y) => { const p = [-0.5, 0.5].map((z) => new T.Vector3(x, y, z).applyMatrix4(camP.projectionMatrixInverse)), M = cam.matrixWorld, k = p.map((q) => -q.z), w = p.map((q) => q.applyMatrix4(M)), d = w[1].clone().sub(w[0]).divideScalar(k[1] - k[0]); return [w[0].addScaledVector(d, -k[0]), d]; };
    const r0 = raio(-1, -1), rx = raio(1, -1), ry = raio(-1, 1); uC.uO0.value.copy(r0[0]); uC.uOx.value.copy(rx[0]).sub(r0[0]); uC.uOy.value.copy(ry[0]).sub(r0[0]); uC.uR0.value.copy(r0[1]); uC.uRx.value.copy(rx[1]).sub(r0[1]); uC.uRy.value.copy(ry[1]).sub(r0[1]); uC.uPersp.value = cam.projectionMatrix.elements[11] < 0 ? 1 : 0;
    const dist = -new T.Vector3(cx, cy, cz).applyMatrix4(cam.matrixWorldInverse).z; uC.uPl.value.set(cy, dist, 0);
    const rv = new T.Vector3(E.vento.x, 0.35, E.vento.z).transformDirection(cam.matrixWorldInverse); fumo.material.uniforms.uRumo.value.set(rv.x, rv.y).normalize(); const S = new T.Vector3().copy(V.ceu.luminaresAgua.sol).transformDirection(cam.matrixWorldInverse); uC.uSolT.value.set(S.x, S.y).normalize();
    // Os ladrilhos: só onde há labareda (recorte) e onde há halo ou fumaça (camada).
    const a = nx / LAD, b = ny / LAD, mC = new Uint8Array(a * b), mV = new Uint8Array(a * b), PV = new T.Matrix4().multiplyMatrices(camP.projectionMatrix, camP.matrixWorldInverse), esc = (camP.projectionMatrix.elements[5] * ny) / 2 / LAD;
    const marca = (M, x, y, z, rx, r0, r1) => { v4.set(x, y, z, 1).applyMatrix4(PV); if (v4.w <= 0.1) return; const e = esc / v4.w, i = ((v4.x / v4.w) * 0.5 + 0.5) * a, j = ((v4.y / v4.w) * 0.5 + 0.5) * b; for (let q = Math.max(0, Math.floor(j - r0 * e)); q <= Math.min(b - 1, Math.floor(j + r1 * e)); q++) for (let p = Math.max(0, Math.floor(i - rx * e)); p <= Math.min(a - 1, Math.floor(i + rx * e)); p++) M[q * a + p] = 1; };
    grumar(); for (let i = 0; i < nG; i++) { const o = i * 8, r = X[o + 3] * 1.4; marca(mC, X[o], X[o + 1], X[o + 2], r, r, r); }
    if (cfg.halo) for (const [x, z, q, p] of fogos) { const y = alt(x, z), al = (0.55 + 1.5 * p) * (0.35 + 0.65 * Math.min(1, q * 1.6)); marca(mV, x, y, z, 1.6, 1.4, al + 0.8); }
    const ru = fumo.material.uniforms.uRumo.value, ax = Math.abs(ru.x), ay = Math.abs(ru.y); // a nuvem é esticada no rumo do vento: a caixa é a da elipse
    for (const p of nuvens) if (p.a > 0.05) { const rh = p.r * Math.hypot(ax * p.es, ay), rv = p.r * Math.hypot(ay * p.es, ax); marca(mV, p.x, p.y, p.z, rh * 0.94, rv * 0.94, rv * 0.94); }
    for (const [m, M] of [[chama, mC], [veu, mV]]) { const X = m.geometry.index.array; let c = 0; for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) if (M[j * a + i]) { const k = j * (a + 1) + i; X[c++] = k; X[c++] = k + 1; X[c++] = k + a + 1; X[c++] = k + 1; X[c++] = k + a + 2; X[c++] = k + a + 1; } m.geometry.setDrawRange(0, c); m.geometry.index.needsUpdate = true; m.visible = c > 0; }
    const antes = R.getRenderTarget(), limpa = R.autoClear, cor = R.getClearColor(new T.Color()), al = R.getClearAlpha(), sm = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.setClearColor(0, 0); R.autoClear = true; R.setRenderTarget(alvo); R.render(cenaG, camP); R.setRenderTarget(alvoF); R.render(cenaF, camP); R.setRenderTarget(antes); R.autoClear = limpa; R.setClearColor(cor, al); R.shadowMap.autoUpdate = sm;
  }

  // ---- a poeira: fios de grãos opacos, rente à terra nua e seca ----
  const MAXP = 2600, gPo = quadrado(); inst(gPo, 'iA', 4, MAXP);
  const uPo = { uPx: { value: new T.Vector2() }, uCor: { value: new T.Color() } };
  const po = new T.Mesh(gPo, new T.ShaderMaterial({ uniforms: uPo, vertexShader: 'attribute vec4 iA; uniform vec2 uPx; varying float vT; void main(){ vT=iA.w; vec4 p=projectionMatrix*viewMatrix*vec4(iA.xyz,1.); p.xy+=position.xy*uPx*p.w; gl_Position=p; }', fragmentShader: `uniform vec3 uCor; varying float vT; void main(){ gl_FragColor=vec4(uCor*vT,1.);
      #include <colorspace_fragment>
    }` })); po.name = 'vf1:poeira-fio'; po.frustumCulled = false; po.visible = false; grupo.add(po);
  const fios = [], solo = new Map(); let sobraP = 0;
  const terraNua = (x, z) => { const i = Math.floor(x * 3), j = Math.floor(z * 3), k = i * 65536 + j; let v = solo.get(k); if (v === undefined) { const a = V.amostraChaoVento((i + 0.5) / 3, (j + 0.5) / 3); v = a && !a.agua && a.rocha < 0.5 && G.gramaEm((i + 0.5) / 3, (j + 0.5) / 3) < 0.72 ? 1 : 0; solo.set(k, v); } return v; };
  function empoeirar(dt) {
    const f = G.rig.focus, v = E.vento; let n = 0; empoeirar.t = (empoeirar.t ?? 0) + dt;
    if (cfg.fios) for (sobraP += dt * 4200 * cfg.fios * cfg.seco; sobraP >= 1; sobraP--) { const x = f.x + ent(-12, 12), z = f.z + ent(-9, 9); if (fios.length < 40 && fios.filter((q) => Math.hypot(q.x - x, q.z - z) < 1.1).length < 3 && terraNua(x, z) && terraNua(x + v.x * 0.5, z + v.z * 0.5) && suave(x * 1.4 + empoeirar.t * 0.9, z * 1.4) > 0.45) fios.push({ x, z, t: 0, vida: ent(1, 1.8), v: ent(0.7, 1.5), c: ent(0.7, 1.5), s: rnd() * 99, n: Math.round(ent(38, 70)), y: ent(0.03, 0.1), cor: ent(0.85, 1.2) }); }
    const A = gPo.attributes.iA;
    for (let i = fios.length - 1; i >= 0; i--) { const p = fios[i]; p.t += dt; if (p.t > p.vida) { fios.splice(i, 1); continue; } p.x += v.x * p.v * dt; p.z += v.z * p.v * dt; const u = p.t / p.vida, forca = 1.15 * sv(0, 0.2, u) * (1 - sv(0.6, 1, u));
      for (let k = 0; k < p.n && n < MAXP; k++) { const h = semente(k, p.s, 1), h2 = semente(k, p.s, 2); if (h2 > forca * (1 - 0.6 * (k / p.n))) continue; const s = -(k + h) / p.n * p.c, l = 0.07 * Math.sin(s * 5 + p.s + p.t * 2.2) + 0.035 * Math.sin(s * 13 + p.s * 3) + (h - 0.5) * 0.035 * (1 + (2 * k) / p.n), x = p.x + v.x * s - v.z * l, z = p.z + v.z * s + v.x * l; if (!terraNua(x, z)) continue; A.setXYZW(n++, x, alt(x, z) + p.y + 0.05 * h2, z, p.cor * (0.85 + 0.35 * h)); } }
    gPo.instanceCount = n; A.needsUpdate = true; po.visible = n > 0; R.getDrawingBufferSize(tam); uPo.uPx.value.set((cfg.grao - 1) / tam.x, (cfg.grao - 1) / tam.y); uPo.uCor.value.setRGB(0.8, 0.65, 0.46).multiply(V.ceu.luzCena);
  }

  // ---- o que resta no chão: hastes e galhos finos, opacos ----
  const geoDe = (p) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
  const geoTufo = (() => { const p = []; for (const [a, i, h, l] of [[0.2, 0.35, 1, 0.04], [2.3, 0.6, 0.7, 0.035], [4.4, 0.3, 0.55, 0.04]]) { const c = Math.cos(a), s = Math.sin(a), x = c * 0.12, z = s * 0.12; p.push(x - s * l, 0, z + c * l, x + s * l, 0, z - c * l, x + c * i * h, h, z + s * i * h); } return geoDe(p); })();
  const geoGalho = (() => { // Vara torta e fina de 3 trechos e 3 lados, com um ramo: 24 triângulos.
    const p = [], tubo = (a, b, r0, r1) => { const d = new T.Vector3().subVectors(b, a).normalize(), u = new T.Vector3(0, 1, 0).cross(d).normalize(), w = new T.Vector3().crossVectors(d, u), v = (o, r, k) => o.clone().addScaledVector(u, Math.cos(k * 2.094) * r).addScaledVector(w, Math.sin(k * 2.094) * r).toArray(); for (let k = 0; k < 3; k++) p.push(...v(a, r0, k), ...v(a, r0, k + 1), ...v(b, r1, k), ...v(a, r0, k + 1), ...v(b, r1, k + 1), ...v(b, r1, k)); };
    const n = [[-0.5, 0.02, 0], [-0.15, 0.06, 0.07], [0.2, 0.03, -0.03], [0.52, 0.07, 0.08]].map((q) => new T.Vector3(...q)); tubo(n[0], n[1], 0.021, 0.018); tubo(n[1], n[2], 0.018, 0.013); tubo(n[2], n[3], 0.013, 0.005); tubo(n[1], new T.Vector3(0.12, 0.15, 0.28), 0.011, 0.004); return geoDe(p); })();
  const m4 = new T.Matrix4(), q4 = new T.Quaternion(), e3 = new T.Euler(), v3 = new T.Vector3(), z3 = new T.Vector3(), cor = new T.Color();
  class Restos {
    constructor(nome, geo, max) { this.m = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide }), max); this.max = max; this.m.name = `vf1:${nome}`; this.m.frustumCulled = false; this.m.count = 0; this.m.setColorAt(0, cor); this.m.receiveShadow = true; grupo.add(this.m); }
    poe(x, z, ry, rz, sx, sy, sz, c) { const n = this.m.count; if (n >= this.max) return; m4.compose(v3.set(x, alt(x, z), z), q4.setFromEuler(e3.set(0, ry, rz)), z3.set(sx, sy, sz)); this.m.setMatrixAt(n, m4); this.m.setColorAt(n, cor.setRGB(...c)); this.m.count = n + 1; this.m.instanceMatrix.needsUpdate = this.m.instanceColor.needsUpdate = true; }
  }
  const tufos = new Restos('restos-haste', geoTufo, 900), galhos = new Restos('restos-galho', geoGalho, 220), postas = new Set();
  function restosDaCelula(x, z, k) {
    const id = `${x},${z}`; if (postas.has(id)) return; postas.add(id); const h = (n) => semente(x, z, n), F = G.fogo, i = (z - F.origem[1]) * F.largura + (x - F.origem[0]);
    const n = Math.round(4 * sv(0.35, 0.8, suave(x * 0.45, z * 0.45)) * (1 - 0.75 * k));
    for (let j = 0; j < n; j++) { const t = h(j * 5 + 3), c = 0.012 + 0.03 * t * t; tufos.poe(x + h(j * 5 + 1), z + h(j * 5 + 2), t * 6.28, 0, 0.12 + 0.1 * t, 0.07 + 0.15 * h(j * 5 + 4), 0.12 + 0.1 * t, [c, c, c * 0.9]); }
    const mato = F.carga.arvore[i] > 0 ? 2 : F.carga.arbusto[i] > 0.3 ? 2 : h(91) > 0.86 ? 1 : 0;
    for (let j = 0; j < mato; j++) { const s = 0.4 + 0.7 * h(j + 60), c = h(j + 65) > 0.75 ? 0.1 : 0.014; galhos.poe(x + h(j + 40), z + h(j + 50), h(j + 70) * 6.28, (h(j + 80) - 0.5) * 0.25, s, s * 0.8, s * 0.8, [c + 0.006, c + 0.006, c + 0.005]); }
  }
  function semRestos() { postas.clear(); tufos.m.count = galhos.m.count = 0; }

  // ---- queimada posta à mão, numa idade ----
  const chaoRico = new Map();
  /** `idade(x, z)`: 0 acabou de queimar … 1 verde; `dentro(x, z)`: o que queimou. A variação é larga e macia, nunca por célula. */
  function queimar(idade, dentro) {
    semRestos(); chaoRico.clear(); nuvens.length = 0; const F = G.fogo, [ox, oz] = F.origem, L = F.largura, f = G.rig.focus; E.apagar();
    for (let z = Math.floor(f.z - 12); z < f.z + 12; z++) for (let x = Math.floor(f.x - 18); x < f.x + 18; x++) {
      const i = (z - oz) * L + (x - ox); if (x < ox || z < oz || x >= ox + L || !dentro(x + 0.5, z + 0.5) || F.umidadeBase[i] > 0.6 || !(F.carga.capim[i] > 0 || F.carga.arbusto[i] > 0 || F.carga.arvore[i] > 0)) continue;
      const k = idade(x + 0.5, z + 0.5), r = k + (suave(x * 0.42, z * 0.42) - 0.5) * 0.4 * (k > 0.05 ? 1 : 0);
      F.resta.capim[i] = F.carga.capim[i] * sv(0.22, 1.02, r); F.resta.arbusto[i] = F.carga.arbusto[i] * sv(0.55, 1.05, r); F.resta.arvore[i] = F.carga.arvore[i] * sv(0.92, 1, k); F.queimado[i] = 1; F._ativos.add(i);
      chaoRico.set(i, k); if (k < 0.75) restosDaCelula(x, z, sv(0.2, 0.9, k));
    }
    F.versao++; V.fogoView.floraMudou(); est.chaoRico = true; V.UNIFORMES_QUEIMA.uVfBroto.value = idade(f.x, f.z) > 0.15 ? 1 : 0; return chaoRico.size;
  }

  // ---- por quadro ----
  const UC = V.UNIFORMES_QUEIMA_CHAO; let resto = 0;
  est.passos.push((dt) => {
    E.chamaA.visible = E.chamaB.visible = false; const F = G.fogo; U.uV.value.set(E.vento.x, E.vento.z).multiplyScalar(0.62); empoeirar(dt); po.visible &&= !!cfg.fios;
    if (!F || !(cfg.liga || est.chaoRico)) { chama.visible = veu.visible = false; return; }
    UC.uVfRica.value.set(E.vento.x, E.vento.z, 1).normalize(); UC.uVfRica.value.z = 1;
    // O grão do chão tem o tamanho do da chama no foco da câmera, em degraus: não escorrega enquanto a câmera anda.
    R.getDrawingBufferSize(tam); const cam = G.rig.camera, px = (2 * (cam.projectionMatrix.elements[11] < 0 ? cam.position.distanceTo(G.rig.focus) : 1)) / (cam.projectionMatrix.elements[5] * tam.y); UC.uVfGrao.value = 2 ** (Math.round(Math.log2(px * cfg.grao) * 2) / 2);
    resto += dt; const P = 1 / cfg.ritmo; let andou = false; while (resto >= P - 1e-6) { resto -= P; tFogo += P; andou = true; aquecer(P); listar(); fumegar(P); passoFeito++; }
    U.uT.value = tFogo; const [ox, oz] = F.origem, L = F.largura;
    if (cfg.liga && andou) for (const i of F.ativos()) if (F.queimado[i] > 0.6 || (F.calor[i] > 0 && F.resta.capim[i] < 0.08 * F.carga.capim[i])) { if (!quando.has(i)) quando.set(i, tFogo); if (tFogo - quando.get(i) > 0.2) restosDaCelula(ox + (i % L), oz + Math.floor(i / L), 0); }
    uC.uHalo.value = cfg.halo * (cfg.noite ? 0.5 : 0.26); uC.uNoite.value = cfg.noite ? 1 : 0; uC.uLuz.value.copy(V.ceu.luzCena);
    if (window.__desenha !== false && passoTela !== passoFeito && passoFeito >= 0) { passoTela = passoFeito; pintarQuadro(); }
    cam.updateMatrixWorld(); uC.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  });
  // O chão: calor, cinza e idade por célula, depois da pintura do primeiro ensaio.
  const pintar = () => {
    const F = G.fogo; if (!window.VF1?.vivo || !F || !(cfg.liga || est.chaoRico)) return; const L = F.largura; V.UNIFORMES_QUEIMA.uVfAfunda.value = 6;
    const t = UC.tQueimaChao.value, Q = t.image.data; if (t.image.width !== L) return;
    for (const i of F.ativos()) {
      const A = Q[i * 4 + 3] / 255; if (!A) continue; const x = i % L, z = Math.floor(i / L), k = chaoRico.get(i) ?? 0, passou = quando.has(i) ? tFogo - quando.get(i) : 0;
      const q = est.chaoRico ? (est.fumega ? 0.8 * (1 - sv(0, 0.1, k)) : 0) : 1 - 0.6 * sv(0.5, 6, passou), cz = est.chaoRico ? 0.52 : 0.12 + 0.32 * sv(1, 6, passou); Q[i * 4] = q * A * 255; Q[i * 4 + 1] = cz * A * 255; Q[i * 4 + 2] = k * A * 255;
    }
    t.needsUpdate = true;
  };
  const depoisAntes = window.__depois; window.__depois = () => { depoisAntes(); pintar(); };
  const ligar = () => { cfg.liga = true; E.fogo.estilo = 'C'; V.UNIFORMES_QUEIMA.uVfBroto.value = 0; };
  /** Segura a regra do fogo do jogo (o foco não anda). */
  const parar = (sim) => { const F = G.fogo; cfg.para = sim; if (sim && !F._passoVf) { F._passoVf = F.passo; F.passo = () => {}; } else if (!sim && F._passoVf) { F.passo = F._passoVf; delete F._passoVf; } };
  /** A conta: chamadas e triângulos, telas cheias somadas e recortadas, e o quadro pequeno (em telas dele e em telas cheias). */
  const conta = () => {
    const c = window.VF1conta(); const it = (n) => c.itens.find((i) => i.nome === `vf1:${n}`) ?? { camadas: 0, tela: 0, tri: 0 };
    const soma = (al) => { const N = al.width * al.height, b = new Uint16Array(N * 4); R.readRenderTargetPixels(al, 0, 0, al.width, al.height, b); let s = 0; for (let i = 0; i < b.length; i += 4) s += T.DataUtils.fromHalfFloat(b[i]); return +(s / (tam.x * tam.y)).toFixed(3); };
    U.uConta.value = 1; pintarQuadro(); const cf = grumos.visible ? soma(alvoF) : 0, cs = fumo.visible ? soma(alvo) : 0; U.uConta.value = 0; const t0 = performance.now(); grumar(); const ms = performance.now() - t0; pintarQuadro();
    const vf = c.itens.filter((i) => i.nome.startsWith('vf1')); return { chamadas: vf.length + (grumos.visible ? 1 : 0) + (fumo.visible ? 1 : 0), tri: vf.reduce((q, i) => q + i.tri, 0) + 2 * ((grumos.visible ? nG : 0) + (fumo.visible ? gFumo.instanceCount : 0)), veu: it('grao-veu').camadas, chama: it('grao-chama').camadas, grumos: nG, quadroChama: `${alvoF.width}x${alvoF.height}`, grumosEmTelas: cf, fumacaEmTelas: cs, msGrumos: +ms.toFixed(1), itens: vf.map((i) => `${i.nome.slice(4)} ${Math.round(i.tri)}`).join('; ') };
  };
  const limparAntes = E.limpar.bind(E);
  Object.assign(E, { cfg, ligar, parar, queimar, contaGrao: conta, calor, macio, fios, nuvens, chama, veu, alvo, uC, U, limpar() { parar(false); cfg.liga = false; cfg.fios = 0; cfg.vida = cfg.forma = null; est.chaoRico = est.fumega = false; chaoRico.clear(); quando.clear(); semRestos(); nuvens.length = fios.length = 0; calor.fill(0); UC.uVfRica.value.z = 0; limparAntes(); } });
})();
