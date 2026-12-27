/**
 * A CPU DO DESENHO, só no TESTE GERAL: onde vai o tempo de `Pipeline.render`, etapa por etapa, nos quadros medidos
 * com o jogo andando. Fora dele nada disto está ligado.
 */
import type * as THREE from 'three';
import type { Pipeline } from './render';
import { ETAPAS_DO_DESENHO, r2, resumirRegime, type RegimeCpu } from './sim/potencial';
import { categoriaDe } from './visibilidade';

const [ESPELHO, MATRIZES, CORTES, PERCURSO, SOMBRA, CENA, AGUA, POS] = ETAPAS_DO_DESENHO.map((_, i) => i);

export interface ContextoMedidaCpu {
  pipeline: Pipeline;
  cena: THREE.Scene;
}

export type DesenhoNaCpu = RegimeCpu & { render_ms: number };

export class MedidaCpu {
  private readonly atual = new Float64Array(ETAPAS_DO_DESENHO.length);
  private t = 0;
  /** Dentro de uma lâmina de água: o desenho que ela faz por dentro é dela. */
  private naAgua = false;
  private soltarEtapas: (() => void) | null = null;
  private jogo: number[] = [];
  private renderMs = 0;

  constructor(private readonly ctx: ContextoMedidaCpu) {}

  /** Um lugar novo: solta as marcas e esquece o anterior. */
  zerar(): void {
    this.parar();
    this.jogo = [];
    this.renderMs = 0;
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

  /** O único caminho de saída (fim, cancelar, app no fundo): as marcas saem. */
  parar(): void {
    this.soltarEtapas?.();
    this.soltarEtapas = null;
  }

  /** O desenho no jogo andando; `render_ms` é a fase do registro nos mesmos quadros, que as etapas têm de somar. */
  resultado(): DesenhoNaCpu | null {
    const jogo = resumirRegime(this.jogo);
    return jogo && { ...jogo, render_ms: r2(this.renderMs / jogo.desenhos) };
  }
}
