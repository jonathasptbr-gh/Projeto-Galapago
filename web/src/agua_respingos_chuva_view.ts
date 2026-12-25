import * as THREE from 'three';
import aguaJson from '../../dados/agua.json';
import { regiaoDaCamera } from './agua_relevo_view';
import {
  CampoDaLamina, GOTAS_POR_PINGO, MARGEM_RESPINGO, MAX_GOTAS_CHUVA, PASSO_DO_LUGAR, QUEDAS_ATE_REPETIR,
  gotasNaCaixa, ladoDaCaixa, type MalhaDaLamina,
} from './sim/agua_respingos_chuva';
import { chuvaQueCai } from './sim/chuva_agua';
import { RESOLUCAO_RELEVO } from './sim/mapa/relevo';
import { Rng } from './sim/rng';

const CFG = aguaJson.respingos_chuva;
/** De quanto em quanto (s) se confere se as malhas de rio e lago trocaram. */
const CONFERIR_S = 0.25;
const f = (v: number): string => v.toFixed(7);

const VERTICE = `
attribute vec4 pingo;
uniform sampler2D tLamina;
uniform vec4 uCaixa;
uniform vec4 uCentro;
uniform float uTempo;
uniform float uAltura;
varying float vAlfa;
#include <fog_pars_vertex>
// [altura, margem] da água desenhada: a mesma conta de CampoDaLamina.em.
vec2 lamina(vec2 p) {
  vec2 q = (p - uCaixa.xy) * uCaixa.z;
  ivec2 i = ivec2(floor(q));
  ivec2 n = textureSize(tLamina, 0);
  if (i.x < 0 || i.y < 0 || i.x >= n.x - 1 || i.y >= n.y - 1) return vec2(0.0, -2.0);
  vec2 t = q - vec2(i);
  vec2 a = texelFetch(tLamina, i, 0).xy, b = texelFetch(tLamina, i + ivec2(1, 0), 0).xy;
  vec2 c = texelFetch(tLamina, i + ivec2(0, 1), 0).xy, d = texelFetch(tLamina, i + ivec2(1, 1), 0).xy;
  vec4 w = vec4((1.0 - t.x) * (1.0 - t.y), t.x * (1.0 - t.y), (1.0 - t.x) * t.y, t.x * t.y);
  vec4 m = vec4(a.y, b.y, c.y, d.y);
  vec4 molhado = w * step(0.0001, m);
  float peso = dot(molhado, vec4(1.0));
  return peso > 0.0 ? vec2(dot(molhado, vec4(a.x, b.x, c.x, d.x)) / peso, dot(w, m)) : vec2(0.0, -2.0);
}
void main() {
  // Fora da tela: o ponto sem água não gera fragmento.
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vAlfa = 0.0;
  // pingo: lugar (xy) e instante (z) do pingo; w = gota (inteiro) + sorteio dela.
  float dura = mix(${f(CFG.dura_s[0])}, ${f(CFG.dura_s[1])}, fract(pingo.z * 7.31));
  float relogio = uTempo / dura + pingo.z;
  float queda = floor(relogio), vida = relogio - queda;
  vec2 lado = uCentro.zw;
  vec2 p = fract(pingo.xy + mod(queda, ${QUEDAS_ATE_REPETIR}.0) * vec2(${f(PASSO_DO_LUGAR[0])}, ${f(PASSO_DO_LUGAR[1])})) * lado;
  p += lado * floor((uCentro.xy - p) / lado + 0.5);
  vec2 agua = lamina(p);
  if (agua.y >= ${f(MARGEM_RESPINGO[0])}) {
    float sorte = fract(pingo.w);
    float rumo = 6.2831853 * (floor(pingo.w) / ${GOTAS_POR_PINGO}.0 + pingo.x + 0.25 * sorte);
    float cabe = 0.35 + 0.65 * smoothstep(${f(MARGEM_RESPINGO[0])}, ${f(MARGEM_RESPINGO[1])}, agua.y);
    float sobe = mix(${f(CFG.salto[0])}, ${f(CFG.salto[1])}, sorte * sorte) * cabe;
    p += vec2(cos(rumo), sin(rumo)) * (${f(CFG.espalha)} * (0.4 + 0.6 * sorte) * cabe * vida);
    vec4 mvPosition = viewMatrix * vec4(p.x, agua.x + 0.01 + sobe * 4.0 * vida * (1.0 - vida), p.y, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float tamanho = mix(${f(CFG.tamanho[0])}, ${f(CFG.tamanho[1])}, 1.0 - sorte);
    gl_PointSize = clamp(tamanho * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w, 2.0, max(2.0, uAltura * ${f(CFG.tamanho_max_tela)}));
    vAlfa = ${f(CFG.opacidade)} * (1.0 - 0.6 * vida * vida);
    #include <fog_vertex>
  }
}`;

