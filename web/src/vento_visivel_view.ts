/**
 * A POEIRA E AS GOTÍCULAS DO VENTO NO DESENHO (AC12) — a conta mora em
 * `sim/vento_visivel`. Uma chamada só, buffers fixos (o pool da sim): `Points`
 * de PIXELS QUADRADOS (o estilo das gotículas), do tamanho em metros, com piso
 * de 2 px. Sem nada vivo, fica escondida (custo zero na brisa calma).
 */
import * as THREE from 'three';
import { MAX_PARTICULAS, VentoVisivel } from './sim/vento_visivel';

export class VentoVisivelView {
  readonly simulacao = new VentoVisivel(4242);
  readonly pontos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly posP = new Float32Array(MAX_PARTICULAS * 3);
  private readonly corP = new Float32Array(MAX_PARTICULAS * 4);
  private readonly tamP = new Float32Array(MAX_PARTICULAS);

  constructor(scene: THREE.Scene) {
    const geoP = new THREE.BufferGeometry();
    geoP.setAttribute('position', new THREE.BufferAttribute(this.posP, 3).setUsage(THREE.DynamicDrawUsage));
    geoP.setAttribute('cor', new THREE.BufferAttribute(this.corP, 4).setUsage(THREE.DynamicDrawUsage));
    geoP.setAttribute('tamanho', new THREE.BufferAttribute(this.tamP, 1).setUsage(THREE.DynamicDrawUsage));
    const matP = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      uniforms: { uAltura: { value: 1 }, uPiso: { value: 2 }, uLuz: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `
        attribute vec4 cor;
        attribute float tamanho;
        uniform float uAltura;
        uniform float uPiso;
        varying vec4 vCor;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          // Pixel inteiro (quadrado nítido), do tamanho em metros na ortográfica.
          gl_PointSize = tamanho > 0.0 ? max(uPiso, floor(tamanho * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w + 0.5)) : 0.0;
          vCor = cor;
        }`,
      fragmentShader: `
        uniform vec3 uLuz;
        varying vec4 vCor;
        void main() {
          if (vCor.a < 0.01) discard;
          gl_FragColor = vec4(vCor.rgb * uLuz, vCor.a);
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
   * Sobe os buffers do quadro. `altura`: a do alvo em que a cena é desenhada
   * (px; menor que a tela com a escala de render abaixo de 100%); `dpr`: px do
   * alvo por px de CSS; `luz`: a luz da cena (à noite o branco não acende).
   */
  atualizar(altura: number, dpr: number, luz: THREE.Color): void {
    const vivasP = this.simulacao.preencherParticulas(this.posP, this.corP, this.tamP);
    this.pontos.visible = vivasP > 0;
    if (vivasP > 0) {
      const g = this.pontos.geometry;
      g.getAttribute('position').needsUpdate = true;
      g.getAttribute('cor').needsUpdate = true;
      g.getAttribute('tamanho').needsUpdate = true;
      const u = this.pontos.material.uniforms;
      u.uAltura.value = altura;
      u.uPiso.value = Math.max(2, Math.round(1.5 * dpr));
      (u.uLuz.value as THREE.Color).copy(luz);
    }
  }
}
