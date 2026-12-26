/**
 * O QUE ANDA NO AR, NO DESENHO (R22) — a conta mora em `sim/ar_vento`.
 *
 * Duas chamadas, buffers fixos, sem passe de tela, escondidas quando vazias:
 * - **véus**: fitas viradas para a câmera com a largura em METROS; o corpo é
 *   um ruído procedural que anda com a fita e a esgarça (sem textura);
 * - **soltas**: `Points` do tamanho da peça em metros; o fragmento recorta a
 *   folha (amêndoa) ou a lâmina de grama, que gira e mostra a face e o fio.
 *   A lâmina e o que o pulo levanta têm a cor do lugar: as contas e a luz da
 *   grama e das folhas do chão.
 * As posições vão relativas ao foco (o objeto fica nele): longe da origem o
 * float32 do vértice não treme.
 */
import * as THREE from 'three';
import { GLSL_ESTILO_CHAO } from './estilo_chao';
import { GLSL_COR_FOLHA_CHAO, folhasDoChaoAgora } from './folhas_chao_view';
import { glslRuido } from './glsl_comum';
import { LUZ_DOS_ELEMENTOS } from './luz_dos_elementos';
import { GLSL_COR_MEDIA_GRAMA } from './grama_view';
import { MAX_SOLTAS, MAX_VEUS, MODO_PECA, PONTOS_VEU, SoltasNoVento, VeusDoVento, type CoresPorEstacao } from './sim/ar_vento';
import { MEDIA_DO_ATLAS } from './sim/folha_cartao';
import { AnelDoPulo, MAX_ANEIS, MAX_FITAS_ANEL, PECAS_ANEL } from './sim/anel_pulo';
import { subirAte } from './subir_atributo';

/** Os buffers levam a névoa da rajada e a do pulo, as folhas do ar e as do pulo: as mesmas duas chamadas. */
const MAX_FITAS = MAX_VEUS + MAX_FITAS_ANEL;
const MAX_PECAS = MAX_SOLTAS + MAX_ANEIS * PECAS_ANEL;

const dinamico = (dados: Float32Array, n: number): THREE.BufferAttribute =>
  new THREE.BufferAttribute(dados, n).setUsage(THREE.DynamicDrawUsage);

/** Os uniforms da grama que a cor do lugar lê; são copiados dela a cada quadro. */
const DA_GRAMA_VETOR = ['uGramaA', 'uGramaB', 'uGramaBaseCor', 'uChaoQuente', 'uChaoFrio'] as const;
const DA_GRAMA_NUMERO = ['uGramaVariacao', 'uGramaMatiz', 'uGramaBaseTom', 'uGramaPontaTom', 'uGramaMolhado', 'uChaoMancha'] as const;
/** Em que ponto do gradiente da lâmina a peça na cor da grama é pintada: um pouco acima da média do gramado, para se ver sobre ele. */
const ALTURA_DA_PECA = 0.7;

/** O que pinta o que o vento tira do chão: a grama do mundo e a luz que o chão recebe (o `Lambert` de uma face para cima). */
export interface CorDoLugar {
  grama: Readonly<Record<string, THREE.IUniform>>;
  luz: THREE.Color;
}

/** Paletas em hex (sRGB) para rgb linear, o que o material recebe. */
export function paletaLinear(cores: readonly (readonly string[])[]): CoresPorEstacao {
  return cores.map((l) => l.map((h) => new THREE.Color(h).toArray()));
}

/**
 * O corpo da névoa (0..1) em `lado` (−1..1 da largura) da `fita`: a do vento é
 * desfiada em fiapos compridos no rumo dele; a do pulo (fase negativa), curta e
 * junto do chão, é macia, porque nela os fiapos liam como riscos paralelos.
 */
