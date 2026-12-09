import * as THREE from 'three';
import type { EstiloPos } from './estilo';

export interface Quality {
  pixelPass: boolean;
  outline: boolean;
  shadow: number;
  scale: number;
  msaa: number;
  dpr: number;
}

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
        varying vec2 vUv;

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
            // Bruma por profundidade (topo da tela = mais longe) e o brilho
            // quente do lado de onde vem o sol; cores já acompanham dia/noite.
            float prof = lin(depthAt(vUv));
            float bruma = smoothstep(uBrumaIni, uBrumaFim, prof) * uBrumaForca;
            col = mix(col, uBrumaCor, bruma);
            vec2 p = (vUv - 0.5) * vec2(uAspecto, 1.0);
            float lado = smoothstep(-0.25, 0.85, dot(p, uLadoDir));
            col += uLadoCor * lado * lado * uLadoForca;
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

  /**
   * Por quadro: profundidade do foco (a bruma conta a partir dele), luz da
   * cena (a bruma e o brilho do lado escurecem à noite) e o sol na tela.
   */
  atualizarEstilo(
    distanciaFoco: number,
    luz: THREE.Color,
    ladoX: number,
    ladoY: number,
    forcaSol: number
  ): void {
    const p = this.estiloPos;
    if (!p) return;
    const u = this.uniforms;
    u.uBrumaIni.value = distanciaFoco + p.brumaInicio;
    u.uBrumaFim.value = distanciaFoco + Math.max(p.brumaFim, p.brumaInicio + 0.5);
    (u.uBrumaCor.value as THREE.Color).set(p.brumaCor).multiply(luz);
    (u.uLadoCor.value as THREE.Color).set(p.luzLadoCor).multiplyScalar(Math.max(0, forcaSol));
    (u.uLadoDir.value as THREE.Vector2).set(ladoX, ladoY);
    u.uAspecto.value = this.cssW / Math.max(1, this.cssH);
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
