/**
 * O QUE ANDA NO AR, NO DESENHO (R22) — a conta mora em `sim/ar_vento`, `sim/levantado` e `sim/anel_pulo`.
 *
 * Duas chamadas, buffers fixos, sem passe de tela, escondidas quando vazias:
 * - **fitas**: viradas para a câmera, com a largura em METROS e o corpo num ruído procedural (sem textura): os
 *   tufos de vapor do pulo, os de poeira do baque e os fios de poeira;
 * - **soltas**: `Points` do tamanho da peça em metros; o fragmento recorta a
 *   folha (amêndoa) ou a lâmina de grama, que gira e mostra a face e o fio, a gota e a pedrinha.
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
import { GLSL_COR_MEDIA_GRAMA } from './cor_grama';
import { MAX_DO_BAQUE, MAX_SOLTAS, MODO_PECA, SoltasNoVento, type CoresPorEstacao } from './sim/ar_vento';
import { MEDIA_DO_ATLAS } from './sim/folha_cartao';
import { AnelDoPulo, MAX_ANEIS, MAX_TUFOS, PECAS_ANEL, PONTOS_TUFO } from './sim/anel_pulo';
import { MAX_POEIRA_DO_BAQUE, PoeiraDoBaque } from './sim/baque';
import { Levantado, MAX_FIOS, MAX_GRAOS, PONTOS_FIO } from './sim/levantado';
import { subirAte } from './subir_atributo';

/** Os buffers levam o vapor do pulo e a poeira, as folhas do ar, as do pulo, as do baque e os grãos: as mesmas duas chamadas. */
const MAX_PONTOS = (MAX_TUFOS + MAX_POEIRA_DO_BAQUE) * PONTOS_TUFO + MAX_FIOS * PONTOS_FIO;
const MAX_PECAS = MAX_SOLTAS + MAX_DO_BAQUE + MAX_ANEIS * PECAS_ANEL + MAX_GRAOS;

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
 * O corpo (0..1) em `lado` (−1..1 da largura) da `fita`. O tufo de vapor ou de poeira (fase negativa) é macio, de contorno
 * irregular, e se desfaz em fiapos com a idade; o fio de poeira (fase positiva) é grão miúdo, em falhas ao longo do fio.
 */
export const GLSL_CORPO_DO_AR = `${glslRuido('nevoa', 'nevoaHash')}
float corpoDoAr(vec4 fita, float lado) {
  float p = 1.0 - lado * lado;
  if (fita.w < 0.0) {
    float semente = floor(-fita.w), velho = fract(-fita.w);
    vec2 q = vec2(fita.z, lado);
    float grosso = nevoa(q * 1.5 + vec2(semente * 7.3, semente * 3.1));
    float fino = nevoa(q * 3.6 + vec2(semente * 2.7, semente * 5.9 + velho * 1.2));
    float r = length(q);
    float m = 1.0 - smoothstep(0.0, 1.0, r + 1.1 * (grosso - 0.5) + 0.6 * (fino - 0.5));
    return m * max(0.0, 1.0 - r * r) * mix(1.0, smoothstep(0.32, 0.72, 0.4 * grosso + 0.6 * fino), 0.35 + 0.65 * velho);
  }
  float grao = nevoa(vec2(fita.z * 26.0, lado * 3.0 + fita.w * 7.0));
  float falha = nevoa(vec2(fita.z * 2.2, lado * 0.6 + fita.w * 3.0));
  return p * smoothstep(0.25, 0.8, falha) * (0.45 + 0.55 * smoothstep(0.35, 0.75, grao));
}`;

export class ArVentoView {
  readonly levantado = new Levantado();
  readonly soltas: SoltasNoVento;
  readonly fitas: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly pontos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly anel = new AnelDoPulo();
  readonly poeira = new PoeiraDoBaque();
  private readonly pos = new Float32Array(MAX_PONTOS * 3);
  private readonly outro = new Float32Array(MAX_PONTOS * 3);
  private readonly fita = new Float32Array(MAX_PONTOS * 4);
  private readonly cor = new Float32Array(MAX_PONTOS * 3);
  private readonly gPos = new Float32Array(MAX_PONTOS * 2 * 3);
  private readonly gOutro = new Float32Array(MAX_PONTOS * 2 * 3);
  private readonly gFita = new Float32Array(MAX_PONTOS * 2 * 4);
  private readonly gCor = new Float32Array(MAX_PONTOS * 2 * 3);
  /** Refeitos a cada quadro: as fitas têm comprimentos diferentes em pontos. */
  private readonly indices = new Uint16Array(MAX_PONTOS * 6);
  private readonly sPos = new Float32Array(MAX_PECAS * 3);
  private readonly sCor = new Float32Array(MAX_PECAS * 4);
  private readonly sForma = new Float32Array(MAX_PECAS * 3);

