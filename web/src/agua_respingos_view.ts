import type * as THREE from 'three';
import { type PontosDinamicos, criarPontosDinamicos, subirPontos } from './pontos_dinamicos';
import { MAX_RESPINGOS, RespingosAgua } from './sim/agua_respingos';

/** Gotas A5d: um único Points/material, buffers fixos; nada segue a câmera.
 * O clima reenrola partículas em volta do foco, portanto não serve para estes
 * contatos. Reutiliza o desenho por pontos, não a caixa móvel de chuva/neve. */
export class RespingosAguaView {
  readonly simulacao = new RespingosAgua();
  readonly pontos: PontosDinamicos;
  private readonly posicoes = new Float32Array(MAX_RESPINGOS * 3);
  private readonly formas = new Float32Array(MAX_RESPINGOS * 2);

  constructor(scene: THREE.Scene) {
    this.pontos = criarPontosDinamicos(scene, 'respingos-caminhada', {
      position: [this.posicoes, 3], forma: [this.formas, 2],
    }, `
        attribute vec2 forma;
        uniform float uAltura;
        varying float vAlfa;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = max(1.0, forma.x * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w);
          vAlfa = forma.y;
          #include <fog_vertex>
        }`, `
        uniform vec3 uLuz;
        varying float vAlfa;
        #include <fog_pars_fragment>
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r = length(p * vec2(1.0, 0.85));
          float alfa = (1.0 - smoothstep(0.72, 1.0, r)) * vAlfa;
          if (alfa < 0.01) discard;
          // Corpo translúcido frio e um pequeno ponto claro, não espuma/anéis.
          float brilho = 1.0 - smoothstep(0.0, 0.48, length(p - vec2(-0.22, -0.28)));
          vec3 cor = mix(vec3(0.46, 0.77, 0.87), vec3(0.95, 0.99, 1.0), 0.55 + 0.45 * brilho);
          gl_FragColor = vec4(cor * uLuz, alfa);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`);
  }

  /** `alturaPixels`: a altura do alvo em que a cena é desenhada (o tamanho da gota é em metros). */
  atualizar(tempo: number, alturaPixels: number, luz: THREE.Color): void {
    // N4: sem gota viva, preencher só zeraria formas que já são zero (ou que
    // não sobem com os pontos escondidos; a próxima gota preenche tudo).
    if (this.simulacao.ativos === 0) {
      this.pontos.visible = false;
      return;
    }
    this.simulacao.preencher(tempo, this.posicoes, this.formas);
    this.pontos.visible = this.simulacao.ativos > 0;
    if (!this.pontos.visible) return;
    subirPontos(this.pontos, alturaPixels, luz);
  }
}
