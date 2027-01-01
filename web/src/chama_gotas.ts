/**
 * ENSAIO: A CHAMA DE GOTAS (a ideia do operador). Poucas gotas grandes de fogo com lugar no mundo, soltas pelo mapa do volume e levadas por
 * um ar que sobe e enrola. Cada uma soma a grossura dela ao quadro pequeno; a cor, a beira e o relevo saem da grossura somada, e assim
 * elas se fundem num líquido só.
 */
import * as THREE from 'three';
import type { MapaDoVolume } from './sim/chama_volume';
import { POR_METRO } from './sim/chama_volume';
import { Rng } from './sim/rng';

const MAX = 1400, CAMPOS = 9; // x, y, z, vy, idade, vida, raio, calor, sorte
const RESOLVE = `precision highp float;
precision highp sampler2D;
uniform sampler2D tG, tB, tFumo, tFumoF;
uniform vec2 uPasso;
uniform vec3 uLuz;
in vec2 vU;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
void main() {
  vec4 g = texture(tG, vU), s = texture(tFumo, vU), sf = texture(tFumoF, vU);
  float e = texture(tG, vU - vec2(1.5, 0.0) * uPasso).r - texture(tG, vU + vec2(1.5, 0.0) * uPasso).r, v = texture(tG, vU - vec2(0.0, 1.5) * uPasso).r - texture(tG, vU + vec2(0.0, 1.5) * uPasso).r;
  float a = smoothstep(0.1, 0.34, g.r), t = g.g / max(g.r, 1e-3), fundo = g.b / max(g.r, 1e-3);
  // O relevo: a grossura é a altura, e a beira dela vira para o lado, mais fria.
  float vira = 1.0 - 1.0 / sqrt(1.0 + 5.0 * (e * e + v * v));
  float c = clamp(t * (0.34 + 0.62 * (1.0 - exp(-1.3 * g.r))) - 0.35 * vira + 0.05 * v, 0.08, 0.8);
  vec3 k = texture(tB, vec2(c, 0.5)).rgb, fumaca = s.b * mix(vec3(dot(uLuz, vec3(0.3, 0.59, 0.11))), uLuz, 0.17) + vec3(1.0, 0.24, 0.035) * sf.b;
  float n = clamp(s.a, 0.0, 1.0) * (1.0 - 0.6 * a), fs = sf.r / max(sf.a, 1e-3);
  float frente = a > 0.01 ? smoothstep(0.3, -0.3, fs - fundo) : 1.0, nf = n * frente, nt = n * (1.0 - frente) * (1.0 - a);
  float A = nf + (1.0 - nf) * a + nt;
  oCor = vec4(fumaca * (nf + nt) + (1.0 - nf) * a * k * k, A);
  oFundo = vec4(fs * (nf + nt) + fundo * (1.0 - nf) * a, nf + nt, 0.0, A);
}`;

