import * as THREE from 'three';
import {
  CFG_RESPINGOS_CHUVA as CFG, CampoDaLamina, GOTAS_POR_PINGO, LADO_LADRILHO, MARGEM_RESPINGO, MAX_GOTAS_LADRILHO, MAX_LADRILHOS,
  PASSO_DO_LUGAR, QUEDAS_ATE_REPETIR, gotasNoLadrilho, sorteioDoLadrilho, type LadrilhoComAgua, type MalhaDaLamina,
} from './sim/agua_respingos_chuva';
import { chuvaQueCai } from './sim/chuva_agua';
import { RESOLUCAO_RELEVO } from './sim/mapa/relevo';
import { ORCAMENTO } from './sim/ritmo_quadros';
import { Rng } from './sim/rng';

/** De quanto em quanto (s) se confere se as malhas da água trocaram (na cheia, a das poças troca sem parar). */
const CONFERIR_S = 0.5;
/** Folga (u) em volta do ladrilho: a gota espalha e salta para fora dele. */
const FOLGA_LADRILHO = 0.35;
const f = (v: number): string => v.toFixed(7);

const VERTICE = `
attribute vec4 pingo;
attribute vec4 ladrilho;
uniform sampler2D tLamina;
uniform vec4 uCaixa;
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
  // pingo: lugar (xy) e instante (z) do pingo; w = gota (inteiro) + sorteio dela. ladrilho: canto (xy) e sorteio (zw).
  float dura = mix(${f(CFG.dura_s[0])}, ${f(CFG.dura_s[1])}, fract(pingo.z * 7.31));
  float relogio = uTempo / dura + fract(pingo.z + ladrilho.z + ladrilho.w);
  float queda = floor(relogio), vida = relogio - queda;
  vec2 p = ladrilho.xy + ${f(LADO_LADRILHO)} * fract(pingo.xy + ladrilho.zw + mod(queda, ${QUEDAS_ATE_REPETIR}.0) * vec2(${f(PASSO_DO_LUGAR[0])}, ${f(PASSO_DO_LUGAR[1])}));
  vec2 agua = lamina(p);
  if (agua.y >= ${f(MARGEM_RESPINGO[0])}) {
    float sorte = fract(pingo.w);
    float rumo = 6.2831853 * (floor(pingo.w) / ${GOTAS_POR_PINGO}.0 + pingo.x + 0.25 * sorte);
    float cabe = 0.35 + 0.65 * smoothstep(${f(MARGEM_RESPINGO[0])}, ${f(MARGEM_RESPINGO[1])}, agua.y);
    float sobe = mix(${f(CFG.salto[0])}, ${f(CFG.salto[1])}, sorte * sorte) * cabe;
    p += vec2(cos(rumo), sin(rumo)) * (${f(CFG.espalha)} * (0.4 + 0.6 * sorte) * cabe * vida);
    vec4 mvPosition = viewMatrix * vec4(p.x, agua.x + 0.01 + sobe * 4.0 * vida * (1.0 - vida), p.y, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float tamanho = mix(${f(CFG.tamanho[0])}, ${f(CFG.tamanho[1])}, pow(max(1.0 - sorte, 0.0), 1.7));
    gl_PointSize = clamp(tamanho * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w, 1.0, max(2.0, uAltura * ${f(CFG.tamanho_max_tela)}));
    vAlfa = ${f(CFG.opacidade)} * (1.0 - 0.6 * vida * vida);
    #include <fog_vertex>
  }
}`;

