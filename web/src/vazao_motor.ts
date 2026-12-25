/**
 * FPS REAL SEM LIMITE: quem roda o jogo sem esperar a tela, só no mundo de ensaio e só durante o teste.
 *
 * O navegador entrega um `requestAnimationFrame` por atualização da tela, mas não limita quanto se trabalha
 * entre dois deles. Aqui o quadro inteiro do jogo (`quadro`, o mesmo do laço) roda de uma mensagem do
 * `MessageChannel` à outra: o navegador respira entre elas e os toques entram. Depois de cada quadro vai uma
 * `fenceSync`, conferida sem bloquear: o quadro só conta quando a GPU passou por ela.
 *
 * Nenhum quadro some sem ser desenhado. A cerca e o `flush` fecham o quadro antes de o seguinte existir, então
 * o driver não tem como saber que ele será coberto. E a GPU mesma conta: depois de cada quadro, um ponto lê o
 * contador anterior e um pixel da imagem pronta e grava o contador + 1. No fim de cada trecho ele é lido e
 * tem de dar os quadros enviados (`provados`).
 */
import * as THREE from 'three';
import { VERTICE } from './carga_gpu';
import type { CargaCpu } from './sim/carga_cpu';
import { ContaVazao, trechoCheio, vazaoCompleta, type PlanoVazao, type TrechoVazao } from './sim/vazao';

/** Sem resposta da GPU por tanto tempo (ms), o teste desiste: o contexto se perdeu ou o aparelho travou. */
const DESISTE_MS = 60_000;
/** E voltas do laço sem desenho nenhum. */
const SEM_DESENHO_MAX = 2000;

const FRAGMENTO = `precision highp float;
precision highp usampler2D;
uniform usampler2D tAnterior;
uniform sampler2D tPixel;
out uvec4 conta;
void main() {
  uvec4 a = texelFetch(tAnterior, ivec2(0), 0);
  uvec4 p = uvec4(texelFetch(tPixel, ivec2(0), 0) * 255.0 + 0.5);
  conta = uvec4(a.x + 1u, a.y * 31u + p.r + p.g * 256u + p.b * 65536u, 0u, 1u);
}`;