export const GLSL_CORPO_DA_NEVOA = `${glslRuido('nevoa', 'nevoaHash')}
float corpoDaNevoa(vec4 fita, float lado) {
  float p = 1.0 - lado * lado;
  if (fita.w < 0.0) {
    // Um miolo só, mais estreito que a fita (cheia, ela lia como bola), que serpenteia.
    float f = fita.w * 7.0;
    float c = (lado + 1.1 * (nevoa(vec2(fita.z * 1.6, f)) - 0.5)) / 0.68;
    float m = max(0.0, 1.0 - c * c);
    return p * m * m * (0.25 + 0.6 * smoothstep(0.15, 0.85, nevoa(vec2(fita.z * 1.1 + lado * 0.5, lado * 0.5 - f))));
  }
  vec2 q = vec2(fita.z * 0.55, lado * 2.4 + 0.5 * sin(fita.z * 0.8 + fita.w) + fita.w * 7.0);
  float n = 0.6 * nevoa(q) + 0.4 * nevoa(q * vec2(1.7, 2.6) + 17.0);
  return p * p * smoothstep(0.38, 0.95, n + 0.12 * p);
}`;

export class ArVentoView {
  readonly veus = new VeusDoVento();
  readonly soltas: SoltasNoVento;
  readonly malhaVeus: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly pontos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly anel = new AnelDoPulo();
  private readonly pos = new Float32Array(MAX_FITAS * PONTOS_VEU * 3);
  private readonly outro = new Float32Array(MAX_FITAS * PONTOS_VEU * 3);
  private readonly fita = new Float32Array(MAX_FITAS * PONTOS_VEU * 4);
  private readonly gPos = new Float32Array(MAX_FITAS * PONTOS_VEU * 2 * 3);
  private readonly gOutro = new Float32Array(MAX_FITAS * PONTOS_VEU * 2 * 3);
  private readonly gFita = new Float32Array(MAX_FITAS * PONTOS_VEU * 2 * 4);
  private readonly sPos = new Float32Array(MAX_PECAS * 3);
  private readonly sCor = new Float32Array(MAX_PECAS * 4);
  private readonly sForma = new Float32Array(MAX_PECAS * 3);

