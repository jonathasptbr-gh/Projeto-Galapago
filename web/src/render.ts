import * as THREE from 'three';
import type { EstiloAtmosfera, EstiloPos } from './estilo';

export interface Quality {
  pixelPass: boolean;
  outline: boolean;
  shadow: number;
  scale: number;
  msaa: number;
  dpr: number;
}

/** O que o estilo novo lê a cada quadro (`main.ts` reutiliza o objeto). */
export interface QuadroEstilo {
  /** Distância da câmera ao foco, na profundidade da câmera. */
  distanciaFoco: number;
  /** Altura do foco no mundo (a névoa baixa conta a partir dela). */
  focoY: number;
  /** Luz da cena num tom só (`Ceu.luzCena`). */
  luz: THREE.Color;
  /** Direção do sol na tela × o quanto aparece, e a força do sol visível. */
  ladoX: number;
  ladoY: number;
  forcaSol: number;
  camera: THREE.OrthographicCamera;
  /** Direção do luminar no mundo (`world.sunDir`). */
  solDir: THREE.Vector3;
  /** Cor dos feixes já com a força do quadro (sol + luar, clima); 0 = sem. */
  feixes: THREE.Color;
  /** Segundos (deriva lenta dos feixes e da névoa). */
  tempo: number;
}

/**
 * GLSL comum aos dois passes do estilo novo (E2): câmera ortográfica para
 * reconstruir o ponto do mundo pela profundidade, e ruído de valor.
 */
const GLSL_ATMOSFERA = `
  uniform vec3 uCamPos;
  uniform vec3 uCamDir;
  uniform vec3 uCamDireita;
  uniform vec3 uCamCima;
  uniform vec2 uMeiaTela;
  uniform float uFoco;
  uniform float uTempo;
  uniform float uTilt;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  // Ruído de valor com período de 289 células (sem perder precisão longe da origem).
  float ruido(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(mod(i, 289.0));
    float b = hash12(mod(i + vec2(1.0, 0.0), 289.0));
    float c = hash12(mod(i + vec2(0.0, 1.0), 289.0));
    float d = hash12(mod(i + vec2(1.0, 1.0), 289.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  // Ponto do mundo visto no pixel uv à profundidade prof (câmera ortográfica).
  vec3 pontoMundo(vec2 uv, float prof) {
    vec2 ndc = uv * 2.0 - 1.0;
    return uCamPos + uCamDireita * (ndc.x * uMeiaTela.x) + uCamCima * (ndc.y * uMeiaTela.y) + uCamDir * prof;
  }
`;

/**
 * Passe em MEIA resolução do estilo novo: RGB = cena desfocada (tilt-shift),
 * A = feixes de luz. Os feixes são colunas paralelas ao luminar com seção de
 * ruído presa ao mundo; o raio de cada pixel atravessa o ar acima do chão e
 * soma quanto passou dentro delas (marcha de 6 passos com tremor).
 */