export function criarChamaGotas(U: Record<string, THREE.IUniform>) {
  const G = new Float32Array(MAX * CAMPOS), sorte = new Rng(0x60f0), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage), B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iA', A);
  geo.setAttribute('iB', B);
  const gotas = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    name: 'chama-gotas', glslVersion: THREE.GLSL3, uniforms: { tR: U.tR }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `in vec4 iA, iB; out vec2 vP; out vec4 vD; void main() { vec4 m = viewMatrix * vec4(iA.xyz, 1.0); vP = position.xy; vD = vec4(iB.x, iB.y, -m.z, iA.w); vec2 cima = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy + vec2(0.0, 1e-3));
      vec2 q = position.xy * vec2(1.0, iB.z); m.xy += (vec2(cima.y, -cima.x) * q.x + cima * q.y) * iA.w; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform sampler2D tR; in vec2 vP; in vec4 vD; layout(location = 0) out vec4 o; void main() { vec2 w = texture(tR, vP * 0.16 + vD.y * 7.0).rg - 0.5; vec2 p = vP + w * 0.55 * (1.0 - dot(vP, vP)); float d = 1.0 - dot(p, p) * 1.12; if (d <= 0.0 || dot(vP, vP) > 1.0) discard; float g = d * d * vD.w * 2.2; o = vec4(g, g * vD.x, g * vD.z, 0.0); }`,
  }));
  gotas.frustumCulled = false;
  const cena = new THREE.Scene(), cenaR = new THREE.Scene();
  cena.add(gotas);
  const alvo = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const UR = { tG: { value: alvo.texture }, tB: U.tB, tFumo: { value: null as THREE.Texture | null }, tFumoF: { value: null as THREE.Texture | null }, uPasso: { value: new THREE.Vector2() }, uLuz: U.uLuz };
  const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.RawShaderMaterial({
    name: 'chama-gotas-corpo', glslVersion: THREE.GLSL3, uniforms: UR, fragmentShader: RESOLVE, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'in vec3 position; out vec2 vU; void main() { vU = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  }));
  quad.frustumCulled = false;
  cenaR.add(quad);
  let n = 0, antes = -1;

  function andar(mapa: MapaDoVolume, tempo: number, vento: { x: number; y: number }): void {
    const dt = Math.min(0.1, Math.max(0, tempo - antes));
    antes = tempo;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const p = i * CAMPOS;
      if ((G[p + 4] += dt) >= G[p + 5]) continue;
      const [x, y, z] = [G[p], G[p + 1], G[p + 2]], s = tempo * 1.3;
      G[p] += dt * (0.55 * Math.sin(z * 2.3 + y * 1.7 - s * 2) + 0.35 * Math.sin(y * 3.1 + s * 3) + vento.x * 0.6);
      G[p + 2] += dt * (0.55 * Math.sin(x * 2.1 - y * 1.9 + s * 1.7) + 0.35 * Math.cos(y * 2.7 - s * 2.6) + vento.y * 0.6);
      G[p + 1] += dt * G[p + 3];
      if (k !== i) G.copyWithin(k * CAMPOS, p, p + CAMPOS);
      k++;
    }
    n = k;
    // Cada ponto quente do mapa solta gotas na medida do calor: no pé, baixas e gordas; umas poucas sobem até a ponta.
    const W = mapa.largura;
    for (let b = 0; b < mapa.altura; b++) for (let a = 0; a < W; a++) for (const folha of [mapa.baixo, mapa.copa]) {
      const p = (b * W + a) * 4, q = folha[p + 2];
      if (q < 0.08 || n >= MAX || sorte.next() > q * dt * 4.2) continue;
      const copa = folha === mapa.copa, H = copa ? folha[p + 3] + folha[p + 1] * 0.6 : folha[p + 1], alta = sorte.next() ** 2.2, vida = 0.45 + 0.35 * sorte.next(), o = n++ * CAMPOS;
      G[o] = mapa.origem[0] + (a + sorte.next()) / POR_METRO;
      G[o + 1] = mapa.yBase + folha[p] + (copa ? folha[p + 1] * (sorte.next() * 1.5 - 0.9) : 0.05);
      G[o + 2] = mapa.origem[1] + (b + sorte.next()) / POR_METRO;
      G[o + 3] = (H * (0.35 + 1.1 * alta)) / vida;
      G[o + 4] = 0; G[o + 5] = vida; G[o + 6] = (0.24 + 0.2 * sorte.next()) * (0.75 + 0.25 * H); G[o + 7] = q; G[o + 8] = sorte.next();
    }
  }
  return {
    quantas: () => n,
    pintar(r: THREE.WebGLRenderer, cam: THREE.Camera, mapa: MapaDoVolume, base: readonly [number, number, number], tempo: number, vento: { x: number; y: number }, fumo: THREE.WebGLRenderTarget, para: THREE.WebGLRenderTarget): void {
      andar(mapa, tempo, vento);
      for (let i = 0; i < n; i++) {
        const p = i * CAMPOS, u = G[p + 4] / G[p + 5], raio = G[p + 6] * Math.min(1, 0.45 + u * 4) * (1 - 0.75 * u * u);
        A.array.set([G[p] - base[0], G[p + 1] - base[1], G[p + 2] - base[2], raio], i * 4);
        B.array.set([(0.62 + 0.38 * G[p + 7]) * (1 - 0.5 * u), G[p + 8], 1.25 + 0.9 * u, 0], i * 4);
      }
      A.needsUpdate = B.needsUpdate = true;
      geo.instanceCount = n;
      if (alvo.width !== para.width || alvo.height !== para.height) alvo.setSize(para.width, para.height);
      UR.uPasso.value.set(1 / para.width, 1 / para.height);
      [UR.tFumo.value, UR.tFumoF.value] = fumo.textures;
      r.setRenderTarget(alvo); r.render(cena, cam);
      r.setRenderTarget(para); r.render(cenaR, cam);
    },
  };
}
