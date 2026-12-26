/**
 * A CPU DO DESENHO, só no MAPA DE TESTES: onde vai o tempo de `Pipeline.render` e quanto dele é trabalho
 * nosso, relógio baixo ou espera pela fila da GPU. Fora do mapa nada disto está ligado.
 *
 * - `jogo`: as etapas do desenho nos quadros que a estação mediu, com o jogo andando.
 * - Depois da medida e da amostra da GPU, o jogo para e o mesmo quadro, com a sombra refeita, se desenha
 *   no ritmo da tela, com cada chamada GL cronometrada, sem pausa e, com o GL vazio, das duas formas.
 */
import type * as THREE from 'three';
import { cronometrarGl, esvaziarGl, semChamadas, type ChamadasGl, type PassouNoVazio } from './gl_medido';
import type { Pipeline } from './render';
import { ETAPAS_DO_DESENHO, lerRegimes, r2, resumirRegime, type LeituraCpu, type RegimeCpu, type RegimesCpu } from './sim/potencial';
import { categoriaDe } from './visibilidade';

const [ESPELHO, MATRIZES, CORTES, PERCURSO, SOMBRA, CENA, AGUA, POS] = ETAPAS_DO_DESENHO.map((_, i) => i);

export interface ContextoMedidaCpu {
  pipeline: Pipeline;
  cena: THREE.Scene;
  camera: () => THREE.Camera;
  /** O próximo desenho refaz a sombra. */
  invalidarSombra(): void;
  /** Espera a GPU acabar o que tem. */
  esperarGpu(): void;
}

/** Quadros de cada regime; os seguidos vão em grupos, cada um com a fila vazia no começo. */
export interface QuadrosDaCpu { ritmo: number; longas: number; grupos: number; seguidos: number }
export const QUADROS_DA_CPU: QuadrosDaCpu = { ritmo: 16, longas: 6, grupos: 3, seguidos: 6 };
/** Quadros descartados no começo de cada trecho no ritmo da tela: o relógio ainda é o do trecho anterior. */
const DESCARTE = 4;

export interface ResultadoCpu extends RegimesCpu, LeituraCpu {
  /** O desenho no jogo andando; `render_ms` é a fase do registro nos mesmos quadros, que as etapas têm de somar. */
  jogo: (RegimeCpu & { render_ms: number }) | null;
  /** Por quadro: chamadas GL, o tempo nelas e as de mais de 0,5 ms (`quais`: no total dos quadros). */
  chamadas_gl: (ChamadasGl & { quadros: number }) | null;
  /** O que passou ao driver com o GL vazio e se o quadro seguinte saiu com os mesmos pixels; `null`: não chegou lá. */
  passou_no_vazio: PassouNoVazio | null;
  voltou_igual: boolean | null;
  erro: string | null;
}

type Regime = keyof RegimesCpu;

export class MedidaCpu {
  private readonly atual = new Float64Array(ETAPAS_DO_DESENHO.length);
  private t = 0;
  /** Dentro de uma lâmina de água: o desenho que ela faz por dentro é dela. */
  private naAgua = false;
  private soltarEtapas: (() => void) | null = null;
  private soltarGl: (() => void) | null = null;
  private soltarParado: (() => void) | null = null;
  private fila: (() => void)[] = [];
  private jogo: number[] = [];
  private renderMs = 0;
  private series: Record<Regime, number[]> = { no_ritmo: [], seguidos: [], vazio_no_ritmo: [], vazio_seguidos: [] };
  private chamadas: (ChamadasGl & { quadros: number }) | null = null;
  private passou: PassouNoVazio | null = null;
  private voltou: boolean | null = null;
  private erro: string | null = null;

  constructor(private readonly ctx: ContextoMedidaCpu) {}

  /** Uma estação nova: solta o que estiver ligado e esquece a anterior. */
  zerar(): void {
    this.parar();
    this.jogo = [];
    this.renderMs = 0;
    this.series = { no_ritmo: [], seguidos: [], vazio_no_ritmo: [], vazio_seguidos: [] };
    this.chamadas = this.passou = this.voltou = this.erro = null;
  }