/** O contador que mora na GPU: cada conta depende da anterior e da imagem do quadro. */
class ContadorNaGpu {
  private readonly alvos = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, {
    format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', depthBuffer: false,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false,
  }));
  private readonly pixel = new THREE.FramebufferTexture(1, 1);
  private readonly material = new THREE.RawShaderMaterial({
    name: 'vazao-contador', glslVersion: THREE.GLSL3, vertexShader: VERTICE, fragmentShader: FRAGMENTO,
    uniforms: { tAnterior: { value: null }, tPixel: { value: this.pixel } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  private readonly malha = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
  private readonly cena = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly lido = new Uint32Array(4);
  private readonly onde = new THREE.Vector2();
  private lado = 0;

  constructor(private readonly r: THREE.WebGLRenderer) {
    this.malha.frustumCulled = false;
    this.cena.add(this.malha);
    // Já em zero na GPU: sem isto o three ligaria no lugar do anterior uma textura vazia de outro tipo, e a primeira soma se perderia.
    for (const a of this.alvos) r.initRenderTarget(a);
  }

  /** O quadro acabou de ser mandado para a tela: soma um. */
  somar(): void {
    const { r } = this, antes = r.getRenderTarget();
    r.setRenderTarget(null);
    r.getDrawingBufferSize(this.onde).multiplyScalar(0.5).floor();
    r.copyFramebufferToTexture(this.pixel, this.onde);
    this.material.uniforms.tAnterior.value = this.alvos[this.lado].texture;
    this.lado = 1 - this.lado;
    r.setRenderTarget(this.alvos[this.lado]);
    r.render(this.cena, this.camera);
    r.setRenderTarget(antes);
  }

  /** Quantos a GPU contou até aqui (espera por ela). */
  ler(): number {
    const { r } = this, antes = r.getRenderTarget(), gl = r.getContext() as WebGL2RenderingContext;
    r.setRenderTarget(this.alvos[this.lado]);
    gl.readPixels(0, 0, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, this.lido);
    r.setRenderTarget(antes);
    return this.lido[0];
  }

  soltar(): void {
    for (const a of this.alvos) a.dispose();
    this.pixel.dispose();
    this.material.dispose();
    this.malha.geometry.dispose();
  }
}

export interface ContextoVazao {
  renderer: () => THREE.WebGLRenderer;
  /** Um quadro inteiro do jogo, com o relógio em `agora`. */
  quadro(agora: number): void;
  /** As cargas fixas no relógio de agora (ms). */
  cargaGpu(): number | null;
  cargaCpu: CargaCpu;
}

export interface MedidaVazao {
  trechos: TrechoVazao[];
  enviados: number;
  /** Os que a GPU contou, lidos no fim do último trecho inteiro, e quantos tinham ido até ali. */
  provados: number;
  enviados_na_prova: number;
  /** Voltas do laço em que o jogo não chegou a desenhar: não entram na conta. */
  sem_desenho: number;
  /** As cargas fixas logo antes do primeiro quadro (ms). */
  carga_antes_ms: { gpu: number | null; cpu: number };
}

export class MotorVazao {
  private readonly canal = new MessageChannel();
  private plano: PlanoVazao | null = null;
  private conta = new ContaVazao();
  private cercas: { cerca: WebGLSync; desde: number }[] = [];
  private contador: ContadorNaGpu | null = null;
  private medida: MedidaVazao | null = null;
  private inicio = 0;
  private ultimo = -Infinity;
  private esvaziando = false;
  private aoFim: (erro: unknown) => void = () => {};

  constructor(private readonly ctx: ContextoVazao) {
    this.canal.port1.onmessage = () => this.passo();
  }

  get ativo(): boolean {
    return this.plano !== null;
  }

  /** O laço da tela pergunta: `true`, o quadro não é dele. Logo depois do teste, o carimbo da tela ainda pode ser anterior ao último quadro. */
  segura(agora: number): boolean {
    return this.ativo || agora < this.ultimo;
  }

  /** Começa na mensagem seguinte; `aoFim` recebe `null` no fim ou o erro que o parou. */
  comecar(plano: PlanoVazao, aoFim: (erro: unknown) => void): void {
    this.parar();
    this.plano = plano;
    this.aoFim = aoFim;
    this.medida = null;
    this.esvaziando = false;
    this.canal.port2.postMessage(null);
  }

  /** O único caminho de saída: fim, erro, cancelar e app no fundo. Guarda o trecho em curso até o último quadro terminado. */
  parar(): MedidaVazao | null {
    if (this.plano && this.medida) this.fecharTrecho(false, null, null);
    this.plano = null;
    const gl = this.ctx.renderer().getContext() as WebGL2RenderingContext;
    for (const { cerca } of this.cercas) gl.deleteSync(cerca);
    this.cercas = [];
    this.contador?.soltar();
    this.contador = null;
    return this.medida;
  }

  private passo(): void {
    if (!this.plano) return;
    try {
      this.andar(this.plano);
    } catch (e) {
      this.parar();
      this.aoFim(e);
    }
    // O quadro pode ter parado o teste (cancelar, erro do roteiro).
    if (this.plano) this.canal.port2.postMessage(null);
  }

  private andar(plano: PlanoVazao): void {
    if (!this.medida) {
      this.contador = new ContadorNaGpu(this.ctx.renderer());
      const gpu = this.ctx.cargaGpu();
      this.medida = { trechos: [], enviados: 0, provados: 0, enviados_na_prova: 0, sem_desenho: 0, carga_antes_ms: { gpu, cpu: this.ctx.cargaCpu.amostra() } };
      this.inicio = performance.now();
      this.conta = new ContaVazao();
      return;
    }
    this.recolher();
    const agora = performance.now(), acalmando = !this.medida.trechos.length;
    this.esvaziando ||= trechoCheio(plano, acalmando, this.conta.decorrido(agora), this.conta.enviados);
    if (!this.esvaziando) {
      if (this.conta.cabe(agora)) this.desenhar(agora);
      return;
    }
    if (this.conta.naFila) return;
    // A fila está vazia: ler o contador não segura nada, e as cargas medem o relógio em que se jogou.
    this.medida.provados = this.contador!.ler();
    this.medida.enviados_na_prova = this.medida.enviados;
    const gpu = this.ctx.cargaGpu();
    this.fecharTrecho(true, gpu, this.ctx.cargaCpu.amostra());
    this.esvaziando = false;
    if (!vazaoCompleta(plano, this.medida.trechos)) return;
    this.parar();
    this.aoFim(null);
  }

  private desenhar(agora: number): void {
    const r = this.ctx.renderer(), antes = r.info.render.frame, gl = r.getContext() as WebGL2RenderingContext;
    this.ultimo = agora;
    this.ctx.quadro(agora);
    if (!this.plano) return;
    if (r.info.render.frame === antes) {
      if (++this.medida!.sem_desenho > SEM_DESENHO_MAX) throw new Error('o jogo não está desenhando');
      return;
    }
    this.contador!.somar();
    const cerca = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!cerca) throw new Error('a GPU não deu a cerca do quadro');
    gl.flush();
    const fim = performance.now();
    this.cercas.push({ cerca, desde: fim });
    this.conta.enviou(agora, fim);
    this.medida!.enviados++;
  }

  /** Os quadros que a GPU terminou, do mais velho ao mais novo, sem esperar por nenhum. */
  private recolher(): void {
    const gl = this.ctx.renderer().getContext() as WebGL2RenderingContext;
    while (this.cercas.length) {
      const { cerca, desde } = this.cercas[0], estado = gl.clientWaitSync(cerca, 0, 0), agora = performance.now();
      if (estado === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('a GPU perdeu o desenho');
      if (estado === gl.TIMEOUT_EXPIRED) {
        if (agora - desde > DESISTE_MS) throw new Error('a GPU não respondeu');
        return;
      }
      gl.deleteSync(cerca);
      this.cercas.shift();
      this.conta.terminou(agora);
    }
  }

  private fecharTrecho(inteiro: boolean, carga_gpu_ms: number | null, carga_cpu_ms: number | null): void {
    const m = this.medida!, c = this.conta.fechar();
    if (c) m.trechos.push({ acalmando: !m.trechos.length, inteiro, t_s: (performance.now() - this.inicio) / 1000, ...c, carga_gpu_ms, carga_cpu_ms });
    this.conta = new ContaVazao();
  }
}