const FRAG_MEIO = `
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uNear;
  uniform float uFar;
  uniform float uFeixesAtivo;
  uniform vec3 uFeixesE1;
  uniform vec3 uFeixesE2;
  uniform float uFeixesEscala;
  uniform float uFeixesAltura;
  uniform float uFeixesCobertura;
  uniform float uTiltRaio;
  varying vec2 vUv;
  ${GLSL_ATMOSFERA}

  float coluna(vec3 q) {
    // Seção alongada em e2: as colunas viram lâminas, que de cima se leem
    // como faixas paralelas ao azimute do sol.
    vec2 c = vec2(dot(q, uFeixesE1), dot(q, uFeixesE2) * 0.2) * uFeixesEscala + uTempo * vec2(0.011, 0.006);
    float n = ruido(c) * 0.65 + ruido(c * 2.3 + 7.1) * 0.35;
    float corte = 1.0 - uFeixesCobertura;
    return smoothstep(corte - 0.08, corte + 0.12, n);
  }

  void main() {
    vec4 saida = vec4(0.0);
    if (uTilt > 0.0) {
      vec2 px = 1.0 / uResolution;
      vec3 centro = texture2D(tScene, vUv + vec2(-0.5, -0.5) * px).rgb +
                    texture2D(tScene, vUv + vec2(0.5, -0.5) * px).rgb +
                    texture2D(tScene, vUv + vec2(-0.5, 0.5) * px).rgb +
                    texture2D(tScene, vUv + vec2(0.5, 0.5) * px).rgb;
      vec3 anel = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.7853982 + 0.3926991;
        anel += texture2D(tScene, vUv + vec2(cos(a), sin(a)) * uTiltRaio * px).rgb;
      }
      saida.rgb = centro * 0.1 + anel * 0.075;
    }
    if (uFeixesAtivo > 0.5) {
      float prof = min(uNear + texture2D(tDepth, vUv).x * (uFar - uNear), uFoco + 40.0);
      vec3 p = pontoMundo(vUv, prof);
      float trecho = min(prof - uNear, uFeixesAltura / max(0.2, -uCamDir.y));
      float tremor = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float soma = 0.0;
      for (int k = 0; k < 6; k++) {
        soma += coluna(p - uCamDir * (trecho * (float(k) + tremor) / 6.0));
      }
      saida.a = soma / 6.0;
    }
    gl_FragColor = saida;
  }
`;

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly quadScene = new THREE.Scene();
  readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly uniforms: Record<string, THREE.IUniform>;
  private target: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private cssW = 1;
  private cssH = 1;
  pixelPass = false;
  outline = false;
  scale = 100;
  dpr = 2;
  msaa = 0;
  private estiloPos: EstiloPos | null = null;
  private atmosfera: EstiloAtmosfera | null = null;
  /** Passe em meia resolução do estilo novo (tilt-shift + feixes). */
  private readonly meioScene = new THREE.Scene();
  private meioTarget: THREE.WebGLRenderTarget;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;

    this.uniforms = {
      tScene: { value: null },
      tDepth: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uOutline: { value: 1 },
      uRadius: { value: 3.2 },
      uThreshold: { value: 0.25 },
      uNear: { value: 1 },
      uFar: { value: 200 },
      uSlope: { value: 0.6 },
      uPixel: { value: 0 },
      uNiveis: { value: 6 },
      // ESTILO NOVO (E1, `dados/estilo.json` → `pos`): 0 = o passe de antes.
      uEstilo: { value: 0 },
      uFxaa: { value: 1 },
      uExposicao: { value: 1 },
      uBranco: { value: 2.6 },
      uContraste: { value: 1 },
      uSaturacao: { value: 1 },
      uLevantar: { value: 0 },
      uTintaSombra: { value: new THREE.Color(1, 1, 1) },
      uForcaSombra: { value: 0 },
      uTintaLuz: { value: new THREE.Color(1, 1, 1) },
      uForcaLuz: { value: 0 },
      uBrumaCor: { value: new THREE.Color(1, 1, 1) },
      uBrumaForca: { value: 0 },
      uBrumaIni: { value: 59 },
      uBrumaFim: { value: 76 },
      uLadoCor: { value: new THREE.Color(1, 1, 1) },
      uLadoForca: { value: 0 },
      /** Direção do sol na tela (x direita, y cima) × o quanto ele aparece. */
      uLadoDir: { value: new THREE.Vector2(0, 0) },
      uAspecto: { value: 1 },
      // ATMOSFERA (E2, `dados/estilo.json` → `atmosfera`). O passe em meia
      // resolução (`tMeio`) guarda a cena desfocada (tilt-shift) e, no alfa,
      // os feixes; a névoa baixa é analítica, no passe final.
      tMeio: { value: null },
      uMeioAtivo: { value: 0 },
      uFeixesAtivo: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uCamDir: { value: new THREE.Vector3(0, -1, 0) },
      uCamDireita: { value: new THREE.Vector3(1, 0, 0) },
      uCamCima: { value: new THREE.Vector3(0, 0, -1) },
      /** Meia largura e meia altura da vista ortográfica, em unidades de mundo. */
      uMeiaTela: { value: new THREE.Vector2(1, 1) },
      uFoco: { value: 60 },
      uTempo: { value: 0 },
      /** Cor dos feixes já multiplicada pela força do quadro (sol/lua, clima). */
      uFeixesCor: { value: new THREE.Color(0, 0, 0) },
      uFeixesE1: { value: new THREE.Vector3(1, 0, 0) },
      uFeixesE2: { value: new THREE.Vector3(0, 0, 1) },
      uFeixesEscala: { value: 0.1 },
      uFeixesAltura: { value: 10 },
      uFeixesCobertura: { value: 0.4 },
      uNevoaCor: { value: new THREE.Color(1, 1, 1) },
      uNevoaForca: { value: 0 },
      uNevoaTopo: { value: 0 },
      uNevoaDens: { value: 0.3 },
      uNevoaVar: { value: 0.5 },
      uNevoaEscala: { value: 0.07 },
      uTilt: { value: 0 },
      uTiltIni: { value: 3 },
      uTiltFim: { value: 9 },
      uTiltRaio: { value: 3 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tScene;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uOutline;
        uniform float uRadius;
        uniform float uThreshold;
        uniform float uNear;
        uniform float uFar;
        uniform float uSlope;
        uniform float uPixel;
        uniform float uNiveis;
        uniform float uEstilo;
        uniform float uFxaa;
        uniform float uExposicao;
        uniform float uBranco;
        uniform float uContraste;
        uniform float uSaturacao;
        uniform float uLevantar;
        uniform vec3 uTintaSombra;
        uniform float uForcaSombra;
        uniform vec3 uTintaLuz;
        uniform float uForcaLuz;
        uniform vec3 uBrumaCor;
        uniform float uBrumaForca;
        uniform float uBrumaIni;
        uniform float uBrumaFim;
        uniform vec3 uLadoCor;
        uniform float uLadoForca;
        uniform vec2 uLadoDir;
        uniform float uAspecto;
        uniform sampler2D tMeio;
        uniform float uMeioAtivo;
        uniform vec3 uFeixesCor;
        uniform vec3 uNevoaCor;
        uniform float uNevoaForca;
        uniform float uNevoaTopo;
        uniform float uNevoaDens;
        uniform float uNevoaVar;
        uniform float uNevoaEscala;
        uniform float uTiltIni;
        uniform float uTiltFim;
        varying vec2 vUv;
        ${GLSL_ATMOSFERA}

        float depthAt(vec2 uv) {
          return texture2D(tDepth, uv).x;
        }
        float lin(float d) {
          return uNear + d * (uFar - uNear);
        }
        vec3 lin2srgb(vec3 c) {
          return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
        }
        float bayer2(vec2 a) {
          a = floor(a);
          return fract(a.x / 2.0 + a.y * a.y * 0.75);
        }
        float bayer4(vec2 a) {
          return bayer2(0.5 * a) * 0.25 + bayer2(a);
        }

        const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
        float lumaP(vec3 c) {
          return sqrt(max(dot(c, LUMA), 0.0));
        }
        // FXAA leve (variante clássica de 9 amostras), na cor LINEAR da cena.
        vec3 fxaa(vec2 uv) {
          vec2 px = 1.0 / uResolution;
          vec3 cNW = texture2D(tScene, uv + vec2(-1.0, -1.0) * px).rgb;
          vec3 cNE = texture2D(tScene, uv + vec2(1.0, -1.0) * px).rgb;
          vec3 cSW = texture2D(tScene, uv + vec2(-1.0, 1.0) * px).rgb;
          vec3 cSE = texture2D(tScene, uv + vec2(1.0, 1.0) * px).rgb;
          vec3 cM = texture2D(tScene, uv).rgb;
          float lNW = lumaP(cNW);
          float lNE = lumaP(cNE);
          float lSW = lumaP(cSW);
          float lSE = lumaP(cSE);
          float lM = lumaP(cM);
          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
          float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin < max(0.03, lMax * 0.125)) return cM;
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
          float reduz = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduz);
          dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * px;
          vec3 a = 0.5 * (texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
                          texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv - dir * 0.5).rgb +
                                     texture2D(tScene, uv + dir * 0.5).rgb);
          float lB = lumaP(b);
          return (lB < lMin || lB > lMax) ? a : b;
        }

        void main() {
          bool novo = uEstilo > 0.5;
          vec3 col = (novo && uFxaa > 0.5 && uPixel < 0.5) ? fxaa(vUv) : texture2D(tScene, vUv).rgb;

          if (novo) {
            // Tilt-shift (E2): longe do foco em profundidade, mistura a cena
            // desfocada do passe em meia resolução; o alfa dele são os feixes.
            float dCru = depthAt(vUv);
            float prof = lin(dCru);
            float feixe = 0.0;
            if (uMeioAtivo > 0.5) {
              vec4 meio = texture2D(tMeio, vUv);
              col = mix(col, meio.rgb, smoothstep(uTiltIni, uTiltFim, abs(prof - uFoco)) * uTilt);
              feixe = meio.a;
            }
            // Bruma por profundidade (topo da tela = mais longe) e o brilho
            // quente do lado de onde vem o sol; cores já acompanham dia/noite.
            float bruma = smoothstep(uBrumaIni, uBrumaFim, prof) * uBrumaForca;
            col = mix(col, uBrumaCor, bruma);
            // Névoa baixa (E2): uma camada até uNevoaTopo no mundo; o raio
            // atravessa mais névoa onde o chão está mais baixo. Manchas de ruído
            // presas ao chão, à deriva bem lenta.
            if (uNevoaForca > 0.0 && dCru < 0.9999) {
              vec3 pm = pontoMundo(vUv, prof);
              float dentro = max(0.0, uNevoaTopo - pm.y) / max(0.2, -uCamDir.y);
              float nevoa = 1.0 - exp(-uNevoaDens * dentro);
              vec2 pn = pm.xz * uNevoaEscala + uTempo * vec2(0.021, 0.013);
              float n = ruido(pn) * 0.7 + ruido(pn * 2.7 + 3.1) * 0.3;
              float mancha = mix(1.0 - uNevoaVar, 1.0, smoothstep(0.3, 0.75, n));
              col = mix(col, uNevoaCor, nevoa * mancha * uNevoaForca);
            }
            vec2 p = (vUv - 0.5) * vec2(uAspecto, 1.0);
            float lado = smoothstep(-0.25, 0.85, dot(p, uLadoDir));
            col += uLadoCor * lado * lado * uLadoForca;
            // Feixes de luz (aditivos), mais fortes do lado de onde vem o sol.
            col += uFeixesCor * feixe * (0.45 + 0.55 * lado);
            // Exposição + Reinhard estendido na luminância (preserva o matiz).
            col *= uExposicao;
            float L = max(dot(col, LUMA), 1e-5);
            float Lt = L * (1.0 + L / (uBranco * uBranco)) / (1.0 + L);
            col *= Lt / L;
          }

          if (uOutline > 0.5) {
            vec2 px = 1.0 / uResolution;
            float c = lin(depthAt(vUv));
            float gx = abs(lin(depthAt(vUv + vec2(px.x, 0.0))) - lin(depthAt(vUv - vec2(px.x, 0.0))));
            float gy = abs(lin(depthAt(vUv + vec2(0.0, px.y))) - lin(depthAt(vUv - vec2(0.0, px.y))));
            float slope = max(gx, gy);
            float edge = 0.0;
            for (int i = 0; i < 12; i++) {
              float a = float(i) * 6.2831853 / 12.0;
              vec2 dir = vec2(cos(a), sin(a));
              float d1 = lin(depthAt(vUv + dir * uRadius * px));
              float d2 = lin(depthAt(vUv + dir * uRadius * 0.55 * px));
              float e1 = (c - d1) - slope * uSlope;
              float e2 = (c - d2) - slope * uSlope * 0.55;
              edge = max(edge, smoothstep(uThreshold, uThreshold * 2.2, e1));
              edge = max(edge, smoothstep(uThreshold, uThreshold * 2.2, e2));
            }
            col = mix(col, vec3(0.055, 0.045, 0.085), edge * 0.92);
          }

          vec3 srgb = lin2srgb(col);
          if (novo) {
            float l = dot(srgb, LUMA);
            srgb = mix(vec3(l), srgb, uSaturacao);
            // Contraste nos meios-tons; os escuros (noite) não afundam.
            float kc = mix(1.0, uContraste, smoothstep(0.06, 0.35, l));
            srgb = (srgb - 0.45) * kc + 0.45;
            srgb = clamp(srgb, 0.0, 1.0);
            l = dot(srgb, LUMA);
            // Sombra colorida (verde-azulada) e luz quente, preservando o brilho.
            float ws = 1.0 - smoothstep(0.05, 0.5, l);
            float wl = smoothstep(0.5, 0.95, l);
            vec3 ts = uTintaSombra / max(dot(uTintaSombra, LUMA), 1e-3);
            vec3 tl = uTintaLuz / max(dot(uTintaLuz, LUMA), 1e-3);
            srgb = mix(srgb, srgb * ts, ws * uForcaSombra);
            srgb = mix(srgb, srgb * tl, wl * uForcaLuz);
            // Preto nunca é preto: o piso sobe na cor da sombra.
            srgb = uTintaSombra * uLevantar + srgb * (1.0 - uLevantar);
            srgb = clamp(srgb, 0.0, 1.0);
          }
          if (uPixel > 0.5) {
            float d = (bayer4(vUv * uResolution) - 0.5) * 0.55 / uNiveis;
            srgb = floor(clamp(srgb + d, 0.0, 1.0) * uNiveis + 0.001) / uNiveis;
          }
          gl_FragColor = vec4(srgb, 1.0);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geo, this.material);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    const meioMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: this.material.vertexShader,
      fragmentShader: FRAG_MEIO,
    });
    const meioQuad = new THREE.Mesh(geo, meioMat);
    meioQuad.frustumCulled = false;
    this.meioScene.add(meioQuad);
    this.meioTarget = this.makeMeio(1, 1);

    this.target = this.makeTarget(1, 1);
    this.resize(1, 1);
  }

  private makeTarget(w: number, h: number): THREE.WebGLRenderTarget {
    const depth = new THREE.DepthTexture(w, h);
    depth.format = THREE.DepthFormat;
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    const target = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: depth,
      depthBuffer: true,
      stencilBuffer: false,
      samples: this.msaa,
    });
    target.texture.minFilter = this.pixelPass ? THREE.NearestFilter : THREE.LinearFilter;
    target.texture.magFilter = this.pixelPass ? THREE.NearestFilter : THREE.LinearFilter;
    target.texture.generateMipmaps = false;
    return target;
  }

  private makeMeio(w: number, h: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, stencilBuffer: false });
    t.texture.minFilter = THREE.LinearFilter;
    t.texture.magFilter = THREE.LinearFilter;
    t.texture.generateMipmaps = false;
    return t;
  }

  resize(cssW: number, cssH: number): void {
    this.cssW = Math.max(1, Math.round(cssW));
    this.cssH = Math.max(1, Math.round(cssH));
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.cssW, this.cssH, false);

    const buf = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(buf);
    let w: number;
    let h: number;
    if (this.pixelPass) {
      h = 640;
      w = Math.max(1, Math.round((h * buf.x) / Math.max(1, buf.y)));
    } else {
      const s = this.scale / 100;
      w = Math.max(1, Math.round(buf.x * s));
      h = Math.max(1, Math.round(buf.y * s));
    }

    const old = this.target;
    this.target = this.makeTarget(w, h);
    if (old) {
      old.depthTexture?.dispose();
      old.dispose();
    }
    this.meioTarget.dispose();
    this.meioTarget = this.makeMeio(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
    this.uniforms.tMeio.value = this.meioTarget.texture;
    this.uniforms.tScene.value = this.target.texture;
    this.uniforms.tDepth.value = this.target.depthTexture;
    (this.uniforms.uResolution.value as THREE.Vector2).set(w, h);
    this.uniforms.uOutline.value = this.outline ? 1 : 0;
    this.uniforms.uRadius.value = this.pixelPass ? 1.15 : 3.2;
    this.uniforms.uPixel.value = this.pixelPass ? 1 : 0;
  }

  /** Liga o estilo novo (E1) no passe; desligado, o passe é o de antes. */
  setEstilo(on: boolean): void {
    this.uniforms.uEstilo.value = on ? 1 : 0;
  }

  /** Números fixos do estilo novo (`dados/estilo.json` → `pos`). */
  configurarEstilo(p: EstiloPos): void {
    const u = this.uniforms;
    u.uFxaa.value = p.fxaa ? 1 : 0;
    u.uExposicao.value = p.exposicao;
    u.uBranco.value = p.branco;
    u.uContraste.value = p.contraste;
    u.uSaturacao.value = p.saturacao;
    u.uLevantar.value = p.levantarPreto;
    (u.uTintaSombra.value as THREE.Color).set(p.tintaSombra);
    u.uForcaSombra.value = p.forcaSombra;
    (u.uTintaLuz.value as THREE.Color).set(p.tintaLuz);
    u.uForcaLuz.value = p.forcaLuz;
    u.uBrumaForca.value = p.brumaForca;
    u.uLadoForca.value = p.luzLadoForca;
    this.estiloPos = p;
  }

  /** Números fixos da atmosfera do estilo novo (`dados/estilo.json` → `atmosfera`). */
  configurarAtmosfera(a: EstiloAtmosfera): void {
    const u = this.uniforms;
    u.uFeixesEscala.value = a.feixesEscala;
    u.uFeixesAltura.value = a.feixesAltura;
    u.uFeixesCobertura.value = a.feixesCobertura;
    u.uNevoaForca.value = a.nevoaForca;
    u.uNevoaDens.value = a.nevoaDensidade;
    u.uNevoaVar.value = a.nevoaVariacao;
    u.uNevoaEscala.value = a.nevoaEscala;
    u.uTiltRaio.value = a.tiltRaio;
    this.atmosfera = a;
  }

  /**
   * Por quadro: profundidade do foco (a bruma e o tilt-shift contam a partir
   * dele), luz da cena (bruma e névoa escurecem à noite), o sol na tela, a
   * câmera (os feixes e a névoa ficam presos ao mundo) e a força dos feixes.
   */
  atualizarEstilo(q: QuadroEstilo): void {
    const p = this.estiloPos;
    if (!p) return;
    const u = this.uniforms;
    u.uBrumaIni.value = q.distanciaFoco + p.brumaInicio;
    u.uBrumaFim.value = q.distanciaFoco + Math.max(p.brumaFim, p.brumaInicio + 0.5);
    (u.uBrumaCor.value as THREE.Color).set(p.brumaCor).multiply(q.luz);
    (u.uLadoCor.value as THREE.Color).set(p.luzLadoCor).multiplyScalar(Math.max(0, q.forcaSol));
    (u.uLadoDir.value as THREE.Vector2).set(q.ladoX, q.ladoY);
    const aspecto = this.cssW / Math.max(1, this.cssH);
    u.uAspecto.value = aspecto;

    const a = this.atmosfera;
    if (!a) return;
    const cam = q.camera;
    const m = cam.matrixWorld.elements;
    (u.uCamPos.value as THREE.Vector3).setFromMatrixPosition(cam.matrixWorld);
    (u.uCamDireita.value as THREE.Vector3).set(m[0], m[1], m[2]).normalize();
    (u.uCamCima.value as THREE.Vector3).set(m[4], m[5], m[6]).normalize();
    (u.uCamDir.value as THREE.Vector3).set(-m[8], -m[9], -m[10]).normalize();
    (u.uMeiaTela.value as THREE.Vector2).set(
      (cam.right - cam.left) / (2 * cam.zoom),
      (cam.top - cam.bottom) / (2 * cam.zoom)
    );
    u.uFoco.value = q.distanciaFoco;
    u.uTempo.value = q.tempo;

    // Seção dos feixes: dois eixos perpendiculares ao luminar.
    const e1 = u.uFeixesE1.value as THREE.Vector3;
    const e2 = u.uFeixesE2.value as THREE.Vector3;
    e1.set(q.solDir.z, 0, -q.solDir.x);
    if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
    e1.normalize();
    e2.crossVectors(e1, q.solDir).normalize();
    const feixes = u.uFeixesCor.value as THREE.Color;
    feixes.copy(q.feixes).multiplyScalar(a.feixesForca);
    u.uFeixesAtivo.value = Math.max(feixes.r, feixes.g, feixes.b) > 0.002 ? 1 : 0;

    // Névoa clara na luminância da luz (sem herdar o amarelo do sol).
    const luzLum = 0.2126 * q.luz.r + 0.7152 * q.luz.g + 0.0722 * q.luz.b;
    (u.uNevoaCor.value as THREE.Color).set(a.nevoaCor).multiplyScalar(luzLum);
    u.uNevoaTopo.value = q.focoY + a.nevoaAltura;

    const retrato = a.tiltRetrato + (1 - a.tiltRetrato) * THREE.MathUtils.smoothstep(aspecto, 0.85, 1.2);
    u.uTilt.value = this.pixelPass ? 0 : a.tiltForca * retrato;
    u.uTiltIni.value = a.tiltInicio;
    u.uTiltFim.value = Math.max(a.tiltFim, a.tiltInicio + 0.5);
  }

  setPixelPass(on: boolean): void {
    this.pixelPass = on;
    this.resize(this.cssW, this.cssH);
  }

  setOutline(on: boolean): void {
    this.outline = on;
    this.uniforms.uOutline.value = on ? 1 : 0;
  }

  setScale(scale: number): void {
    this.scale = scale;
    this.resize(this.cssW, this.cssH);
  }

  setMsaa(samples: number): void {
    this.msaa = samples;
    this.resize(this.cssW, this.cssH);
  }

  setDpr(dpr: number): void {
    this.dpr = dpr;
    this.resize(this.cssW, this.cssH);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.info.reset();
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(scene, camera);
    const u = this.uniforms;
    const meio = u.uEstilo.value > 0.5 && (u.uFeixesAtivo.value > 0.5 || u.uTilt.value > 0);
    u.uMeioAtivo.value = meio ? 1 : 0;
    if (meio) {
      this.renderer.setRenderTarget(this.meioTarget);
      this.renderer.render(this.meioScene, this.quadCamera);
    }
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  getSize(): { w: number; h: number; cssW: number; cssH: number; dpr: number } {
    return {
      w: this.target.width,
      h: this.target.height,
      cssW: this.cssW,
      cssH: this.cssH,
      dpr: this.dpr,
    };
  }

  getStats(): { calls: number; triangles: number } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }
}