const FRAGMENTO = `
uniform vec3 uLuz;
varying float vAlfa;
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(vec3(0.90, 1.18, 1.33) * uLuz, vAlfa);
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
  camera: THREE.Camera;
  /** O foco da câmera (mundo). */
  foco: THREE.Vector3;
  /** O grupo dos chunks (as malhas `lago_rio`) e a malha das poças e da cheia. */
  chunks: THREE.Object3D;
  grade: THREE.Mesh | null;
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
 * Os respingos da chuva na água: um `Points` só, com os pingos de um ladrilho
 * repetidos por instância; o salto é do shader. A CPU copia as malhas da água
 * para a textura quando elas trocam, um pedaço por quadro (até acabar vale a
 * cópia de antes), e lista os ladrilhos com água que a câmera vê.
 */
export class RespingosChuvaView {
  readonly pontos: THREE.Points<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private campo: CampoDaLamina | null = null;
  private obra: Generator<void, void, void> | null = null;
  private readonly fixas: THREE.BufferGeometry[] = [];
  private grade: THREE.BufferGeometry | null = null;
  private conferido = -Infinity;
  private readonly ladrilho = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LADRILHOS * 4), 4);
  /** Os ladrilhos com água da última cópia, e os que estão no buffer. */
  private comAgua: LadrilhoComAgua[] = [];
  private listados: LadrilhoComAgua[] = [];
  private readonly caixa = new THREE.Box3();
  private readonly vista = new THREE.Matrix4();
  private readonly vistaListada = new THREE.Matrix4().set(...(new Array(16).fill(0) as Parameters<THREE.Matrix4['set']>));
  private readonly recorte = new THREE.Frustum();

  constructor(scene: THREE.Scene) {
    const sorteio = new Rng(20261225);
    const pingo = new Float32Array(MAX_GOTAS_LADRILHO * 4);
    for (let i = 0; i < MAX_GOTAS_LADRILHO; i += GOTAS_POR_PINGO) {
      const x = sorteio.next(), z = sorteio.next(), fase = sorteio.next();
      for (let g = 0; g < GOTAS_POR_PINGO; g++) pingo.set([x, z, fase, g + 0.98 * sorteio.next()], (i + g) * 4);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('pingo', new THREE.BufferAttribute(pingo, 4));
    geo.setAttribute('ladrilho', this.ladrilho.setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, MAX_GOTAS_LADRILHO);
    geo.instanceCount = 0;
    this.pontos = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: {
        tLamina: { value: null }, uCaixa: { value: new THREE.Vector4() },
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
    if (!q || chuvaQueCai(q.chuva) <= 0) {
      this.esquecerAgua();
      return;
    }
    this.copiarAgua(q);
    const n = gotasNoLadrilho(q.chuva, q.escala), geo = this.pontos.geometry;
    if (n === 0) return;
    this.listar(q);
    this.pontos.visible = geo.instanceCount > 0;
    geo.setDrawRange(0, n);
    const u = this.pontos.material.uniforms;
    u.uTempo.value = q.tempo;
    u.uAltura.value = q.alturaPixels;
    u.uLuz.value.copy(q.luz);
  }

  /** Sem chuva a cópia envelhece: a próxima chuva só respinga depois de uma nova. */
  private esquecerAgua(): void {
    if (this.conferido === -Infinity) return;
    this.conferido = -Infinity;
    this.obra = null;
    this.comAgua = [];
    this.vistaListada.elements.fill(0);
  }

  /** Leva as malhas da água à textura quando alguma troca, um pedaço por quadro; o quadro da troca só abre a obra. */
  private copiarAgua(q: QuadroRespingosChuva): void {
    if (this.obra) {
      for (let k = 0; k < ORCAMENTO.vezes; k++) {
        if (!this.obra.next().done) continue;
        this.entregar();
        break;
      }
      return;
    }
    const { origem, largura, altura } = q.janela, r = RESOLUCAO_RELEVO;
    let campo = this.campo;
    if (!campo || campo.lado !== largura * r + 1 || campo.linhas !== altura * r + 1) {
      campo = this.campo = new CampoDaLamina(largura, altura, r);
      this.fixas.length = 0;
      this.conferido = -Infinity;
    }
    const andou = this.conferido === -Infinity || campo.origem[0] !== origem[0] || campo.origem[1] !== origem[1];
    if (!andou && Math.abs(q.tempo - this.conferido) < CONFERIR_S) return;
    this.conferido = q.tempo;
    const trocou = this.trocouFixa(q.chunks) || andou;
    const grade = q.grade?.visible ? q.grade.geometry : null;
    if (!trocou && grade === this.grade) return;
    this.grade = grade;
    this.obra = campo.obra(origem, trocou ? this.fixas.map(malhaDe) : null, grade && malhaDe(grade));
  }

  /** A cópia acabou: sobe a textura e refaz os ladrilhos. */
  private entregar(): void {
    const campo = this.campo!, u = this.pontos.material.uniforms;
    this.obra = null;
    let t = u.tLamina.value as THREE.DataTexture | null;
    if (t?.image.data !== campo.dados) {
      t?.dispose();
      t = u.tLamina.value = new THREE.DataTexture(campo.dados, campo.lado, campo.linhas, THREE.RGFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
    }
    t.needsUpdate = true;
    u.uCaixa.value.set(campo.origem[0], campo.origem[1], campo.resolucao, 0);
    this.comAgua = campo.ladrilhos;
    this.vistaListada.elements.fill(0);
  }

  /** Os ladrilhos com água que a câmera vê; o buffer só sobe quando a lista muda. */
  private listar(q: QuadroRespingosChuva): void {
    q.camera.updateMatrixWorld();
    this.vista.multiplyMatrices(q.camera.projectionMatrix, q.camera.matrixWorldInverse);
    if (this.vista.equals(this.vistaListada)) return;
    this.vistaListada.copy(this.vista);
    this.recorte.setFromProjectionMatrix(this.vista, THREE.WebGLCoordinateSystem, (q.camera as { reversedDepth?: boolean }).reversedDepth === true);
    const g = FOLGA_LADRILHO, L = LADO_LADRILHO, { min, max } = this.caixa;
    let lista = this.comAgua.filter(({ x, z, baixo, alto }) => {
      min.set(x - g, baixo - g, z - g);
      max.set(x + L + g, alto + g, z + L + g);
      return this.recorte.intersectsBox(this.caixa);
    });
    if (lista.length > MAX_LADRILHOS) {
      const longe = (l: LadrilhoComAgua): number => Math.hypot(l.x + L / 2 - q.foco.x, l.z + L / 2 - q.foco.z);
      lista = lista.sort((a, b) => longe(a) - longe(b)).slice(0, MAX_LADRILHOS);
    }
    if (lista.length === this.listados.length && lista.every((l, i) => l.x === this.listados[i].x && l.z === this.listados[i].z)) return;
    this.listados = lista;
    lista.forEach(({ x, z }, i) => this.ladrilho.set([x, z, ...sorteioDoLadrilho(x, z)], i * 4));
    this.ladrilho.needsUpdate = true;
    this.pontos.geometry.instanceCount = lista.length;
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
