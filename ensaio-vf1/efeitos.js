// Efeitos de ENSAIO do vento e do fogo (VF1), postos por cima do jogo aberto (`window.VF1`). Só desenho: a regra
// de jogo (vento local, incêndio que segue, corte, queda) não está aqui. Relógio e sorteio próprios: a mesma
// chamada dá a mesma imagem.
(() => {
  const G = window.__GALAPAGO__, V = G.vf1, T = V.THREE;
  const grupo = new T.Group(); grupo.name = 'vf1'; G.scene.add(grupo);
  let s0 = 7;
  const rnd = () => { s0 = (s0 + 0x6d2b79f5) | 0; let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ent = (a, b) => a + (b - a) * rnd(), sv = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const alt = (x, z) => V.altura(x, z);

  // ---- peças low poly opacas: uma chamada por forma ----
  const m4 = new T.Matrix4(), q4 = new T.Quaternion(), e3 = new T.Euler(), v3 = new T.Vector3(), esc3 = new T.Vector3(), cor3 = new T.Color();
  class Pecas {
    constructor(nome, geo, max, mat) {
      this.l = []; this.max = max;
      this.m = new T.InstancedMesh(geo, mat ?? new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide }), max);
      this.m.name = `vf1:${nome}`; this.m.frustumCulled = false; this.m.setColorAt(0, cor3.set(1, 1, 1)); this.m.count = 0; grupo.add(this.m);
    }
    nasce(p) { if (this.l.length < this.max) this.l.push({ t: 0, rx: ent(0, 6), ry: ent(0, 6), rz: ent(0, 6), gx: ent(-6, 6), gy: ent(-4, 4), sx: 1, sy: 1, sz: 1, fase: ent(0, 6), ...p }); }
    passo(dt, regra) {
      this.l = this.l.filter((p) => { p.t += dt; if (p.t >= 0) regra(p, dt); return p.t < p.vida; });
      let n = 0;
      for (const p of this.l) {
        if (p.t < 0) continue;
        const u = p.t / p.vida, s = p.s * (p.some === false ? 1 : Math.min(1, u * 12) * (1 - sv(0.85, 1, u)));
        m4.compose(v3.set(p.x, p.y, p.z), q4.setFromEuler(e3.set(p.rx, p.ry, p.rz)), esc3.set(s * p.sx, s * p.sy, s * p.sz));
        this.m.setMatrixAt(n, m4); this.m.setColorAt(n++, cor3.setRGB(...p.cor));
      }
      this.m.count = n; this.m.visible = n > 0;
      this.m.instanceMatrix.needsUpdate = this.m.instanceColor.needsUpdate = true;
    }
  }
  const geoDe = (p, idx) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  /** Folha dobrada no meio (2 triângulos) e lâmina de capim (1). */
  const geoFolha = geoDe([-0.5, 0, 0, 0, 0.12, 0.26, 0.5, 0, 0, 0, 0.12, -0.26], [0, 1, 2, 0, 2, 3]);
  const geoLamina = geoDe([-0.5, 0, 0.06, -0.5, 0, -0.06, 0.5, 0.08, 0], [0, 1, 2]);
  const folhas = new Pecas('folhas', geoFolha, 320), laminas = new Pecas('laminas', geoLamina, 420), pedras = new Pecas('pedras', new T.IcosahedronGeometry(1, 0), 90);
  const gotas = new Pecas('gotas', new T.OctahedronGeometry(1, 0), 320, new T.MeshLambertMaterial({ flatShading: true, emissive: 0x4a6878 }));
  const brasas = new Pecas('brasas', new T.OctahedronGeometry(1, 0), 200, new T.MeshBasicMaterial());

  // ---- nuvenzinhas translúcidas (poeira, borrifo, fumaça): um quadrado virado para a câmera, uma chamada ----
  const RUIDO = `float vh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(vh(i),vh(i+vec2(1,0)),f.x),mix(vh(i+vec2(0,1)),vh(i+vec2(1,1)),f.x),f.y);}`;
  class Nuvens {
    constructor(nome, max, ordem) {
      this.l = []; this.max = max;
      const g = new T.InstancedBufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      for (const [n, k] of [['iPos', 3], ['iDado', 4], ['iCor', 3], ['iBrilho', 1], ['iEstica', 1]]) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(max * k), k).setUsage(T.DynamicDrawUsage));
      this.g = g;
      this.mat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { uLuz: { value: new T.Color(1, 1, 1) }, uSol: { value: new T.Vector3(0.4, 0.7, 0.5) }, uRumo: { value: new T.Vector2(1, 0) } },
        vertexShader: `attribute vec3 iPos; attribute vec4 iDado; attribute vec3 iCor; attribute float iBrilho,iEstica; uniform vec2 uRumo; varying vec2 vC; varying vec4 vD; varying vec3 vK; varying float vB;
        void main(){ vC=position.xy; vD=iDado; vK=iCor; vB=iBrilho; float c=cos(iDado.w),s=sin(iDado.w);
          vec4 mv=modelViewMatrix*vec4(iPos,1.); vec2 o=vec2(position.x*c-position.y*s,position.x*s+position.y*c); o+=uRumo*dot(o,uRumo)*(iEstica-1.); mv.xy+=o*iDado.x; mv.z+=iDado.x*.7; gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `varying vec2 vC; varying vec4 vD; varying vec3 vK; varying float vB; uniform vec3 uLuz,uSol; ${RUIDO}
        void main(){ float r=length(vC); if(r>1.) discard; float n=vn(vC*1.9+vD.z*9.)*.65+vn(vC*4.3-vD.z*5.)*.35;
          float a=vD.y*(1.-smoothstep(.42,.93,r+(n-.5)*.7))*(1.-smoothstep(.7,1.,r)); if(a<.01) discard;
          float c=cos(vD.w),s=sin(vD.w); vec2 q=vec2(vC.x*c-vC.y*s,vC.x*s+vC.y*c);
          vec3 N=normalize(vec3(q+(n-.5)*.7,sqrt(max(0.,1.-r*r))+.3)); float l=dot(N,uSol)*.5+.5; l=mix(l,smoothstep(.42,.72,l),.7);
          vec3 luz=mix(vec3(dot(uLuz,vec3(.3,.59,.11))),uLuz,.1); vec3 k=vK*luz*mix(.5,1.2,l); k=mix(k,vec3(1.,.33,.07)*(.5+.6*(1.-l)),vB); gl_FragColor=vec4(k,a);
          #include <colorspace_fragment>
        }` });
      this.m = new T.Mesh(g, this.mat); this.m.name = `vf1:${nome}`; this.m.frustumCulled = false; this.m.renderOrder = ordem; grupo.add(this.m);
    }
    nasce(p) { if (this.l.length < this.max) this.l.push({ t: 0, sem: rnd(), rot: ent(0, 6.28), gira: ent(-0.3, 0.3), vx: 0, vy: 0, vz: 0, freia: 0, brilho: 0, ...p }); }
    passo(dt, regra) {
      this.l = this.l.filter((p) => { p.t += dt; if (p.t >= 0) { regra?.(p, dt); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = Math.exp(-p.freia * dt); p.vx *= f; p.vz *= f; p.rot += p.gira * dt; } return p.t < p.vida; });
      // De trás para a frente: a câmera olha de cima, então o mais baixo e mais longe primeiro.
      const cam = G.rig.camera, d = cam.getWorldDirection(new T.Vector3()), at = this.g.attributes; let n = 0;
      const vis = this.l.filter((p) => p.t >= 0).sort((a, b) => (b.x - a.x) * d.x + (b.y - a.y) * d.y + (b.z - a.z) * d.z);
      for (const p of vis) {
        const u = p.t / p.vida, s = p.s0 + (p.s1 - p.s0) * (1 - (1 - u) * (1 - u)), a = p.alfa * Math.min(1, u / 0.14) * (1 - sv(0.45, 1, u));
        at.iPos.setXYZ(n, p.x, p.y, p.z); at.iDado.setXYZW(n, s, a, p.sem, p.rot); at.iEstica.setX(n, p.estica ?? 1);
        const k = p.cor2 ? sv(0, 0.7, u) : 0; at.iCor.setXYZ(n, ...p.cor.map((c, i) => c + ((p.cor2?.[i] ?? 0) - c) * k)); at.iBrilho.setX(n++, p.brilho * (1 - sv(0, 0.28, u)));
      }
      for (const k of ['iPos', 'iDado', 'iCor', 'iBrilho', 'iEstica']) at[k].needsUpdate = true;
      this.g.instanceCount = n; this.m.visible = n > 0;
      this.mat.uniforms.uLuz.value.copy(V.ceu.luzCena);
      const rv = new T.Vector3(vento.x, 0, vento.z).transformDirection(cam.matrixWorldInverse); this.mat.uniforms.uRumo.value.set(rv.x, rv.y).normalize();
      this.mat.uniforms.uSol.value.copy(V.ceu.luminaresAgua.sol).transformDirection(cam.matrixWorldInverse);
    }
  }
  const poeira = new Nuvens('poeira', 160, 5), fumaca = new Nuvens('fumaca', 150, 6);

  // ---- o lugar: o que há no chão, e as plantas da vista ----
  const tipoEm = (x, z) => {
    const a = V.amostraChaoVento(x, z); if (!a) return null;
    if (a.agua) return 'agua';
    const inclina = Math.hypot(alt(x + 0.4, z) - alt(x - 0.4, z), alt(x, z + 0.4) - alt(x, z - 0.4)) / 0.8;
    if (inclina > 0.95 || a.rocha > 0.85) return 'rocha';
    return G.gramaEm(x, z) < 0.45 ? 'terra' : 'planta';
  };
  const plantasEm = (cx, cz, r) => {
    const l = [], pondo = (x, y, z, raio, copa) => { if (Math.hypot(x - cx, z - cz) < r) l.push({ x, y, z, raio, copa }); };
    G.scene.traverse((o) => {
      if (o.isInstancedMesh && /^flora:(Folhas_|F2_|Sub_|Samam|Giesta)/.test(o.name)) {
        const a = o.instanceMatrix.array; o.geometry.boundingBox ?? o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox;
        for (let i = 0; i < o.count; i++) { const s = Math.hypot(a[i * 16 + 4], a[i * 16 + 5], a[i * 16 + 6]); pondo(a[i * 16 + 12], a[i * 16 + 13] + b.max.y * s * 0.75, a[i * 16 + 14], ((b.max.x - b.min.x) * s) / 2.6, o.userData.tipo === 'copa'); }
      } else if (o.name === 'sombra-moita-beira') {
        const p = o.geometry.attributes.position.array;
        for (let k = 0; k < p.length; k += 12) { const x = (p[k] + p[k + 3] + p[k + 6] + p[k + 9]) / 4, z = (p[k + 2] + p[k + 5] + p[k + 8] + p[k + 11]) / 4; pondo(x, alt(x, z) + 0.5, z, Math.abs(p[k + 6] - p[k]) / 2.4, false); }
      }
    });
    return l;
  };

  // ---- a física das peças ----
  const vento = { x: 0.84, z: 0.54 };
  const iRajada = (x, z) => { const b = G.grama.uniforms.uRajadas.value; let r = 0; for (let k = 0; k < b.length && b[k + 1] > 0; k += 4) { const d = x * b[k + 2] + z * b[k + 3] - b[k]; r += b[k + 1] * Math.exp(-d * d); } return sv(0.45, 1.3, r); };
  const voa = (p, dt) => {
    // Folha e lâmina: o ar as leva, sobem na rajada e caem no balanço.
    const i = p.livre ? p.livre * Math.exp(-p.t * 1.3) : iRajada(p.x, p.z), k = 1 - Math.exp(-p.pega * dt), ax = p.dx ?? vento.x, az = p.dz ?? vento.z;
    p.vx += ((ax * 4.2 + Math.sin(p.t * 5 + p.fase) * 0.9 - az * p.abre) * i * p.leva - p.vx) * k;
    p.vz += ((az * 4.2 + Math.cos(p.t * 4.3 + p.fase) * 0.9 + ax * p.abre) * i * p.leva - p.vz) * k;
    p.vy += ((i * p.sobe - 0.75 * (1 - 0.4 * i)) - p.vy) * (1 - Math.exp(-3.2 * dt));
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const c = alt(p.x, p.z) + 0.05;
    if (p.y < c) { p.y = c; p.vx *= 0.6; p.vz *= 0.6; if (i < 0.25) return; }
    p.rx += p.gx * dt; p.ry += p.gy * dt;
  };
  const cai = (p, dt) => {
    p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.gx * dt; p.ry += p.gy * dt;
    const c = alt(p.x, p.z) + p.s * 0.5;
    if (p.y < c) { if (p.quica) { p.y = c; p.vy = Math.abs(p.vy) * p.quica; p.vx *= 0.82; p.vz *= 0.82; } else p.vida = 0; }
  };
  const VERDES = [[0.2, 0.42, 0.06], [0.3, 0.55, 0.08], [0.45, 0.6, 0.1], [0.16, 0.36, 0.08], [0.62, 0.58, 0.14]];
  const verde = () => { const c = VERDES[Math.floor(rnd() * VERDES.length)], t = ent(0.85, 1.25); return c.map((v) => v * t); };
  const TERRA = [0.6, 0.5, 0.29], PEDRA = [0.47, 0.42, 0.35], BORRIFO = [0.85, 0.95, 1.0];

  /** O lugar reage num ponto, ao vento de rumo (dx, dz) e velocidade `v`; `f`: quanto de cada coisa sai. */
  function reage(x, z, dx, dz, v, f, livre) {
    const t = tipoEm(x, z), y = alt(x, z), lado = ent(-0.3, 0.3), ux = dx - dz * lado, uz = dz + dx * lado;
    if (t === 'agua') {
      const n = 7 + Math.floor(rnd() * 7);
      for (let k = 0; k < n; k++) gotas.nasce({ x: x + ent(-0.15, 0.15), y: y + 0.03, z: z + ent(-0.15, 0.15), vx: ux * v * ent(0.4, 0.9), vy: ent(1.0, 2.5), vz: uz * v * ent(0.4, 0.9), s: ent(0.025, 0.06), sy: ent(1, 1.4), cor: [0.66, 0.88, 1.0], vida: 1.2, some: false });
      if (rnd() < 0.3) poeira.nasce({ x, y: y + 0.12, z, vx: ux * v * 0.5, vy: 0.35, vz: uz * v * 0.5, freia: 0.8, s0: 0.14, s1: ent(0.25, 0.45), estica: livre ? 1.2 : 2.0, alfa: 0.42, cor: BORRIFO, vida: ent(0.5, 0.9) });
    } else if (t === 'terra') {
      poeira.nasce({ x, y: y + 0.14, z, vx: ux * v * 0.45, vy: ent(0.15, 0.45), vz: uz * v * 0.45, freia: 0.7, s0: 0.16, s1: ent(0.4, 0.85), estica: livre ? 1.2 : 1.8, alfa: ent(0.4, 0.6), cor: TERRA.map((c) => c * ent(0.95, 1.15)), vida: ent(0.9, 1.6) });
      if (rnd() < 0.6) pedras.nasce({ x, y: y + 0.05, z, vx: ux * v * 0.6, vy: ent(0.5, 1.4), vz: uz * v * 0.6, s: ent(0.015, 0.03), quica: 0.3, cor: [0.4, 0.25, 0.13], vida: 1.2 });
    } else if (t === 'rocha') {
      if (rnd() < 0.75) poeira.nasce({ x, y: y + 0.15, z, vx: ux * v * 0.45, vy: ent(0.2, 0.5), vz: uz * v * 0.45, freia: 0.7, s0: 0.14, s1: ent(0.35, 0.75), estica: livre ? 1.2 : 1.8, alfa: ent(0.4, 0.6), cor: PEDRA.map((c) => c * 1.25), vida: ent(0.8, 1.4) });
      pedras.nasce({ x, y: y + 0.1, z, vx: ux * v * ent(0.3, 0.6), vy: ent(0.8, 2.0), vz: uz * v * ent(0.3, 0.6), s: ent(0.03, 0.075), sy: ent(0.6, 0.9), quica: 0.38, cor: PEDRA.map((c) => c * ent(0.7, 1.15)), vida: ent(1.2, 2.2) });
    } else if (t === 'planta') {
      const n = 1 + Math.floor(rnd() * 2.4);
      for (let k = 0; k < n; k++) laminas.nasce({ x: x + ent(-0.2, 0.2), y: y + ent(0.15, 0.35), z: z + ent(-0.2, 0.2), vx: ux * v * 0.3, vy: ent(0.4, 1.4), vz: uz * v * 0.3, dx, dz, livre, s: ent(0.16, 0.3), pega: ent(1.5, 4), leva: ent(0.5, 1.1), sobe: ent(0.5, 2.0), abre: ent(-0.5, 0.5), cor: verde().map((c) => c * 1.35), vida: ent(1.4, 2.6) });
      if (rnd() < 0.3) soltaFolhas({ x, y: y + 0.15, z, raio: 0.2 }, 1, dx, dz, livre);
    }
    return f;
  }
  function soltaFolhas(p, n, dx, dz, livre) {
    for (let k = 0; k < n; k++) {
      const a = ent(0, 6.28), r = p.raio * Math.sqrt(rnd());
      folhas.nasce({ x: p.x + Math.cos(a) * r, y: p.y + ent(0.1, 0.5) * Math.min(1, p.raio), z: p.z + Math.sin(a) * r, vx: dx, vy: ent(0.6, 2.0), vz: dz, dx, dz, livre, s: ent(0.17, 0.28), pega: ent(1.2, 3), leva: ent(0.55, 1.15), sobe: ent(1.2, 3.6), abre: ent(-0.7, 0.7), cor: verde().map((c) => c * 1.3), vida: ent(2.2, 3.6) });
    }
  }

  const estado = { nevoa: 'hoje', passos: [], t: 0 };
  let tempoAntes = V.vento.tempo;

  // ---- 1. vento forte ----
  const forte = { ligado: false, plantas: [], sobra: 0, sobraF: 0 };
  function ventoForte(forca = 1.6) {
    const f = G.rig.focus; Object.assign(forte, { ligado: true, plantas: plantasEm(f.x, f.z, 13).filter((p) => Math.abs(p.z - f.z) < 6.5), cx: f.x, cz: f.z });
    const d = V.vento.uniformizar({ x: f.x, y: f.z }).direcao; vento.x = d.x; vento.z = d.y;
    V.vento.criarFrente({ x: f.x - d.x * 13, y: f.z - d.y * 13 }, forca, 3);
  }
  estado.passos.push((dt) => {
    if (!forte.ligado) return;
    for (forte.sobra += dt * 900; forte.sobra >= 1; forte.sobra--) {
      const x = forte.cx + ent(-12, 12), z = forte.cz + ent(-6, 6), i = iRajada(x, z);
      const t = i > 0.05 ? tipoEm(x, z) : null; if (!t || rnd() > i * (t === 'planta' ? 0.16 : t === 'rocha' ? 0.4 : t === 'agua' ? 0.9 : 0.55)) continue;
      reage(x, z, vento.x, vento.z, 3.6 * (0.5 + 0.5 * i), 1);
    }
    for (forte.sobraF += dt * 380; forte.sobraF >= 1; forte.sobraF--) {
      const p = forte.plantas[Math.floor(rnd() * forte.plantas.length)]; if (!p) break;
      if (rnd() < iRajada(p.x, p.z) * Math.min(1, p.raio * 1.4)) soltaFolhas(p, 1 + Math.floor(rnd() * 2.5), vento.x, vento.z);
    }
  });

  // ---- 2. anel do pulo ----
  const geoAnel = (() => { const p = [], u = [], ix = [], N = 64; for (let k = 0; k <= N; k++) for (let j = 0; j < 4; j++) { p.push(0, 0, 0); u.push(k / N, j / 3); if (k < N && j < 3) { const a = k * 4 + j; ix.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g; })();
  const matAnel = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uA: { value: 0 }, uT: { value: 0 }, uLuz: { value: new T.Color(1, 1, 1) } },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vU; uniform float uA,uT; uniform vec3 uLuz; ${RUIDO}
    void main(){ float a=vU.x*6.2832; vec2 c=vec2(cos(a),sin(a)); float n=vn(c*2.2+uT*.6+4.)*.6+vn(c*5.1-uT+9.)*.4; float p=vU.y+(n-.5)*.35; float f=smoothstep(0.,.62,p)*(1.-smoothstep(.62,1.,p));
      float k=uA*f*smoothstep(.3,.8,n); if(k<.006) discard; gl_FragColor=vec4(vec3(.95,.97,1.)*clamp(dot(uLuz,vec3(.3,.59,.11))*1.25,.3,1.),k);
      #include <colorspace_fragment>
    }` });
  const malhaAnel = new T.Mesh(geoAnel, matAnel); malhaAnel.name = 'vf1:anel'; malhaAnel.frustumCulled = false; malhaAnel.renderOrder = 5; malhaAnel.visible = false; grupo.add(malhaAnel);
  const anel = { t: -1, x: 0, z: 0, sobra: 0 };
  const FREIO = 2.0, ARRANQUE = 10.5, raioEm = (t) => (ARRANQUE / FREIO) * (1 - Math.exp(-FREIO * t));
  function pulo(x, z) {
    Object.assign(anel, { t: 0, x, z, sobra: 0, plantas: plantasEm(x, z, 5.6).map((p) => ({ ...p, d: Math.max(0.1, Math.hypot(p.x - x, p.z - z)), foi: false })) });
    V.soprar({ x, y: z }, { x: x + 0.01, y: z }, 2.2);
  }
  const vfAnel = V.soproDados.subarray(V.soproDados.length - 4);
  estado.passos.push((dt) => {
    malhaAnel.visible = false; vfAnel[3] = 0; V.UNIFORMES_QUEIMA.uVfAnel.value.w = 0;
    if (anel.t < 0) return;
    anel.t += dt; const r = 0.5 + raioEm(anel.t), v = ARRANQUE * Math.exp(-FREIO * anel.t), some = 1 - sv(0.5, 1.05, anel.t);
    if (anel.t > 1.3) { anel.t = -1; return; }
    vfAnel.set([anel.x, anel.z, r, 9 * some * sv(0, 0.08, anel.t)]); V.UNIFORMES_QUEIMA.uVfAnel.value.set(anel.x, anel.z, r, 0.55 * some);
    for (anel.sobra += dt * r * 260 * some; anel.sobra >= 1; anel.sobra--) {
      const a = ent(0, 6.2832), q = r + ent(-0.35, 0.1), x = anel.x + Math.cos(a) * q, z = anel.z + Math.sin(a) * q, t = tipoEm(x, z);
      if (rnd() < (t === 'planta' ? 0.5 : 0.85)) reage(x, z, Math.cos(a), Math.sin(a), Math.max(1.2, v * 0.62), 1, 0.75 * some + 0.1);
    }
    for (const p of anel.plantas) if (!p.foi && p.d < r + p.raio * 0.5) { p.foi = true; if (rnd() < 0.3) soltaFolhas(p, 1 + Math.floor(rnd() * 3), (p.x - anel.x) / p.d, (p.z - anel.z) / p.d, 1.2); }
    if (estado.nevoa !== 'fio') return;
    const P = geoAnel.attributes.position, larg = 0.3 + 0.05 * r;
    for (let k = 0; k <= 64; k++) for (let j = 0; j < 4; j++) { const a = (k / 64) * 6.2832, q = Math.max(0.05, r - larg * (1 - j / 3) + 0.1), x = anel.x + Math.cos(a) * q, z = anel.z + Math.sin(a) * q; P.setXYZ(k * 4 + j, x, alt(x, z) + 0.28, z); }
    P.needsUpdate = true; malhaAnel.visible = true; matAnel.uniforms.uA.value = 0.34 * some * sv(0, 0.1, anel.t); matAnel.uniforms.uT.value = anel.t; matAnel.uniforms.uLuz.value.copy(V.ceu.luzCena);
  });

  // ---- 3. lâmina ----
  const LADO = 512, CAIXA = 16, tCorte = new T.DataTexture(new Uint8Array(LADO * LADO), LADO, LADO, T.RedFormat, T.UnsignedByteType);
  tCorte.minFilter = tCorte.magFilter = T.LinearFilter; tCorte.unpackAlignment = 1;
  // O chão que o corte abre: o toco claro do capim ou o sulco na terra, pela mesma textura da mancha do fogo.
  const tSulco = new T.DataTexture(new Uint8Array(LADO * LADO * 4), LADO, LADO, T.RGBAFormat, T.UnsignedByteType); tSulco.minFilter = tSulco.magFilter = T.LinearFilter;
  let chaoAntes = null;
  const lam = { t: -1 };
  let galho = null;
  function porGalho(x, y, z, rumo, comp) {
    if (galho) grupo.remove(galho.no, galho.f);
    // O galho: vara de 5 lados e a folhagem de uma copa do próprio jogo, em tamanho menor.
    const no = new T.Group(), madeira = new T.MeshLambertMaterial({ color: 0x5b3a22, flatShading: true });
    const vara = new T.Mesh(new T.CylinderGeometry(0.018, 0.04, comp, 5), madeira); vara.position.set(0, 0, 0); vara.rotation.z = -Math.PI / 2; vara.name = 'vf1:galho'; vara.castShadow = true;
    const toco = new T.Mesh(new T.CylinderGeometry(0.04, 0.05, 0.22, 5), madeira); toco.name = 'vf1:toco'; toco.rotation.z = -Math.PI / 2;
    const alvo = new T.CylinderGeometry(0.04, 0.04, 0.012, 5), cerne = new T.MeshLambertMaterial({ color: 0xe8c48a });
    // Três ramos com a copa da arvoreta do jogo (mesma malha e material), em tamanho de galho.
    let copa = null; G.scene.traverse((o) => { if (o.name === 'flora:Folhas_Arvoreta_0' && !copa) copa = o; });
    // O da copa só pinta onde o pré-passe dela já gravou a profundidade: aqui, uma cópia que grava a própria.
    const mc = copa.material.clone(), deCopa = copa.material; mc.onBeforeCompile = (a, b) => deCopa.onBeforeCompile(a, b); mc.customProgramCacheKey = () => deCopa.customProgramCacheKey(); mc.depthFunc = T.LessEqualDepth; mc.depthWrite = true;
    const f = new T.InstancedMesh(copa.geometry, mc, 3); f.name = 'vf1:galho-folhas'; f.frustumCulled = false; f.castShadow = false;
    if (copa.instanceColor) for (let k = 0; k < 3; k++) { copa.getColorAt(0, cor3); f.setColorAt(k, cor3); }
    copa.geometry.boundingBox ?? copa.geometry.computeBoundingBox(); const cb = copa.geometry.boundingBox, meio = (cb.min.y + cb.max.y) / 2, larguraC = cb.max.x - cb.min.x; grupo.add(f);
    const corpo = new T.Group(); corpo.add(vara); const c1 = new T.Mesh(alvo, cerne); c1.rotation.z = -Math.PI / 2; c1.position.x = -comp / 2; corpo.add(c1);
    const base = new T.Group(); base.add(toco); const c2 = new T.Mesh(alvo, cerne); c2.rotation.z = -Math.PI / 2; c2.position.x = 0.115; base.add(c2);
    const d = { x: Math.cos(rumo), z: Math.sin(rumo) };
    base.position.set(x, y, z); base.rotation.y = -rumo; corpo.position.set(x + d.x * (0.11 + comp / 2), y, z + d.z * (0.11 + comp / 2)); corpo.rotation.y = -rumo;
    no.add(base, corpo); grupo.add(no); galho = { no, f, meio, larguraC, corpo, cortado: false, vy: 0, vx: 0, vz: 0, t: 0, comp };
  }
  function lamina(ax, az, bx, bz, larg = 0.5, vel = 9) {
    const c = Math.hypot(bx - ax, bz - az); tCorte.image.data.fill(0); tSulco.image.data.fill(0);
    Object.assign(lam, { t: 0, ax, az, dx: (bx - ax) / c, dz: (bz - az) / c, c, larg, vel, ate: 0, ox: (ax + bx) / 2 - CAIXA / 2, oz: (az + bz) / 2 - CAIXA / 2 });
  }
  estado.passos.push(() => {
    if (!galho) return;
    galho.corpo.updateMatrixWorld(true);
    const tam = [0.55, 0.62, 0.5], onde = [[-0.05, 0.05, 0.1], [0.22, 0.06, -0.08], [0.45, 0, 0.05]];
    for (let k = 0; k < 3; k++) { const e = (tam[k] * galho.comp) / galho.larguraC; m4.compose(v3.set(onde[k][0] * galho.comp, onde[k][1] - galho.meio * e, onde[k][2]), q4.setFromEuler(e3.set(0, k * 2.1, 0)), esc3.set(e, e, e)); m4.premultiply(galho.corpo.matrixWorld); galho.f.setMatrixAt(k, m4); }
    galho.f.instanceMatrix.needsUpdate = true;
  });
  estado.passos.push((dt) => {
    if (lam.t < 0) return;
    lam.t += dt; const s = Math.min(lam.c, lam.t * lam.vel), D = tCorte.image.data, k = CAIXA / LADO;
    if (s > lam.ate) {
      for (let j = 0; j < LADO; j++) for (let i = 0; i < LADO; i++) {
        const x = lam.ox + (i + 0.5) * k - lam.ax, z = lam.oz + (j + 0.5) * k - lam.az, a = x * lam.dx + z * lam.dz, b = x * -lam.dz + z * lam.dx;
        const w = lam.larg * Math.min(1, 0.35 + a * 0.6) * (1 - 0.35 * sv(lam.c * 0.7, lam.c, a)) + 0.05 * Math.sin(a * 9) * Math.sin(a * 23.7), q = Math.abs(b) / w;
        if (a > 0 && q < 1 && a < s - q * q * 0.5) D[j * LADO + i] = Math.max(D[j * LADO + i], 240 * (1 - sv(0.9, 1, q)));
        if (a > 0 && q < 1 && a < s - q * q * 0.5) { const o = (j * LADO + i) * 4, S = tSulco.image.data; if (!S[o + 3]) { const tp = tipoEm(lam.ax + x, lam.az + z), c = tp === 'terra' ? (q < 0.45 ? [0.14, 0.075, 0.035] : null) : tp === 'planta' ? [0.4, 0.46, 0.16] : null; if (c) { for (let e = 0; e < 3; e++) S[o + e] = c[e] * 255; S[o + 3] = 255; } } }
      }
      tCorte.needsUpdate = tSulco.needsUpdate = true;
      for (let n = Math.round((s - lam.ate) * 60); n > 0; n--) {
        const a = ent(lam.ate, s), b = ent(-1, 1) * lam.larg, x = lam.ax + lam.dx * a - lam.dz * b, z = lam.az + lam.dz * a + lam.dx * b, t = tipoEm(x, z), y = alt(x, z), l = Math.sign(b);
        if (t === 'planta') laminas.nasce({ x, y: y + ent(0.15, 0.4), z, vx: lam.dx * ent(1, 3.4) - lam.dz * l * ent(0.2, 1.2), vy: ent(1.2, 3.0), vz: lam.dz * ent(1, 3.4) + lam.dx * l * ent(0.2, 1.2), dx: lam.dx - lam.dz * l * 0.5, dz: lam.dz + lam.dx * l * 0.5, livre: 0.55, s: ent(0.18, 0.34), pega: 1.6, leva: ent(0.3, 0.8), sobe: ent(0.2, 1), abre: ent(-0.4, 0.4), cor: verde().map((c) => c * 1.15), vida: ent(3, 5), some: false });
        else if (rnd() < 0.4) reage(x, z, lam.dx - lam.dz * l * 0.8, lam.dz + lam.dx * l * 0.8, 2.2, 1, 0.4);
      }
      if (galho && !galho.cortado) { const g = galho.corpo.position, a = (g.x - lam.ax) * lam.dx + (g.z - lam.az) * lam.dz; if (a < s) { galho.cortado = true; galho.vx = lam.dx * 1.1; galho.vz = lam.dz * 1.1; galho.vy = 1.2; soltaFolhas({ x: g.x, y: g.y, z: g.z, raio: 0.45 }, 16, lam.dx, lam.dz, 0.5); } }
      lam.ate = s;
    }
    if (galho?.cortado) {
      const g = galho.corpo; galho.t += dt; const chao = alt(g.position.x, g.position.z) + 0.1;
      if (g.position.y > chao) { galho.vy -= 9.8 * dt; g.position.x += galho.vx * dt; g.position.z += galho.vz * dt; g.position.y = Math.max(chao, g.position.y + galho.vy * dt); g.rotation.z -= 1.5 * dt; g.rotation.x += 1.9 * dt; }
      else { g.rotation.z *= Math.exp(-9 * dt); }
    }
  });

  // ---- 4 e 5. fogo ----
  const MAX_LINGUA = 260;
  const geoLingua = (() => { // Gota de 5 lados, 4 anéis: 35 triângulos.
    const N = 5, al = [0, 0.16, 0.42, 0.72, 1], ra = [0.24, 0.4, 0.33, 0.16, 0], p = [], v = (k, j) => [Math.cos((k / N) * 6.2832 + j * 0.5) * ra[j], al[j], Math.sin((k / N) * 6.2832 + j * 0.5) * ra[j]];
    for (let j = 0; j < 4; j++) for (let k = 0; k < N; k++) { p.push(...v(k, j), ...v(k + 1, j), ...v(k, j + 1)); if (j < 3) p.push(...v(k + 1, j), ...v(k + 1, j + 1), ...v(k, j + 1)); }
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; })();
  const uFogo = { uT: { value: 0 }, uV: { value: new T.Vector2() } };
  const geoQuad = (() => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; })();
  for (const g of [geoLingua, geoQuad]) for (const [n, k] of [['iPos', 3], ['iDado', 3]]) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(MAX_LINGUA * k), k).setUsage(T.DynamicDrawUsage));
  /** Estilo A: facetas opacas em três tons. */
  const chamaA = new T.Mesh(geoLingua, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: uFogo,
    vertexShader: `attribute vec3 iPos,iDado; uniform float uT; uniform vec2 uV; varying float vH; varying vec3 vN;
    void main(){ float h=position.y,f=iDado.z; vec3 p=position; float s=h*h; p.x+=s*.34*sin(uT*7.+f+h*3.); p.z+=s*.34*cos(uT*6.1+f*1.7+h*2.4); p.y*=.86+.2*sin(uT*9.+f*3.);
      p.xz*=iDado.x*(1.-.25*h*sin(uT*11.+f)); p.y*=iDado.y; p.xz+=uV*pow(h,1.4)*iDado.y*.55; vH=h; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(p+iPos,1.); }`,
    fragmentShader: `varying float vH; varying vec3 vN; void main(){ float l=abs(vN.z)*.75+.25*vN.y; float k=vH*1.05-.42*l+.16;
      vec3 c=mix(vec3(1.,.86,.36),vec3(1.,.5,.06),smoothstep(.02,.16,k)); c=mix(c,vec3(.92,.2,.02),smoothstep(.34,.5,k)); c=mix(c,vec3(.55,.06,.01),smoothstep(.74,.86,k)); gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }` }));
  /** Estilo B: labareda macia, um cartão por chama. */
  const chamaB = new T.Mesh(geoQuad, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: uFogo, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec3 iPos,iDado; uniform vec2 uV; varying vec3 vP; void main(){ vP=vec3(position.xy,iDado.z); vec4 b=modelViewMatrix*vec4(iPos,1.),c=modelViewMatrix*vec4(iPos+vec3(uV.x*iDado.y*.6,iDado.y,uV.y*iDado.y*.6),1.);
      vec4 m=mix(b,c,position.y); m.x+=position.x*iDado.x*1.25; m.z+=.25; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `varying vec3 vP; uniform float uT; ${RUIDO}
    void main(){ float y=vP.y,f=vP.z*7.; float n=vn(vec2(vP.x*1.7+f,y*2.1-uT*2.3))*.62+vn(vec2(vP.x*3.6-f,y*4.4-uT*3.9))*.38; float x=vP.x+(n-.5)*1.1*y;
      float w=.78*pow(1.-y,.6)*smoothstep(-.1,.16,y)+.02; float d=1.-abs(x)/w; d-=y*.55*(1.1-n); d-=1.6*max(0.,.12*x*x*3.-y); float a=smoothstep(0.,.42,d); if(a<.01) discard;
      float k=clamp(d*1.15-y*.35+.1,0.,1.); vec3 c=mix(vec3(.75,.1,.01),vec3(1.,.42,.04),smoothstep(.05,.35,k)); c=mix(c,vec3(1.,.82,.34),smoothstep(.38,.78,k)); gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      gl_FragColor.rgb*=a; gl_FragColor.a=a*.78; }` }));
  for (const [m, n] of [[chamaA, 'chama-A'], [chamaB, 'chama-B']]) { m.name = `vf1:${n}`; m.frustumCulled = false; m.renderOrder = 4; m.visible = false; grupo.add(m); }

  // A luz do fogo: uma textura de um texel por célula, lida uma vez por vértice pelos materiais do jogo.
  const LL = 80, tLuz = new T.DataTexture(new Uint8Array(LL * LL), LL, LL, T.RedFormat, T.UnsignedByteType); tLuz.minFilter = tLuz.magFilter = T.LinearFilter; tLuz.unpackAlignment = 1;
  const uLuzF = { tVfLuz: { value: tLuz }, uVfCaixa: { value: new T.Vector4() }, uVfForca: { value: 0 } };
  const remendados = window.__vfRemendados ??= { set: new WeakSet(), u: uLuzF };
  Object.assign(remendados.u.tVfLuz, uLuzF.tVfLuz);
  const uL = remendados.u;
  function ligarLuz() {
    let n = 0;
    G.scene.traverse((o) => {
      for (const m of [].concat(o.material ?? [])) {
        if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial) || remendados.set.has(m) || o.name.startsWith('vf1') || o.name.startsWith('prepasse') || o.name.endsWith(':pre')) continue;
        remendados.set.add(m); n++;
        V.encadearRemendo(m, 'vf1-luz', (sh) => {
          if (!sh.vertexShader.includes('#include <fog_vertex>') || !sh.fragmentShader.includes('#include <lights_fragment_end>')) { console.log('VF1 sem ancora', o.name); return; }
          Object.assign(sh.uniforms, uL);
          sh.vertexShader = `varying float vVfLuz; uniform sampler2D tVfLuz; uniform vec4 uVfCaixa;\n${sh.vertexShader}`.replace('#include <fog_vertex>', `#include <fog_vertex>
            { vec4 vfp=vec4(transformed,1.);
            #ifdef USE_INSTANCING
              vfp=instanceMatrix*vfp;
            #endif
            vfp=modelMatrix*vfp; vVfLuz=textureLod(tVfLuz,(vfp.xz-uVfCaixa.xy)*uVfCaixa.zw,0.).r; }`);
          sh.fragmentShader = `varying float vVfLuz; uniform float uVfForca;\n${sh.fragmentShader}`.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
            reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.42,.12)*(vVfLuz*vVfLuz*uVfForca);`);
        });
        m.needsUpdate = true;
      }
    });
    return n;
  }

  const fogo = { estilo: null, sf: 0, sb: 0, secas: null };
  const SECO = { uGramaA: [0.62, 0.55, 0.3], uGramaB: [0.74, 0.66, 0.38], uGramaBaseCor: [0.95, 0.95, 0.72], uChaoQuente: [1.15, 1.0, 0.62], uChaoFrio: [1.02, 1.02, 0.78] };
  function matoSeco(liga) {
    const u = G.grama.uniforms;
    if (liga && !fogo.secas) fogo.secas = Object.fromEntries(Object.keys(SECO).map((k) => [k, u[k].value.clone()]));
    if (!liga && fogo.secas) { for (const k in SECO) u[k].value.copy(fogo.secas[k]); fogo.secas = null; }
  }
  /** Acende uma linha no mato seco e deixa o fogo do jogo andar `seg` s, sem o limite do verde (a regra de verdade é a VF1c). */
  function apagar() {
    const F = G.fogo; for (const c of ['capim', 'arbusto', 'arvore']) F.resta[c].set(F.carga[c]);
    for (const a of [F.calor, F.aquecimento, F.queimado]) a.fill(0); F._ativos.clear(); F._focos.clear(); F.foco.fill(-1); F.acesas.fill(0); F.versao++; G.vf1.fogoView.floraMudou();
  }
  function incendio(linha, seg) {
    const F = G.fogo, [ox, oz] = F.origem; apagar(); F.cfg.foco = { ...F.cfg.foco, raio_verde: 60, alcance_vento: 0 };
    const amb = { ...V.ambienteDoFogo(0), secura: 1 };
    for (const [x, z] of linha) F.acender({ x: Math.floor(x - ox), y: Math.floor(z - oz) }, amb, G.agua);
    for (let k = 0; k < seg * 10; k++) F.passo(0.1, amb, G.agua);
    return F.queimando();
  }
  estado.passos.push((dt) => {
    chamaA.visible = chamaB.visible = false;
    if (fogo.secas) for (const k in SECO) { const v = G.grama.uniforms[k].value; v.set(...SECO[k]); }
    const F = G.fogo; if (!fogo.estilo || !F) return;
    G.scene.getObjectByName('fogo:chamas').visible = false;
    const [ox, oz] = F.origem, f = G.rig.focus, L = F.largura, ativas = [], recem = [];
    for (const i of F.ativos()) { const x = ox + (i % L) + 0.5, z = oz + Math.floor(i / L) + 0.5; if (Math.abs(x - f.x) > 15 || Math.abs(z - f.z) > 9) continue; if (F.calor[i] > 0 && (F.resta.capim[i] > 0.04 || F.carga.arvore[i] > 0 || (F.carga.arbusto[i] > 0.3 && F.resta.arbusto[i] > 0.1))) ativas.push([i, x, z]); else if (F.calor[i] > 0) recem.push([i, x, z]); else if (F.queimado[i] > 0.97) recem.push([i, x, z]); }
    uFogo.uT.value += dt; uFogo.uV.value.set(vento.x, vento.z).multiplyScalar(0.55);
    // Até 48 focos, como hoje; cada um com várias línguas.
    const peso = ([i, x, z]) => F.resta.capim[i] + (F.carga.arbusto[i] > 0.3 ? 0.3 : 0) + (F.carga.arvore[i] > 0 ? 0.6 : 0) - (Math.abs(x - f.x) > 11 || Math.abs(z - f.z) > 5.5 ? 2 : 0); ativas.sort((a, b) => peso(b) - peso(a)); const vivas = ativas.slice(0, 48);
    const A = fogo.estilo === 'A', g = (A ? geoLingua : geoQuad), porFoco = A ? 4 : 2; let n = 0; const h = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
    const linguas = [];
    for (const [i, x, z] of vivas) for (let k = 0; k < porFoco; k++) {
      const px = x + (h(i, k) - 0.5) * 1.25, pz = z + (h(i, k + 9) - 0.5) * 1.25, forca = (F.carga.arvore[i] > 0 && F.resta.arvore[i] > 0.05 ? 1.5 : F.carga.arbusto[i] > 0.3 && F.resta.arbusto[i] > 0.05 ? 1.15 : 0.72) * (0.5 + 0.6 * F.calor[i]) * (F.carga.arbusto[i] > 0.3 || F.carga.arvore[i] > 0 ? 1 : 0.3 + 0.85 * sv(0.05, 0.75, F.resta.capim[i] / Math.max(0.01, F.carga.capim[i]))) * (k === 0 ? 1.25 : 0.45 + 0.5 * h(i, k + 5));
      linguas.push([px, pz, A ? 0.62 * Math.sqrt(forca) : 0.55 * Math.sqrt(forca), (A ? 0.95 : 1.25) * forca, h(i, k + 3) * 6.28]);
    }
    const d = G.rig.camera.getWorldDirection(new T.Vector3()); linguas.sort((a, b) => (b[0] - a[0]) * d.x + (b[1] - a[1]) * d.z);
    for (const [px, pz, l, a, fz] of linguas) { g.attributes.iPos.setXYZ(n, px, alt(px, pz) - 0.03, pz); g.attributes.iDado.setXYZ(n++, l, a, fz); }
    g.instanceCount = n; g.attributes.iPos.needsUpdate = g.attributes.iDado.needsUpdate = true; (A ? chamaA : chamaB).visible = n > 0;
    // Fumaça das chamas e do que acabou de queimar.
    for (fogo.sf += dt * Math.min(9, vivas.length * 0.35); fogo.sf >= 1 && vivas.length; fogo.sf--) {
      const [i, x, z] = vivas[Math.floor(rnd() * vivas.length)], px = x + ent(-0.4, 0.4), pz = z + ent(-0.4, 0.4), forte = F.carga.arbusto[i] > 0.3 || F.carga.arvore[i] > 0;
      fumaca.nasce({ x: px, y: alt(px, pz) + ent(0.6, 1.1), z: pz, vx: vento.x * ent(0.7, 1.3), vy: ent(0.8, 1.35), vz: vento.z * ent(0.7, 1.3), s0: 0.3, s1: ent(0.8, 1.35) * (forte ? 1.2 : 0.9), alfa: ent(0.55, 0.8), cor: forte ? [0.1, 0.1, 0.12] : [0.2, 0.21, 0.24], cor2: fogo.luz ? [0.34, 0.27, 0.23] : [0.42, 0.47, 0.56], brilho: fogo.luz ? 1.5 : 0.55, vida: ent(3.4, 5.2) });
    }
    for (fogo.sb += dt * Math.min(48, vivas.length * 1.1); fogo.sb >= 1 && vivas.length; fogo.sb--) {
      const [, x, z] = vivas[Math.floor(rnd() * vivas.length)], px = x + ent(-0.5, 0.5), pz = z + ent(-0.5, 0.5);
      brasas.nasce({ x: px, y: alt(px, pz) + ent(0.2, 0.9), z: pz, vx: vento.x * 1.2, vy: ent(1, 2.4), vz: vento.z * 1.2, s: ent(0.018, 0.045), cor: [1, ent(0.3, 0.62), 0.06], voa: true, vida: ent(1.2, 3.2) });
    }
    // Brasa no chão, onde acabou de queimar.
    if (brasas.l.length < 170) for (const [i, x, z] of recem) if (rnd() < dt * 0.9) brasas.nasce({ x: x + ent(-0.5, 0.5), y: 0, z: z + ent(-0.5, 0.5), chao: true, s: ent(0.025, 0.06), sy: 0.5, cor: [1, ent(0.18, 0.4), 0.03], vida: ent(2, 5) });
    // A luz.
    const D = tLuz.image.data; let mudou = false;
    const soma = new Float32Array(LL * LL);
    for (const [i, x, z] of ativas) { const c = Math.floor(x - ox), r = Math.floor(z - oz), k = F.calor[i] * (F.carga.arvore[i] > 0 ? 0.5 : 0.3); for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { const X = c + a, Z = r + b; if (X >= 0 && Z >= 0 && X < LL && Z < LL) soma[Z * LL + X] += k * Math.exp(-(a * a + b * b) / 7); } }
    for (let k = 0; k < D.length; k++) { const v = Math.round(255 * (1 - Math.exp(-soma[k]))); if (D[k] !== v) { D[k] = v; mudou = true; } }
    if (mudou) tLuz.needsUpdate = true;
    uL.uVfCaixa.value.set(ox, oz, 1 / LL, 1 / LL); uL.uVfForca.value = fogo.luz ?? 0;
  });

  // ---- 6. queimada: um lado acabou de queimar, o outro já rebrota ----
  const hastes = new Pecas('hastes', new T.ConeGeometry(0.5, 1, 4).translate(0, 0.5, 0), 260), brotos = new Pecas('brotos', geoDe([-0.12, 0, 0, 0.12, 0, 0, 0.05, 1, 0.25, 0, 0, -0.12, 0, 0, 0.12, 0.28, 0.85, 0], [0, 1, 2, 3, 4, 5]), 420);
  /** `corta(x, z)`: 0 = queimou agora … 1 = já rebrota. */
  function queimada(corta, dentro) {
    const F = G.fogo, [ox, oz] = F.origem, L = F.largura; apagar();
    const f = G.rig.focus, idade = new Map();
    for (let z = Math.floor(f.z - 9); z < f.z + 9; z++) for (let x = Math.floor(f.x - 15); x < f.x + 15; x++) {
      const i = (z - oz) * L + (x - ox), u = F.umidadeBase[i]; if (x < ox || z < oz || x >= ox + L || !dentro(x + 0.5, z + 0.5) || u > 0.6 || !(F.carga.capim[i] > 0)) continue;
      const k = corta(x + 0.5, z + 0.5); idade.set(i, k);
      F.resta.capim[i] = F.carga.capim[i] * 0.62 * sv(0.25, 1, k); F.resta.arbusto[i] = F.carga.arbusto[i] * 0.3 * sv(0.45, 1, k); F.resta.arvore[i] = 0; F.queimado[i] = 1 - 0.62 * k; F._ativos.add(i);
    }
    F.versao++; G.vf1.fogoView.floraMudou();
    estado.chao = (i) => { const k = idade.get(i) ?? 0, h1 = Math.abs(Math.sin(i * 12.9)) % 1, cinza = h1 > 0.62 ? 0.09 : 0; const a = [0.07 + cinza, 0.05 + cinza, 0.045 + cinza], b = [0.15, 0.125, 0.07]; return a.map((v, j) => v + (b[j] - v) * sv(0.1, 0.8, k)); };
    // Ramos carbonizados onde havia moita; brotos do lado que volta.
    for (const p of plantasEm(f.x, f.z, 13)) {
      const i = (Math.floor(p.z) - oz) * L + (Math.floor(p.x) - ox); if (!idade.has(i) || p.copa) continue;
      const k = idade.get(i), y = alt(p.x, p.z), n = 5 + Math.floor(rnd() * 5);
      for (let j = 0; j < n; j++) { const a = ent(0, 6.28), q = ent(0, 0.35) * Math.min(1, p.raio); hastes.nasce({ x: p.x + Math.cos(a) * q, y: y - 0.03, z: p.z + Math.sin(a) * q, rx: Math.sin(a) * ent(0.1, 0.6), ry: 0, rz: -Math.cos(a) * ent(0.1, 0.6), s: 1, sx: 0.05, sy: ent(0.25, 0.7), sz: 0.05, gx: 0, gy: 0, some: false, cor: [0.035, 0.03, 0.03], vida: 1e9 }); }
      if (k > 0.4) for (let j = 0; j < 9; j++) { const a = ent(0, 6.28), q = ent(0.05, 0.4); brotos.nasce({ x: p.x + Math.cos(a) * q, y: y - 0.02, z: p.z + Math.sin(a) * q, rx: ent(-0.4, 0.4), ry: ent(0, 6), rz: ent(-0.4, 0.4), s: ent(0.25, 0.45), gx: 0, gy: 0, some: false, cor: [0.42, 0.72, 0.12], vida: 1e9 }); }
    }
    for (const [i, k] of idade) if (k > 0.3) for (let j = 0; j < 4 * k; j++) { const x = ox + (i % L) + rnd(), z = oz + Math.floor(i / L) + rnd(); brotos.nasce({ x, y: alt(x, z) - 0.02, z, rx: ent(-0.3, 0.3), ry: ent(0, 6), rz: ent(-0.3, 0.3), s: ent(0.14, 0.3), gx: 0, gy: 0, some: false, cor: [0.36 * ent(0.9, 1.2), 0.66 * ent(0.9, 1.1), 0.1], vida: 1e9 }); }
    estado.frias = [...idade].filter(([, k]) => k < 0.12).map(([i]) => [ox + (i % L) + 0.5, oz + Math.floor(i / L) + 0.5]);
    return idade.size;
  }
  let sq = 0;
  estado.passos.push((dt) => {
    hastes.passo(dt, () => {}); brotos.passo(dt, () => {});
    if (!estado.frias?.length) return;
    // Fios de fumaça parados no lugar, de umas poucas células, e brasa que ainda pisca.
    for (sq += dt * 5; sq >= 1; sq--) { const c = estado.frias[(Math.floor(rnd() * 5) * 17) % estado.frias.length]; fumaca.nasce({ x: c[0], y: alt(c[0], c[1]) + 0.15, z: c[1], vx: vento.x * 0.25, vy: ent(0.5, 0.8), vz: vento.z * 0.25, s0: 0.1, s1: ent(0.45, 0.75), alfa: 0.34, cor: [0.4, 0.42, 0.46], cor2: [0.6, 0.64, 0.7], vida: ent(2.6, 3.8) }); }
    if (brasas.l.length < 70) { const c = estado.frias[Math.floor(rnd() * estado.frias.length)]; if (rnd() < dt * 40) brasas.nasce({ x: c[0] + ent(-0.5, 0.5), y: 0, z: c[1] + ent(-0.5, 0.5), chao: true, s: ent(0.02, 0.045), sy: 0.5, cor: [1, ent(0.15, 0.35), 0.03], vida: ent(2, 5) }); }
  });

  // ---- por quadro ----
  const pintarChao = () => {
    // A cor do chão que arde e do que queimou: só os bytes da textura do jogo.
    const t = V.UNIFORMES_QUEIMA_CHAO.tQueimaChao.value, F = G.fogo; if (!fogo.estilo && !estado.chao) return; const D = t.image.data; if (t.image.width !== F.largura) return;
    for (const i of F.ativos()) { const a = D[i * 4 + 3] / 255; if (!a) continue; const c = F.calor[i] > 0 && F.resta.capim[i] > 0.04 ? [0.13, 0.05, 0.022] : estado.chao?.(i) ?? [0.085, 0.05, 0.045]; for (let k = 0; k < 3; k++) D[i * 4 + k] = c[k] * a * 255; }
    t.needsUpdate = true;
  };
  window.__depois = () => {
    const t = V.vento.tempo, dt = Math.min(0.1, Math.max(0, t - tempoAntes)); tempoAntes = t;
    if (!window.VF1?.vivo) return;
    grupo.visible = true;
    for (const p of estado.passos) p(dt);
    folhas.passo(dt, voa); laminas.passo(dt, voa); pedras.passo(dt, cai); gotas.passo(dt, cai);
    brasas.passo(dt, (p, d) => { if (p.chao) { p.y = alt(p.x, p.z) + 0.03; return; } p.vy += (0.9 - p.vy) * d; p.x += (p.vx + Math.sin(p.t * 5 + p.fase) * 0.7) * d; p.z += (p.vz + Math.cos(p.t * 4 + p.fase) * 0.7) * d; p.y += p.vy * d; });
    poeira.passo(dt); fumaca.passo(dt);
    // A poeira quadrada de hoje sai; a névoa de hoje fica, vira um fio ou some.
    if (estado.nevoa !== 'hoje') { V.ventoVisivel.pontos.visible = false; const v = V.arVento.malhaVeus; if (estado.nevoa === 'fio' && forte.ligado) { const g = v.geometry; g.setDrawRange(0, Math.min(g.drawRange.count, 8 * 15 * 6)); } else v.visible = false; }
    V.UNIFORMES_QUEIMA.uVfAfunda.value = fogo.estilo || estado.chao ? 6 : lam.t >= 0 ? 2.5 : 1;
    if (lam.t >= 0) { V.UNIFORMES_QUEIMA.tQueima.value = tCorte; V.UNIFORMES_QUEIMA.uQueimaCaixa.value.set(lam.ox, lam.oz, 1 / CAIXA, 1 / CAIXA);
      const qc = V.UNIFORMES_QUEIMA_CHAO; chaoAntes ??= qc.tQueimaChao.value; qc.tQueimaChao.value = tSulco; qc.uQueimaChaoCaixa.value.set(lam.ox, lam.oz, 1 / CAIXA, 1 / CAIXA); }
    if (estado.capim) G.grama.uniforms.uGramaAltura.value = 0.8 * estado.capim;
    pintarChao();
  };
  function limpar() {
    if (G.fogo && (fogo.estilo || estado.chao)) apagar();
    estado.frias = null; for (const p of [hastes, brotos, folhas, laminas, pedras, gotas, brasas, poeira, fumaca]) p.l.length = 0;
    forte.ligado = false; anel.t = -1; if (lam.t >= 0) { lam.t = -1; V.UNIFORMES_QUEIMA.uQueimaCaixa.value.set(0, 0, 0, 0); V.UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value.set(0, 0, 0, 0); V.UNIFORMES_QUEIMA_CHAO.tQueimaChao.value = chaoAntes; V.UNIFORMES_QUEIMA.tQueima.value = new T.DataTexture(new Uint8Array(1), 1, 1, T.RedFormat, T.UnsignedByteType); }
    if (galho) { grupo.remove(galho.no, galho.f); galho = null; } fogo.estilo = null; estado.nevoa = 'hoje'; estado.chao = null; if (estado.capim) { estado.capim = 0; G.grama.uniforms.uGramaAltura.value = 0.8; } matoSeco(false); uL.uVfForca.value = 0;
  }
  window.VF1 = { vivo: true, grupo, estado, fogo, forte, anel, lam, vento, ventoForte, pulo, lamina, porGalho, queimada, incendio, apagar, matoSeco, ligarLuz, limpar, tipoEm, plantasEm, pecas: { folhas, laminas, pedras, gotas, brasas, poeira, fumaca, hastes, brotos }, chamaA, chamaB, sorteio: (n) => { s0 = n; },
    sair() { limpar(); this.vivo = false; G.scene.remove(grupo); window.__depois = null; } };
})();

// ---- a conta de cada efeito: chamadas, triângulos e fragmentos transparentes (720 x 1560, sem descontar o que está atrás de algo) ----
window.VF1conta = () => {
  const G = window.__GALAPAGO__, V = G.vf1, T = V.THREE, R = G.pipeline.renderer, cam = G.rig.camera, L = 720, A = 1560, l = [];
  const quer = /^(vento-|fogo:|vf1:|folhas-ar|particulas)/;
  G.scene.traverseVisible((o) => { if (o.material && (quer.test(o.name) || quer.test(o.parent?.name ?? ''))) l.push(o); });
  const alvo = new T.WebGLRenderTarget(L, A), px = new Uint8Array(L * A * 4), fundo = G.scene.background, sombra = R.shadowMap.autoUpdate, limpa = R.autoClear, antes = R.getRenderTarget(), camadas = cam.layers.mask, sai = [];
  const cor = R.getClearColor(new T.Color()), alfa = R.getClearAlpha();
  const pinta = (os) => {
    const volta = os.map((o) => [o, o.material, o.layers.mask]);
    for (const o of os) {
      const de = o.material, m = de.clone(); if (de.uniforms) m.uniforms = de.uniforms;
      Object.assign(m, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, blendSrcAlpha: null, blendDstAlpha: null, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
      m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace(/discard/g, '{}').replace(/\}\s*$/, '\n gl_FragColor = vec4(1.0 / 255.0); }'); }; m.customProgramCacheKey = () => `conta:${o.name}`;
      o.material = m; o.layers.set(31);
    }
    cam.layers.set(31); G.scene.background = null; R.shadowMap.autoUpdate = false; R.autoClear = true; R.setClearColor(0, 0); R.setRenderTarget(alvo); R.clear(); R.render(G.scene, cam);
    R.readRenderTargetPixels(alvo, 0, 0, L, A, px);
    let soma = 0, tem = 0; for (let i = 0; i < px.length; i += 4) { soma += px[i]; if (px[i]) tem++; }
    for (const [o, m, k] of volta) { o.material.dispose(); o.material = m; o.layers.mask = k; }
    return { camadas: +(soma / (L * A)).toFixed(3), tela: +((100 * tem) / (L * A)).toFixed(1) };
  };
  for (const o of l) {
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count, d = Math.min(n, g.drawRange.count), inst = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1;
    if (!d || !inst) continue;
    sai.push({ nome: o.name || o.parent?.name, tri: o.isPoints ? 0 : (d / 3) * inst, pontos: o.isPoints ? d : 0, pecas: inst, transp: o.material.transparent, ...(o.material.transparent ? pinta([o]) : {}) });
  }
  const tr = l.filter((o) => o.material.transparent), junto = tr.length ? pinta(tr) : { camadas: 0, tela: 0 };
  G.scene.background = fundo; R.shadowMap.autoUpdate = sombra; R.autoClear = limpa; R.setClearColor(cor, alfa); R.setRenderTarget(antes); cam.layers.mask = camadas; alvo.dispose();
  return { chamadas: sai.length, tri: sai.reduce((s, x) => s + x.tri, 0), pontos: sai.reduce((s, x) => s + x.pontos, 0), transparente: junto, itens: sai, quadro: { ...G.pipeline.getStats() } };
};
