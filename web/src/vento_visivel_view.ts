/**
 * VENTO VISÍVEL NO DESENHO (AC12) — a conta mora em `sim/vento_visivel`.
 *
 * Duas chamadas de desenho, buffers fixos (o pool da sim), nada de passe de
 * tela:
 * - **linhas**: uma malha de fitas (2 vértices por ponto, `PONTOS_LINHA`
 *   pontos por traço), cada fita aberta NA TELA com largura fixa em px
 *   (fina e legível no celular, como o pingo de chuva A7e), branca, a cabeça
 *   mais viva que o rabo; as cristas da água vão na mesma malha;
 * - **partículas**: `Points` de PIXELS QUADRADOS (o estilo das gotículas), do
 *   tamanho em metros (câmera ortográfica), com piso de 2 px.
 * Sem nada vivo, as duas ficam escondidas (custo zero na brisa calma).
 */
import * as THREE from 'three';
import { LINHAS, LINHAS_R13B, MAX_LINHAS, MAX_PARTICULAS, PONTOS_LINHA, VentoVisivel } from './sim/vento_visivel';

export class VentoVisivelView {
  readonly simulacao = new VentoVisivel(4242);
  readonly linhas: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly pontos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly posL = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 3);
  private readonly outroL = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 3);
  private readonly alfaL = new Float32Array(MAX_LINHAS * PONTOS_LINHA);
  /** B50d: o alargamento da fita por ponto (difusa no fim da vida), no módulo do lado. */
  private readonly largL = new Float32Array(MAX_LINHAS * PONTOS_LINHA).fill(1);
  /** Os buffers da GPU: cada ponto da linha vira 2 vértices (lado −1 e +1). */
  private readonly gPos = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 2 * 3);
  private readonly gOutro = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 2 * 3);
  private readonly gLado = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 2 * 2);
  private readonly posP = new Float32Array(MAX_PARTICULAS * 3);
  private readonly corP = new Float32Array(MAX_PARTICULAS * 4);
  private readonly tamP = new Float32Array(MAX_PARTICULAS);
  /** R13: giro (rad) e 1 para a folha do sopro (retângulo que rola), 0 para o pixel quadrado. */
  private readonly formaP = new Float32Array(MAX_PARTICULAS * 2);

  constructor(scene: THREE.Scene) {
    // --- linhas ---------------------------------------------------------------
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.gPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('outro', new THREE.BufferAttribute(this.gOutro, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('ladoAlfa', new THREE.BufferAttribute(this.gLado, 2).setUsage(THREE.DynamicDrawUsage));
    const indices: number[] = [];
    for (let l = 0; l < MAX_LINHAS; l++) {
      for (let j = 0; j < PONTOS_LINHA - 1; j++) {
        const a = (l * PONTOS_LINHA + j) * 2;
        const b = a + 2;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    geo.setIndex(indices);
    const matL = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      uniforms: { uTela: { value: new THREE.Vector2(1, 1) }, uLargura: { value: 2 }, uSuave: { value: 0 }, uLuz: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `
        attribute vec3 outro;
        attribute vec2 ladoAlfa;
        uniform vec2 uTela;
        uniform float uLargura;
        varying float vAlfa;
        varying float vLado;
        void main() {
          vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec4 b = projectionMatrix * modelViewMatrix * vec4(outro, 1.0);
          vec2 sa = a.xy / a.w * uTela;
          vec2 sb = b.xy / b.w * uTela;
          vec2 d = sb - sa;
          float l = length(d);
          vec2 n = l > 1e-4 ? vec2(-d.y, d.x) / l : vec2(0.0);
          // Meia largura em px → NDC (2 / tela por px).
          // B50d: o módulo do lado é o alargamento da fita (difusa no fim da vida).
          a.xy += n * ladoAlfa.x * uLargura / uTela * a.w;
          vAlfa = ladoAlfa.y;
          vLado = sign(ladoAlfa.x);
          gl_Position = a;
        }`,
      fragmentShader: `
        uniform vec3 uLuz;
        uniform float uSuave;
        varying float vAlfa;
        varying float vLado;
        void main() {
          if (vAlfa < 0.01) discard;
          // R13b: o perfil de lado a lado da fita — some suave até a borda
          // (quase um véu); com uSuave 0, o traço duro do R13.
          float p = 1.0 - abs(vLado);
          float perfil = mix(1.0, p * p * (3.0 - 2.0 * p), uSuave);
          // Branco: só a força da luz (à noite apaga), não a cor dela (o sol
          // da manhã deixava o traço bege, como graveto).
          float luz = clamp(dot(uLuz, vec3(0.299, 0.587, 0.114)) * 1.25, 0.3, 1.0);
          gl_FragColor = vec4(vec3(0.97, 0.98, 1.0) * luz, vAlfa * perfil);
          #include <colorspace_fragment>
        }`,
    });
    this.linhas = new THREE.Mesh(geo, matL);
    this.linhas.name = 'vento-linhas';
    this.linhas.frustumCulled = false;
    this.linhas.renderOrder = 5;
    this.linhas.visible = false;
    scene.add(this.linhas);

    // --- partículas -----------------------------------------------------------
    const geoP = new THREE.BufferGeometry();
    geoP.setAttribute('position', new THREE.BufferAttribute(this.posP, 3).setUsage(THREE.DynamicDrawUsage));
    geoP.setAttribute('cor', new THREE.BufferAttribute(this.corP, 4).setUsage(THREE.DynamicDrawUsage));
    geoP.setAttribute('tamanho', new THREE.BufferAttribute(this.tamP, 1).setUsage(THREE.DynamicDrawUsage));
    geoP.setAttribute('forma', new THREE.BufferAttribute(this.formaP, 2).setUsage(THREE.DynamicDrawUsage));
    const matP = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      uniforms: { uAltura: { value: 1 }, uPiso: { value: 2 }, uLuz: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `
        attribute vec4 cor;
        attribute float tamanho;
        attribute vec2 forma;
        uniform float uAltura;
        uniform float uPiso;
        varying vec4 vCor;
        varying vec2 vForma;
        void main() {
          vForma = forma;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          // Pixel inteiro (quadrado nítido), do tamanho em metros na ortográfica.
          gl_PointSize = tamanho > 0.0 ? max(uPiso, floor(tamanho * uAltura * projectionMatrix[1][1] * 0.5 + 0.5)) : 0.0;
          vCor = cor;
        }`,
      fragmentShader: `
        uniform vec3 uLuz;
        varying vec4 vCor;
        varying vec2 vForma;
        void main() {
          if (vCor.a < 0.01) discard;
          float sombra = 1.0;
          if (vForma.y > 0.5) {
            // R13: a folha do sopro ROLA — um retângulo que gira no plano da
            // tela (devagar) e achata e abre com o giro (a face e o fio da folha).
            vec2 c = gl_PointCoord - 0.5;
            float a = vForma.x * 0.35;
            vec2 r = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
            float abre = abs(cos(vForma.x));
            // R22: 2 é a folha e 3 a lâmina de grama, como em ar_vento_view; 1, o retângulo de antes.
            float meia = vForma.y > 1.5 ? (vForma.y > 2.5 ? 0.09 : 0.25 * max(0.3, abre)) * (1.0 - 4.0 * r.x * r.x) : 0.48 * max(0.22, abre);
            if (abs(r.x) > 0.48 || abs(r.y) > meia) discard;
            // O verso da folha é um pouco mais escuro.
            sombra = cos(vForma.x) < 0.0 ? 0.78 : 1.0;
          }
          gl_FragColor = vec4(vCor.rgb * uLuz * sombra, vCor.a);
          #include <colorspace_fragment>
        }`,
    });
    this.pontos = new THREE.Points(geoP, matP);
    this.pontos.name = 'vento-particulas';
    this.pontos.frustumCulled = false;
    this.pontos.renderOrder = 5;
    this.pontos.visible = false;
    scene.add(this.pontos);
  }

  /**
   * Sobe os buffers do quadro. `largura`/`altura`: o alvo em que a cena é
   * desenhada (px; menor que a tela com a escala de render abaixo de 100%);
   * `dpr`: px do alvo por px de CSS; `luz`: a luz da cena (à noite o branco
   * não acende).
   */
  atualizar(largura: number, altura: number, dpr: number, luz: THREE.Color): void {
    const vivasL = this.simulacao.preencherLinhas(this.posL, this.outroL, this.alfaL, this.largL);
    this.linhas.visible = vivasL > 0;
    if (vivasL > 0) {
      for (let p = 0; p < MAX_LINHAS * PONTOS_LINHA; p++) {
        const s = p * 3;
        for (let lado = 0; lado < 2; lado++) {
          const v = p * 2 + lado;
          this.gPos[v * 3] = this.posL[s];
          this.gPos[v * 3 + 1] = this.posL[s + 1];
          this.gPos[v * 3 + 2] = this.posL[s + 2];
          this.gOutro[v * 3] = this.outroL[s];
          this.gOutro[v * 3 + 1] = this.outroL[s + 1];
          this.gOutro[v * 3 + 2] = this.outroL[s + 2];
          this.gLado[v * 2] = (lado === 0 ? -1 : 1) * this.largL[p];
          this.gLado[v * 2 + 1] = this.alfaL[p];
        }
      }
      const g = this.linhas.geometry;
      g.getAttribute('position').needsUpdate = true;
      g.getAttribute('outro').needsUpdate = true;
      g.getAttribute('ladoAlfa').needsUpdate = true;
      const u = this.linhas.material.uniforms;
      // `uTela` é a meia tela (NDC × meia tela = px a partir do centro).
      (u.uTela.value as THREE.Vector2).set(Math.max(1, largura) * 0.5, Math.max(1, altura) * 0.5);
      // Meia largura em px do alvo (R13b: a fita em véu, `linhas_r13b`; o piso é `linhas.piso_px`).
      u.uLargura.value = 0.5 * Math.max(LINHAS.pisoPx, LINHAS_R13B.larguraCss * dpr);
      u.uSuave.value = LINHAS_R13B.suavidade;
      (u.uLuz.value as THREE.Color).copy(luz);
    }
    const vivasP = this.simulacao.preencherParticulas(this.posP, this.corP, this.tamP, this.formaP);
    this.pontos.visible = vivasP > 0;
    if (vivasP > 0) {
      const g = this.pontos.geometry;
      g.getAttribute('position').needsUpdate = true;
      g.getAttribute('cor').needsUpdate = true;
      g.getAttribute('tamanho').needsUpdate = true;
      g.getAttribute('forma').needsUpdate = true;
      const u = this.pontos.material.uniforms;
      u.uAltura.value = altura;
      u.uPiso.value = Math.max(2, Math.round(1.5 * dpr));
      (u.uLuz.value as THREE.Color).copy(luz);
    }
  }
}
