import * as THREE from 'three';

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

        void main() {
          vec3 col = texture2D(tScene, vUv).rgb;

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