  constructor(scene: THREE.Scene, coresFolha: CoresPorEstacao) {
    this.soltas = new SoltasNoVento(coresFolha);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', dinamico(this.gPos, 3));
    geo.setAttribute('outro', dinamico(this.gOutro, 3));
    geo.setAttribute('fita', dinamico(this.gFita, 4));
    geo.setAttribute('cor', dinamico(this.gCor, 3));
    const lado = new Float32Array(MAX_PONTOS * 2);
    for (let i = 0; i < lado.length; i++) lado[i] = i % 2 ? 1 : -1;
    geo.setAttribute('lado', new THREE.BufferAttribute(lado, 1));
    geo.setIndex(new THREE.BufferAttribute(this.indices, 1).setUsage(THREE.DynamicDrawUsage));
    this.fitas = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uMeiaTela: { value: new THREE.Vector2(1, 1) }, uLuz: { value: new THREE.Color(1, 1, 1) }, uLuzChao: { value: new THREE.Color(1, 1, 1) }, uElNoite: LUZ_DOS_ELEMENTOS.uElNoite },
      vertexShader: `
        attribute vec3 outro;
        attribute vec4 fita;
        attribute float lado;
        attribute vec3 cor;
        uniform vec2 uMeiaTela;
        varying vec3 vCor;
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
          vCor = cor;
          vLado = lado;
          gl_Position = a;
        }`,
      fragmentShader: `
        uniform vec3 uLuz;
        uniform vec3 uLuzChao;
        uniform float uElNoite;
        varying vec3 vCor;
        varying vec4 vFita;
        varying float vLado;
        ${GLSL_CORPO_DO_AR}
        void main() {
          float a = vFita.y * corpoDoAr(vFita, vLado);
          if (a < 0.004) discard;
          // Branco do ar: só a força da luz, não a cor dela. O piso é do dia: de noite ela apaga com o chão.
          float luz = clamp(dot(uLuz, vec3(0.299, 0.587, 0.114)) * 1.25, 0.3 * (1.0 - uElNoite), 1.0);
          // A poeira, que tem cor, recebe a luz do chão, de que está rente.
          gl_FragColor = vec4(vCor.r > 0.0 ? vCor * uLuzChao : vec3(0.95, 0.97, 1.0) * luz, a);
          #include <colorspace_fragment>
        }`,
    }));
    this.fitas.name = 'vento-fitas';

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
          vForma = vec3(forma.y, modo == ${MODO_PECA.capim.toFixed(1)} || modo == ${MODO_PECA.graveto.toFixed(1)} ? 1.0 : modo >= ${MODO_PECA.gota.toFixed(1)} ? modo - ${(MODO_PECA.gota - 2).toFixed(1)} : 0.0, gl_PointSize);
          vec3 rgb = cor.rgb * uLuz;
          if (modo == ${MODO_PECA.folhaDoCapim.toFixed(1)} || modo == ${MODO_PECA.capim.toFixed(1)}) {
            // cor.b: o brilho e a mancha do campo (tintaDaPeca).
            rgb = corMediaDaGrama(cor.r, cor.g, ${ALTURA_DA_PECA.toFixed(2)}) * corDoCampo(fract(cor.b) / 0.99) * (1.0 + floor(cor.b) * 0.01) * (1.0 - uGramaMolhado * umido) * uLuzChao;
          }
          else if (modo == ${MODO_PECA.folhaSeca.toFixed(1)}) rgb = corFolhaNoChao(cor.rgb, cor.rgb, 0.0, ${MEDIA_DO_ATLAS.claro.toFixed(3)}, uPodre, umido) * uLuzChao;
          else if (modo >= ${MODO_PECA.pedrinha.toFixed(1)}) rgb = cor.rgb * uLuzChao;
          vCor = vec4(rgb, cor.a);
        }`,
      fragmentShader: `
        varying vec4 vCor;
        varying vec3 vForma;
        void main() {
          vec2 c = (gl_PointCoord - 0.5) * 2.0;
          if (vForma.y > 1.5) {
            // Redondas: a gota (2), clara e macia na borda; a pedrinha (3) achatada, com o lado de baixo na sombra.
            float gota = step(vForma.y, 2.5);
            float d = length(c * mix(vec2(1.0, 1.35), vec2(1.0), gota));
            if (d > 1.0 || vCor.a < 0.02) discard;
            float tom = mix(1.0 - 0.45 * smoothstep(-0.2, 0.7, c.y), 1.0, gota);
            gl_FragColor = vec4(vCor.rgb * tom, vCor.a * mix(1.0, 1.0 - d * d, gota));
            #include <colorspace_fragment>
            return;
          }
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
    for (const o of [this.fitas, this.pontos]) {
      o.frustumCulled = false;
      o.renderOrder = 5;
      o.visible = false;
      scene.add(o);
    }
  }

  /** Sobe os buffers do quadro; `largura`/`altura`/`dpr`: o alvo da cena (px, e px do alvo por px de CSS). */
  atualizar(origem: THREE.Vector3, largura: number, altura: number, dpr: number, luz: THREE.Color, lugar?: CorDoLugar): void {
    const pV = this.anel.preencherVapor(origem, this.pos, this.outro, this.fita) * PONTOS_TUFO;
    // Sem cor: o branco do ar.
    this.cor.fill(0, 0, pV * 3);
    const p0 = pV + this.poeira.preencher(origem, this.pos.subarray(pV * 3), this.outro.subarray(pV * 3), this.fita.subarray(pV * 4), this.cor.subarray(pV * 3)) * PONTOS_TUFO;
    const nFios = this.levantado.preencherFios(origem, this.pos.subarray(p0 * 3), this.outro.subarray(p0 * 3), this.fita.subarray(p0 * 4), this.cor.subarray(p0 * 3));
    const n = p0 + nFios * PONTOS_FIO;
    this.fitas.visible = n > 0;
    if (n > 0) {
      for (let v = 0; v < n * 2; v++) {
        const p = v >> 1;
        for (let e = 0; e < 3; e++) {
          this.gPos[v * 3 + e] = this.pos[p * 3 + e];
          this.gOutro[v * 3 + e] = this.outro[p * 3 + e];
          this.gCor[v * 3 + e] = this.cor[p * 3 + e];
        }
        for (let e = 0; e < 4; e++) this.gFita[v * 4 + e] = this.fita[p * 4 + e];
      }
      let i = 0;
      for (let p = 0; p < n - 1; p++) {
        // A última de cada fita não se liga à primeira da seguinte.
        if (p < p0 ? p % PONTOS_TUFO === PONTOS_TUFO - 1 : (p - p0) % PONTOS_FIO === PONTOS_FIO - 1) continue;
        // Nem o que está todo apagado dos dois lados: ali não se pinta nada.
        if (!(this.fita[p * 4 + 1] + this.fita[p * 4 + 5] > 0)) continue;
        const a = p * 2;
        for (const q of [a, a + 1, a + 2, a + 1, a + 3, a + 2]) this.indices[i++] = q;
      }
      const g = this.fitas.geometry;
      for (const nome of ['position', 'outro', 'fita', 'cor']) subirAte(g.getAttribute(nome) as THREE.BufferAttribute, n * 2);
      subirAte(g.index!, i);
      g.setDrawRange(0, i);
      this.fitas.position.copy(origem);
      const u = this.fitas.material.uniforms;
      (u.uMeiaTela.value as THREE.Vector2).set(Math.max(1, largura) / 2, Math.max(1, altura) / 2);
      (u.uLuz.value as THREE.Color).copy(luz);
      (u.uLuzChao.value as THREE.Color).copy(lugar?.luz ?? luz);
    }
    const s0 = this.soltas.preencher(origem, this.sPos, this.sCor, this.sForma);
    const s1 = s0 + this.anel.preencherPecas(origem, this.sPos.subarray(s0 * 3), this.sCor.subarray(s0 * 4), this.sForma.subarray(s0 * 3));
    const nS = s1 + this.levantado.preencherGraos(origem, this.sPos.subarray(s1 * 3), this.sCor.subarray(s1 * 4), this.sForma.subarray(s1 * 3));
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
