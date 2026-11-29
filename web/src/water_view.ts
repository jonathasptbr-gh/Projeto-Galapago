import * as THREE from 'three';
import type { Agua } from './sim/agua';

/**
 * Visual do CAMPO DE ÁGUA da sim: uma textura RGBA (profundidade, fluxo,
 * umidade) sobre o mapa. Células secas são descartadas no shader; o riacho e
 * as poças dos tiros aparecem no mesmo plano. A malha plana fica acima do
 * nível 1 para as poças em terra não serem cobertas pelo terreno.
 */
export class WaterView {
  readonly mesh: THREE.Mesh;
  private readonly tex: THREE.DataTexture;
  private readonly data: Uint8Array;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private lastVersion = -1;

  constructor(scene: THREE.Scene, agua: Agua, x0: number, z0: number) {
    const w = agua.largura;
    const h = agua.altura;
    this.data = new Uint8Array(w * h * 4);
    this.tex = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapS = THREE.ClampToEdgeWrapping;
    this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.needsUpdate = true;

    this.uniforms = {
      uField: { value: this.tex },
      uOrigin: { value: new THREE.Vector2(x0, z0) },
      uSize: { value: new THREE.Vector2(w, h) },
      uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        uniform sampler2D uField;
        uniform vec2 uOrigin;
        uniform vec2 uSize;
        uniform float uTime;
        varying vec3 vWorld;
        void main() {
          vec2 uv = (vWorld.xz - uOrigin) / uSize;
          if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
          vec4 c = texture2D(uField, uv);
          float depth = c.r / 255.0 * 0.5;
          if (depth < 0.006) discard;
          vec2 flow = (c.gb - 0.5) * 2.0;
          float ripple = sin(vWorld.z * 5.0 - uTime * 3.0 + flow.y * 4.0 + sin(vWorld.x * 3.0) * 0.7);
          vec3 deep = vec3(0.03, 0.20, 0.28);
          vec3 shallow = vec3(0.18, 0.55, 0.62);
          vec3 foam = vec3(0.78, 0.95, 0.95);
          vec3 col = mix(deep, shallow, clamp(depth / 0.32, 0.0, 1.0));
          col = mix(col, foam, smoothstep(0.72, 0.98, ripple) * 0.18 + (1.0 - smoothstep(0.0, 0.08, depth)) * 0.4);
          float wet = clamp(c.a / 255.0 + 0.15, 0.0, 1.0);
          gl_FragColor = vec4(col, 0.62 + 0.22 * wet);
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(x0 + w / 2, 0.43, z0 + h / 2);
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.update(agua, 0);
  }

  update(agua: Agua, time: number): void {
    this.uniforms.uTime.value = time;
    if (agua.versao === this.lastVersion) return;
    this.lastVersion = agua.versao;
    const w = agua.largura;
    const h = agua.altura;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = agua.campo({ x, y });
        const i = (y * w + x) * 4;
        this.data[i] = Math.max(0, Math.min(255, Math.round(c.agua * 2.0 * 255)));
        this.data[i + 1] = Math.max(0, Math.min(255, Math.round((c.fluxo.x * 0.5 + 0.5) * 255)));
        this.data[i + 2] = Math.max(0, Math.min(255, Math.round((c.fluxo.y * 0.5 + 0.5) * 255)));
        this.data[i + 3] = Math.max(0, Math.min(255, Math.round(c.umidade * 255)));
      }
    }
    this.tex.needsUpdate = true;
  }
}