  /** Marca as etapas de cada desenho dali em diante. Um desenho no meio de outro (o da água) não marca. */
  ligarEtapas(): void {
    if (this.soltarEtapas) return;
    const { pipeline, cena } = this.ctx, mapa = pipeline.renderer.shadowMap, voltas: (() => void)[] = [];
    const antes = cena.onBeforeRender, depois = cena.onAfterRender, passe = mapa.render, espelhar = pipeline.antesDaCena;
    const [marcar, fora] = [(e: number): void => this.marcar(e), (): boolean => !this.naAgua];
    cena.onBeforeRender = function (...a) {
      if (fora()) marcar(MATRIZES);
      antes.apply(this, a);
      if (fora()) marcar(CORTES);
    };
    cena.onAfterRender = function (...a) {
      if (fora()) marcar(CENA);
      depois.apply(this, a);
      if (fora()) marcar(CORTES);
    };
    mapa.render = (...a) => {
      const minha = a[1] === cena && fora();
      if (minha) marcar(PERCURSO);
      passe.apply(mapa, a);
      if (minha) marcar(SOMBRA);
    };
    // DS37: o alvo do espelho se desenha antes de a cena começar, e contava como matrizes.
    pipeline.antesDaCena = espelhar && ((...a) => {
      marcar(MATRIZES);
      espelhar(...a);
      marcar(ESPELHO);
    });
    voltas.push(() => {
      pipeline.antesDaCena = espelhar;
      cena.onBeforeRender = antes;
      cena.onAfterRender = depois;
      mapa.render = passe;
    });
    cena.traverse((o) => {
      if (categoriaDe(o) !== 'agua') return;
      const a = o.onBeforeRender, d = o.onAfterRender, medida = this;
      o.onBeforeRender = function (...x) {
        medida.marcar(CENA);
        medida.naAgua = true;
        a.apply(this, x);
      };
      o.onAfterRender = function (...x) {
        d.apply(this, x);
        medida.naAgua = false;
        medida.marcar(AGUA);
      };
      voltas.push(() => {
        o.onBeforeRender = a;
        o.onAfterRender = d;
      });
    });
    pipeline.medida = {
      abrir: () => {
        this.atual.fill(0);
        this.naAgua = false;
        this.t = performance.now();
      },
      fechar: () => this.marcar(POS),
    };
    this.soltarEtapas = () => {
      pipeline.medida = null;
      for (const v of voltas) v();
    };
  }

  private marcar(etapa: number): void {
    const t = performance.now();
    this.atual[etapa] += t - this.t;
    this.t = t;
  }

  /** As etapas do último desenho (ms), com as marcas ligadas: para o quadro perdido da corrida. */
  etapasDoDesenho(): Record<(typeof ETAPAS_DO_DESENHO)[number], number> {
    return Object.fromEntries(ETAPAS_DO_DESENHO.map((nome, e) => [nome, r2(this.atual[e])])) as Record<(typeof ETAPAS_DO_DESENHO)[number], number>;
  }

  /** O quadro do jogo que acabou entra na conta, com a fase `render` que o registro mediu nele. */
  guardarQuadro(renderMs: number): void {
    this.jogo.push(...this.atual);
    this.renderMs += renderMs;
  }

  /** Para o jogo e começa os desenhos do quadro parado, um passo por quadro da tela (`quadro`). */
  comecar(n: QuadrosDaCpu = QUADROS_DA_CPU): void {
    const { pipeline } = this.ctx, gl = pipeline.renderer.getContext(), cronometro = pipeline.cronometro;
    const vezes = (k: number, f: (i: number) => void): (() => void)[] => Array.from({ length: k }, (_, i) => () => f(i));
    const noRitmo = (r: Regime): (() => void)[] => vezes(DESCARTE + n.ritmo, (i) => this.desenhar(i < DESCARTE ? null : r));
    const semPausa = (r: Regime): (() => void)[] => vezes(n.grupos, () => {
      this.ctx.esperarGpu();
      for (let k = 0; k <= n.seguidos; k++) this.desenhar(k ? r : null);
    });
    let foto: Uint32Array | null = null;
    pipeline.cronometro = null;
    // Sem o contexto, ou com a tela de outro tamanho, nascem alvos novos: as funções têm de ser as de verdade.
    // Na captura, antes de o jogo refazer os dele.
    const ouvir = (onde: EventTarget, evento: string, motivo: string): (() => void) => {
      const sair = (): void => {
        this.erro ??= motivo;
        this.parar();
      };
      onde.addEventListener(evento, sair, { capture: true });
      return () => onde.removeEventListener(evento, sair, { capture: true });
    };
    const calar = [ouvir(gl.canvas, 'webglcontextlost', 'contexto perdido'), ouvir(window, 'resize', 'a tela mudou'), ouvir(window, 'orientationchange', 'a tela mudou')];
    this.soltarParado = () => {
      pipeline.cronometro = cronometro;
      for (const c of calar) c();
    };
    this.ligarEtapas();
    this.fila = [
      ...noRitmo('no_ritmo'),
      () => {
        this.chamadas = { quadros: 0, ...semChamadas() };
        this.soltarGl = cronometrarGl(gl, this.chamadas);
      },
      ...vezes(n.longas, () => {
        this.desenhar(null);
        this.chamadas!.quadros++;
      }),
      () => this.devolverGl(),
      ...semPausa('seguidos'),
      () => {
        foto = this.fotografar();
        this.passou = { envios: 0, alvos: 0 };
        // O three religa tudo do zero: assim o GL vazio sabe o que está ligado.
        pipeline.renderer.resetState();
        const soltar = esvaziarGl(gl, this.passou);
        this.soltarGl = () => {
          soltar();
          this.soltarEstado();
        };
      },
      ...noRitmo('vazio_no_ritmo'),
      ...semPausa('vazio_seguidos'),
      () => {
        this.devolverGl();
        const agora = this.fotografar();
        this.voltou = foto!.length === agora.length && foto!.every((v, i) => v === agora[i]);
      },
    ];
  }