const FRAGMENTO = `
uniform vec3 uLuz;
varying float vAlfa;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(vec3(1.15, 1.26, 1.32) * uLuz, vAlfa);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** O que os respingos leem do quadro. */
export interface QuadroRespingosChuva {
  /** A chuva líquida do clima (0..1). */
  chuva: number;
  tempo: number;
  /** A janela da água. */
  janela: { origem: readonly [number, number]; largura: number; altura: number };
  camera: THREE.OrthographicCamera;
  /** Altura (u) do foco da câmera, onde se mede o que ela mostra. */
  yFoco: number;
  /** O grupo dos chunks (as malhas `lago_rio`) e a malha das poças e da cheia. */
  chunks: THREE.Object3D;
  grade: THREE.Mesh | null;
  /** Peso da cheia no desenho (0..1): na metade, a lâmina fixa deixa de valer. */
  pesoCheia: number;
  /** Fração da quantidade cheia (perfil de qualidade). */
  escala: number;
  /** Altura, em pixels, do alvo em que a cena é desenhada. */
  alturaPixels: number;
  luz: THREE.Color;
}

const malhaDe = (geo: THREE.BufferGeometry): MalhaDaLamina => ({
  posicao: geo.getAttribute('position').array, margem: geo.getAttribute('margemAgua').array, cor: geo.getAttribute('color').array,
});

/**
 * Os respingos da chuva na água: um `Points` só, de buffer fixo; o salto é do
 * shader. A CPU só copia as malhas da água para a textura quando elas trocam.
 */
export class RespingosChuvaView {
  readonly pontos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private campo: CampoDaLamina | null = null;
  private readonly fixas: THREE.BufferGeometry[] = [];
  private grade: THREE.BufferGeometry | null = null;
  private fixaVale = true;
  private conferido = -Infinity;

  constructor(scene: THREE.Scene) {
    const sorteio = new Rng(20261225);
    const pingo = new Float32Array(MAX_GOTAS_CHUVA * 4);
    for (let i = 0; i < MAX_GOTAS_CHUVA; i += GOTAS_POR_PINGO) {
      const x = sorteio.next(), z = sorteio.next(), fase = sorteio.next();
      for (let g = 0; g < GOTAS_POR_PINGO; g++) pingo.set([x, z, fase, g + 0.98 * sorteio.next()], (i + g) * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('pingo', new THREE.BufferAttribute(pingo, 4));
    geo.setDrawRange(0, MAX_GOTAS_CHUVA);
    this.pontos = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: {
        tLamina: { value: null }, uCaixa: { value: new THREE.Vector4() }, uCentro: { value: new THREE.Vector4(0, 0, 1, 1) },
        uTempo: { value: 0 }, uAltura: { value: 1 }, uLuz: { value: new THREE.Color(1, 1, 1) },
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      },
      vertexShader: VERTICE, fragmentShader: FRAGMENTO,
    }));
    this.pontos.name = 'particulas_respingos_chuva';
    this.pontos.frustumCulled = false;
    this.pontos.renderOrder = 4; // Depois das lâminas (2 e 3).
    this.pontos.visible = false;
    scene.add(this.pontos);
  }

  atualizar(q: QuadroRespingosChuva | null): void {
    this.pontos.visible = false;
    if (!q || chuvaQueCai(q.chuva) <= 0) return;
    const r = regiaoDaCamera(q.camera, q.yFoco, q.janela.origem, q.janela.largura, q.janela.altura);
    const lx = ladoDaCaixa(r.x1 - r.x0), lz = ladoDaCaixa(r.z1 - r.z0), n = gotasNaCaixa(q.chuva, lx * lz, q.escala);
    if (n === 0) return;
    this.pontos.visible = true;
    this.pontos.geometry.setDrawRange(0, n);
    this.pintar(q);
    const u = this.pontos.material.uniforms, [ox, oz] = q.janela.origem;
    u.uCentro.value.set(ox + (r.x0 + r.x1) / 2, oz + (r.z0 + r.z1) / 2, lx, lz);
    u.uTempo.value = q.tempo;
    u.uAltura.value = q.alturaPixels;
    u.uLuz.value.copy(q.luz);
  }

  /** Leva as malhas da água à textura, só quando alguma trocou. */
  private pintar(q: QuadroRespingosChuva): void {
    const { origem, largura, altura } = q.janela, u = this.pontos.material.uniforms;
    let campo = this.campo, mudou = false;
    if (!campo || campo.origem[0] !== origem[0] || campo.origem[1] !== origem[1]
      || campo.lado !== largura * RESOLUCAO_RELEVO + 1 || campo.linhas !== altura * RESOLUCAO_RELEVO + 1) {
      campo = this.campo = new CampoDaLamina([origem[0], origem[1]], largura, altura, RESOLUCAO_RELEVO);
      (u.tLamina.value as THREE.Texture | null)?.dispose();
      const t = u.tLamina.value = new THREE.DataTexture(campo.dados, campo.lado, campo.linhas, THREE.RGFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      u.uCaixa.value.set(origem[0], origem[1], RESOLUCAO_RELEVO, 0);
      this.conferido = -Infinity;
      this.fixas.length = 0;
      mudou = true;
    }
    if (Math.abs(q.tempo - this.conferido) >= CONFERIR_S) {
      this.conferido = q.tempo;
      if (this.trocouFixa(q.chunks)) {
        campo.pintarFixas(this.fixas.map(malhaDe));
        mudou = true;
      }
    }
    const grade = q.grade?.visible ? q.grade.geometry : null, fixaVale = q.pesoCheia < 0.5;
    if (!mudou && grade === this.grade && fixaVale === this.fixaVale) return;
    this.grade = grade;
    this.fixaVale = fixaVale;
    campo.pintarGrade(grade && malhaDe(grade), fixaVale);
    u.tLamina.value.needsUpdate = true;
  }

  /** Refaz a lista das malhas de rio e lago na cena; diz se alguma entrou, saiu ou trocou. */
  private trocouFixa(chunks: THREE.Object3D): boolean {
    const antes = this.fixas;
    let n = 0, trocou = false;
    for (const chunk of chunks.children) {
      if (!chunk.visible) continue;
      for (const o of chunk.children) {
        if (o.name !== 'lago_rio') continue;
        const geo = (o as THREE.Mesh).geometry;
        if (antes[n] !== geo) { antes[n] = geo; trocou = true; }
        n++;
      }
    }
    if (antes.length !== n) { antes.length = n; trocou = true; }
    return trocou;
  }
}
