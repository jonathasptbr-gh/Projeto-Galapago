import type * as THREE from 'three';
import { type PontosDinamicos, criarPontosDinamicos, subirPontos } from './pontos_dinamicos';
import { MAX_NUVEM, NuvemCratera } from './sim/nuvem_cratera';

/**
 * M-L9: a nuvem da cratera (poeira, torrões, névoa e gotas) num único
 * Points/material com buffers fixos (`pontos_dinamicos`). Os rolos são discos
 * macios de borda difusa; as balísticas, pontos mais firmes. A lógica (quando
 * nasce, cresce e some) é a de `sim/nuvem_cratera.ts`.
 */
export class NuvemCrateraView {
  readonly simulacao = new NuvemCratera();
  readonly pontos: PontosDinamicos;
  private readonly posicoes = new Float32Array(MAX_NUVEM * 3);
  private readonly formas = new Float32Array(MAX_NUVEM * 2);
  private readonly cores = new Float32Array(MAX_NUVEM * 3);

  constructor(scene: THREE.Scene) {
    this.pontos = criarPontosDinamicos(scene, 'nuvem-cratera', {
      position: [this.posicoes, 3], forma: [this.formas, 2], cor: [this.cores, 3],
    }, `
        attribute vec2 forma;
        attribute vec3 cor;
        uniform float uAltura;
        varying float vAlfa;
        varying float vMacio;
        varying vec3 vCor;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          // Na câmera ortográfica (w = 1) o tamanho na tela não depende da distância.
          gl_PointSize = max(1.0, forma.x * uAltura * projectionMatrix[1][1] * 0.5 / gl_Position.w);
          vAlfa = forma.y;
          // Rolos (diâmetro grande) têm borda difusa; torrão e gota, firme.
          vMacio = smoothstep(0.3, 0.8, forma.x);
          vCor = cor;
          #include <fog_vertex>
        }`, `
        uniform vec3 uLuz;
        varying float vAlfa;
        varying float vMacio;
        varying vec3 vCor;
        #include <fog_pars_fragment>
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r = length(p);
          float borda = mix(0.72, 0.05, vMacio);
          float alfa = (1.0 - smoothstep(borda, 1.0, r)) * vAlfa;
          if (alfa < 0.01) discard;
          // Um pouco mais claro em cima: o rolo lê como volume, não disco chapado.
          float topo = 0.88 + 0.2 * clamp(-p.y * 0.5 + 0.5, 0.0, 1.0);
          gl_FragColor = vec4(vCor * uLuz * topo, alfa);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`);
  }

  /**
   * `pendente` diz se um chunk do selo ainda monta (a nuvem se sustenta).
   * `alturaPixels` é a altura do alvo da cena em px, como nos respingos.
   */
  atualizar(tempo: number, pendente: (cx: number, cz: number) => boolean, alturaPixels: number, luz: THREE.Color): void {
    this.simulacao.atualizar(tempo, pendente);
    this.pontos.visible = this.simulacao.ativos > 0;
    if (!this.pontos.visible) return;
    this.simulacao.preencher(tempo, this.posicoes, this.formas, this.cores);
    subirPontos(this.pontos, alturaPixels, luz);
  }
}