  constructor(scene: THREE.Scene, coresFolha: CoresPorEstacao) {
    this.soltas = new SoltasNoVento(coresFolha);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', dinamico(this.gPos, 3));
    geo.setAttribute('outro', dinamico(this.gOutro, 3));
    geo.setAttribute('fita', dinamico(this.gFita, 4));
    const lado = new Float32Array(MAX_FITAS * PONTOS_VEU * 2);
    for (let i = 0; i < lado.length; i++) lado[i] = i % 2 ? 1 : -1;
    geo.setAttribute('lado', new THREE.BufferAttribute(lado, 1));
    const indices: number[] = [];
    for (let v = 0; v < MAX_FITAS; v++) {
      for (let j = 0; j < PONTOS_VEU - 1; j++) {
        const a = (v * PONTOS_VEU + j) * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geo.setIndex(indices);
    this.malhaVeus = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uMeiaTela: { value: new THREE.Vector2(1, 1) }, uLuz: { value: new THREE.Color(1, 1, 1) }, uElNoite: LUZ_DOS_ELEMENTOS.uElNoite },
      vertexShader: `
        attribute vec3 outro;
        attribute vec4 fita;
        attribute float lado;
        uniform vec2 uMeiaTela;
        varying vec4 vFita;
        varying float vLado;
        void main() {
          vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec4 b = projectionMatrix * modelViewMatrix * vec4(outro, 1.0);
          vec2 d = (b.xy - a.xy) * uMeiaTela;
          float l = length(d);
          vec2 n = l > 1e-4 ? vec2(-d.y, d.x) / l : vec2(0.0, 1.0);
          // Metros → px na ortográfica.
          float px = fita.x * projectionMatrix[1][1] * uMeiaTela.y / a.w;
          a.xy += n * lado * px / uMeiaTela * a.w;
          vFita = fita;
          vLado = lado;
          gl_Position = a;
        }`,
      fragmentShader: `
        uniform vec3 uLuz;
        uniform float uElNoite;
        varying vec4 vFita;
        varying float vLado;
        ${GLSL_CORPO_DA_NEVOA}
        void main() {
          float a = vFita.y * corpoDaNevoa(vFita, vLado);
          if (a < 0.004) discard;
          // Branco do ar: só a força da luz, não a cor dela. O piso é do dia: de noite ela apaga com o chão.
          float luz = clamp(dot(uLuz, vec3(0.299, 0.587, 0.114)) * 1.25, 0.3 * (1.0 - uElNoite), 1.0);
          gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * luz, a);
          #include <colorspace_fragment>
        }`,
    }));
    this.malhaVeus.name = 'vento-veus';

    const geoS = new THREE.BufferGeometry();
    geoS.setAttribute('position', dinamico(this.sPos, 3));
    geoS.setAttribute('cor', dinamico(this.sCor, 4));
    geoS.setAttribute('forma', dinamico(this.sForma, 3));
    this.pontos = new THREE.Points(geoS, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uAltura: { value: 1 }, uPiso: { value: 2 }, uPodre: { value: 0 },
        uLuz: { value: new THREE.Color(1, 1, 1) }, uLuzChao: { value: new THREE.Color(1, 1, 1) },
        ...Object.fromEntries(DA_GRAMA_VETOR.map((n) => [n, { value: new THREE.Vector3(1, 1, 1) }])),
        ...Object.fromEntries(DA_GRAMA_NUMERO.map((n) => [n, { value: 0 }])),
      },
      vertexShader: `
        attribute vec4 cor;
        attribute vec3 forma;
        uniform float uAltura;
        uniform float uPiso;
        uniform float uPodre;
        uniform vec3 uLuz;
        uniform vec3 uLuzChao;
        ${DA_GRAMA_VETOR.filter((n) => n.startsWith('uGrama')).map((n) => `uniform vec3 ${n};`).join('\n        ')}
        ${DA_GRAMA_NUMERO.filter((n) => n.startsWith('uGrama')).map((n) => `uniform float ${n};`).join('\n        ')}
        varying vec4 vCor;
        varying vec3 vForma;
        ${GLSL_ESTILO_CHAO}
        ${GLSL_COR_MEDIA_GRAMA}
        ${GLSL_COR_FOLHA_CHAO}
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          float px = forma.x * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w;
          gl_PointSize = max(uPiso, px);
          // forma.z: o modo (MODO_PECA) e, na fração, a umidade do lugar.
          float modo = floor(forma.z + 0.05);
          float umido = clamp((forma.z - modo) * 2.5, 0.0, 1.0);
          vForma = vec3(forma.y, modo == ${MODO_PECA.capim.toFixed(1)} ? 1.0 : 0.0, gl_PointSize);
          vec3 rgb = cor.rgb * uLuz;
          if (modo == ${MODO_PECA.folhaDoCapim.toFixed(1)} || modo == ${MODO_PECA.capim.toFixed(1)}) rgb = corMediaDaGrama(cor.r, cor.g, ${ALTURA_DA_PECA.toFixed(2)}) * (1.0 - uGramaMolhado * umido) * uLuzChao;
          else if (modo == ${MODO_PECA.folhaSeca.toFixed(1)}) rgb = corFolhaNoChao(cor.rgb, cor.rgb, 0.0, ${MEDIA_DO_ATLAS.claro.toFixed(3)}, uPodre, umido) * uLuzChao;
          vCor = vec4(rgb, cor.a);
        }`,
      fragmentShader: `
        varying vec4 vCor;
        varying vec3 vForma;
        void main() {
          vec2 c = (gl_PointCoord - 0.5) * 2.0;
          // O rodopio na tela e a face que abre e fecha saem do mesmo giro.
          float a = vForma.x * 0.6;
          vec2 r = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
          float face = cos(vForma.x);
          float larg = vForma.y > 0.5 ? 0.16 : 0.5 * max(0.3, abs(face));
          // Nunca menos de ~1 px: a peça fina não pisca.
          float meia = max(larg * (1.0 - r.x * r.x), 1.1 / vForma.z);
          if (abs(r.x) > 1.0 || abs(r.y) > meia || vCor.a < 0.02) discard;
          float sombra = face < 0.0 ? 0.78 : 1.0;
          gl_FragColor = vec4(vCor.rgb * sombra, vCor.a);
          #include <colorspace_fragment>
        }`,
    }));
    this.pontos.name = 'vento-soltas';
    for (const o of [this.malhaVeus, this.pontos]) {
      o.frustumCulled = false;
      o.renderOrder = 5;
      o.visible = false;
      scene.add(o);
    }
  }

  /** Sobe os buffers do quadro; `largura`/`altura`/`dpr`: o alvo da cena, como no `VentoVisivelView`. */
  atualizar(origem: THREE.Vector3, largura: number, altura: number, dpr: number, luz: THREE.Color, lugar?: CorDoLugar): void {
    const so = this.veus.preencher(origem, this.pos, this.outro, this.fita), p0 = so * PONTOS_VEU;
    const nV = so + this.anel.preencherFitas(origem, this.pos.subarray(p0 * 3), this.outro.subarray(p0 * 3), this.fita.subarray(p0 * 4));
    this.malhaVeus.visible = nV > 0;
    if (nV > 0) {
      for (let p = 0; p < nV * PONTOS_VEU; p++) {
        for (let l = 0; l < 2; l++) {
          const v = p * 2 + l;
          for (let e = 0; e < 3; e++) {
            this.gPos[v * 3 + e] = this.pos[p * 3 + e];
            this.gOutro[v * 3 + e] = this.outro[p * 3 + e];
          }
          for (let e = 0; e < 4; e++) this.gFita[v * 4 + e] = this.fita[p * 4 + e];
        }
      }
      const g = this.malhaVeus.geometry;
      for (const nome of ['position', 'outro', 'fita']) subirAte(g.getAttribute(nome) as THREE.BufferAttribute, nV * PONTOS_VEU * 2);
      g.setDrawRange(0, nV * (PONTOS_VEU - 1) * 6);
      this.malhaVeus.position.copy(origem);
      const u = this.malhaVeus.material.uniforms;
      (u.uMeiaTela.value as THREE.Vector2).set(Math.max(1, largura) / 2, Math.max(1, altura) / 2);
      (u.uLuz.value as THREE.Color).copy(luz);
    }
    const s0 = this.soltas.preencher(origem, this.sPos, this.sCor, this.sForma);
    const nS = s0 + this.anel.preencherPecas(origem, this.sPos.subarray(s0 * 3), this.sCor.subarray(s0 * 4), this.sForma.subarray(s0 * 3));
    this.pontos.visible = nS > 0;
    if (nS > 0) {
      const g = this.pontos.geometry;
      for (const nome of ['position', 'cor', 'forma']) subirAte(g.getAttribute(nome) as THREE.BufferAttribute, nS);
      g.setDrawRange(0, nS);
      this.pontos.position.copy(origem);
      const u = this.pontos.material.uniforms;
      u.uAltura.value = altura;
      u.uPiso.value = Math.max(2, 3 * dpr);
      (u.uLuz.value as THREE.Color).copy(luz);
      (u.uLuzChao.value as THREE.Color).copy(lugar?.luz ?? luz);
      u.uPodre.value = folhasDoChaoAgora().podre;
      if (lugar) {
        for (const n of DA_GRAMA_VETOR) (u[n].value as THREE.Vector3).copy(lugar.grama[n].value as THREE.Vector3);
        for (const n of DA_GRAMA_NUMERO) u[n].value = lugar.grama[n].value as number;
      }
    }
  }
}