  /**
   * `true`: o quadro da tela foi da medida, e o jogo não anda. Um erro sai daqui com tudo devolvido, mas quem
   * chama não segue desenhando a mesma página: o three não desempilha o desenho que parou no meio.
   */
  quadro(): boolean {
    const passo = this.fila.shift();
    if (!passo) return false;
    try {
      passo();
    } catch (e) {
      this.erro = e instanceof Error ? e.message : String(e);
      this.parar();
      throw e;
    }
    if (!this.fila.length) this.parar();
    return true;
  }

  /** O único caminho de saída (fim, erro, cancelar, app no fundo): o GL, o relógio da GPU e as marcas voltam. */
  parar(): void {
    this.fila = [];
    this.devolverGl();
    this.soltarEtapas?.();
    this.soltarParado?.();
    this.soltarEtapas = this.soltarParado = null;
  }

  private devolverGl(): void {
    const soltar = this.soltarGl;
    this.soltarGl = null;
    soltar?.();
  }

  /** O three esquece o que crê já ter mandado (estado, uniforms, sombra): com o GL vazio, nada disso chegou. */
  private soltarEstado(): void {
    const r = this.ctx.pipeline.renderer;
    type Uniforme = { cache?: unknown[]; seq?: Uniforme[] };
    const esquecer = (us: Uniforme[]): void => {
      for (const u of us) {
        if (u.cache) u.cache.length = 0;
        if (u.seq) esquecer(u.seq);
      }
    };
    for (const p of r.info.programs ?? []) esquecer((p.getUniforms() as unknown as { seq: Uniforme[] }).seq);
    r.resetState();
    this.ctx.invalidarSombra();
  }

  private desenhar(regime: Regime | null): void {
    this.ctx.invalidarSombra();
    this.ctx.pipeline.render(this.ctx.cena, this.ctx.camera());
    if (regime) this.series[regime].push(...this.atual);
  }

  /** O quadro parado desenhado agora, em pixels da tela. */
  private fotografar(): Uint32Array {
    this.desenhar(null);
    const gl = this.ctx.pipeline.renderer.getContext(), [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight], px = new Uint32Array(w * h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
    return px;
  }

  resultado(): ResultadoCpu {
    const jogo = resumirRegime(this.jogo), c = this.chamadas;
    const s = this.series, r: RegimesCpu = { no_ritmo: resumirRegime(s.no_ritmo), seguidos: resumirRegime(s.seguidos), vazio_no_ritmo: resumirRegime(s.vazio_no_ritmo), vazio_seguidos: resumirRegime(s.vazio_seguidos) };
    const porQuadro = (v: number): number => r2(v / c!.quadros);
    return {
      jogo: jogo && { ...jogo, render_ms: r2(this.renderMs / jogo.desenhos) },
      ...r, ...lerRegimes(r),
      chamadas_gl: c?.quadros ? {
        quadros: c.quadros, chamadas: porQuadro(c.chamadas), ms: porQuadro(c.ms), longas: porQuadro(c.longas), longas_ms: porQuadro(c.longas_ms),
        quais: Object.fromEntries(Object.entries(c.quais).map(([k, q]) => [k, { vezes: q.vezes, ms: r2(q.ms), pior_ms: r2(q.pior_ms) }])),
      } : null,
      passou_no_vazio: this.passou, voltou_igual: this.voltou, erro: this.erro,
    };
  }
}
