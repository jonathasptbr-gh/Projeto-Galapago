/**
 * A CARGA FIXA da GPU: um desenho que não é do jogo e nunca muda, medido junto do quadro. O relógio da GPU
 * do celular varia quase duas vezes sozinho; como a carga é a mesma, o tempo dela diz em que relógio o
 * quadro foi medido (`relogioDe`, em `sim/potencial`).
 *
 * É do tipo que limita o jogo: pixels com leitura de textura, cada leitura no lugar que a anterior mandou.
 * Tem alvo, textura e programa próprios, sem nada da cena. Mudar qualquer número daqui faz de cada resultado
 * antigo outra régua: `carga_gpu.test.ts` guarda a assinatura.
 */
import * as THREE from 'three';
import { RAJADA, cargaDe, custoDaRajada } from './sim/potencial';
import { sorteio } from './sim/rng';

/** Lado do alvo (px): perto dos pixels de um quadro em 720p. */
const LADO = 1024;
const LEITURAS = 64;
const LADO_RUIDO = 256;
/** Desenhos que ficam na fila entre um quadro e outro do aquecimento. */
const NA_FILA = 3;

/** A tela inteira num desenho só. */
export const VERTICE = `in vec3 position;
void main() { gl_Position = vec4(position, 1.0); }`;
/** Lê o desenho anterior: sem isso o aparelho poderia pular os desenhos que ninguém olha. */
const FRAGMENTO = `precision highp float;
uniform sampler2D tRuido, tAnterior;
out vec4 cor;
void main() {
  vec4 a = texelFetch(tAnterior, ivec2(gl_FragCoord.xy), 0);
  vec2 p = gl_FragCoord.xy * 0.0371 + a.xy * 0.13;
  for (int i = 0; i < ${LEITURAS}; i++) {
    vec4 t = texture(tRuido, p);
    a = a * 0.5 + t * 0.5;
    p = p * 1.013 + t.zw * 0.05 + vec2(0.17, 0.31);
  }
  cor = a;
}`;

function ruido(): Uint8Array {
  const s = sorteio(20261225);
  return Uint8Array.from({ length: LADO_RUIDO * LADO_RUIDO * 4 }, () => Math.floor(s() * 256));
}

/** Tudo o que faz a carga ser a mesma em toda versão; o teste guarda a assinatura: mudou, as rodadas deixam de se comparar. */
export const definicaoDaCarga = (): { textos: string[]; numeros: number[]; ruido: Uint8Array } =>
  ({ textos: [VERTICE, FRAGMENTO], numeros: [LADO, LEITURAS, LADO_RUIDO, RAJADA], ruido: ruido() });

const PIXEL = new Uint8Array(4);

export class CargaFixa {
  private pecas: { alvos: THREE.WebGLRenderTarget[]; material: THREE.RawShaderMaterial; cena: THREE.Scene; camera: THREE.Camera } | null = null;
  private vez = 0;
  private lado = 0;

  constructor(private readonly renderer: () => THREE.WebGLRenderer) {}

  /** Compila, sobe a textura e faz os dois alvos: antes de qualquer medida, que nela nada pode nascer. */
  preparar(): void {
    if (this.pecas) return;
    const { textos: [vertexShader, fragmentShader], ruido: pontos } = definicaoDaCarga();
    const textura = new THREE.DataTexture(pontos, LADO_RUIDO, LADO_RUIDO, THREE.RGBAFormat);
    textura.wrapS = textura.wrapT = THREE.RepeatWrapping;
    textura.minFilter = textura.magFilter = THREE.LinearFilter;
    textura.needsUpdate = true;
    const material = new THREE.RawShaderMaterial({
      name: 'carga-fixa', glslVersion: THREE.GLSL3, vertexShader, fragmentShader,
      uniforms: { tRuido: { value: textura }, tAnterior: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), cena = new THREE.Scene();
    tela.frustumCulled = false;
    cena.add(tela);
    const alvos = [0, 1].map(() => new THREE.WebGLRenderTarget(LADO, LADO, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    this.pecas = { alvos, material, cena, camera: new THREE.Camera() };
    this.noAlvo(() => this.correr(2));
  }

  /** ms de um desenho da carga com a GPU ocupada: a mesma conta da rajada do quadro, com a longa e a curta trocando de ordem. */
  amostra(longaAntes = this.vez++ % 2 === 1): number {
    this.preparar();
    return this.noAlvo(() => {
      this.correr(1);
      const a = this.correr(longaAntes ? RAJADA : 1), b = this.correr(longaAntes ? 1 : RAJADA);
      return longaAntes ? custoDaRajada(b, a) : custoDaRajada(a, b);
    });
  }

  /** Um relance no relógio de agora, sem levá-lo a lugar nenhum: uma amostra só, sempre na mesma ordem. */
  relance(): number | null {
    return cargaDe([this.amostra(false)]);
  }

  /** Um bloco do aquecimento: a carga sem pausa. Deixa desenhos na fila, para a GPU não parar até o quadro seguinte. */
  bloco(): number | null {
    const carga = cargaDe([this.amostra(false), this.amostra(true)]);
    this.encher();
    return carga;
  }

  /** Manda desenhos da carga sem esperar por eles: a GPU segue ocupada enquanto a CPU faz outra coisa. */
  private encher(): void {
    this.preparar();
    this.noAlvo(() => {
      this.enviar(NA_FILA);
      this.renderer().getContext().flush();
    });
  }

  /** `n` amostras seguidas, depois de duas que tiram a GPU do relógio baixo. */
  serie(n: number): number[] {
    for (let k = 0; k < 2; k++) this.amostra();
    return Array.from({ length: n }, () => this.amostra());
  }

  private noAlvo<T>(f: () => T): T {
    const r = this.renderer(), antes = r.getRenderTarget();
    try {
      return f();
    } finally {
      r.setRenderTarget(antes);
    }
  }

  private enviar(n: number): void {
    const { alvos, material, cena, camera } = this.pecas!, r = this.renderer();
    for (let k = 0; k < n; k++) {
      material.uniforms.tAnterior.value = alvos[this.lado].texture;
      this.lado = 1 - this.lado;
      r.setRenderTarget(alvos[this.lado]);
      r.render(cena, camera);
    }
  }

  /** O tempo de `n` desenhos seguidos até ler 1 pixel do último. */
  private correr(n: number): number {
    const gl = this.renderer().getContext(), t = performance.now();
    this.enviar(n);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PIXEL);
    return performance.now() - t;
  }
}
