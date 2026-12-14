/**
 * PEGADAS NA LAMA — LÓGICA PURA (P1, pedido do operador em 2026-12-14).
 *
 * Duas peças, para qualquer animal com posição, rumo e patas:
 *
 * - `Passada` (uma por animal): recebe a posição e o rumo a cada passo e
 *   devolve as patas que TOCARAM o chão nesse trecho, no ritmo da marcha. A
 *   fase anda pela DISTÂNCIA (uma passada inteira = `passada` unidades), então
 *   a marca não depende do quadro nem da velocidade: o clipe do modelo já casa
 *   a velocidade com o deslocamento, e a pegada casa com o deslocamento também.
 * - `Pegadas` (uma por mundo): guarda as marcas que caíram na lama, cada uma
 *   com a força inicial (o quanto afundou, pela lama do ponto) e a força de
 *   agora, que cai em meia-vida (horas de jogo) e bem mais depressa na chuva.
 *   Abaixo de `some_abaixo` a marca sai; passando de `max`, sai a mais velha.
 *
 * Quem chama decide o que é lama (`lama` 0..1 no ponto): a sim não lê malha
 * nem textura. A regra é a mesma para o lobo e para a fauna da Fase 2: cada
 * espécie só muda a `MarchaPatas` (tamanho da passada, distância entre as
 * patas da frente e de trás, bitola e o tamanho da pata).
 *
 * Coordenadas em unidades de mundo (x, z). `rumo` em radianos: a frente do
 * animal é `(cos rumo, sin rumo)` no plano (x, z); a direita é
 * `(−sin rumo, cos rumo)`.
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random`, sem
 * relógio real. A mesma sequência de chamadas dá as mesmas pegadas.
 */

import { clamp01 } from './rng';

/** Patas: 0 dianteira esquerda, 1 dianteira direita, 2 traseira esquerda, 3 traseira direita. */
export type IndicePata = 0 | 1 | 2 | 3;

/** O jeito de andar de uma espécie numa marcha (passo, galope). */
export interface MarchaPatas {
  /** Uma passada inteira (as quatro patas tocam uma vez), em unidades. */
  passada: number;
  /** Distância entre o apoio da frente e o de trás, ao longo do corpo. */
  eixo: number;
  /** Meia distância entre a pata esquerda e a direita (de lado). */
  bitola: number;
  /** Em que fração da passada cada pata toca (na ordem de `IndicePata`). */
  fases: readonly [number, number, number, number];
  /** Comprimento da marca da pata dianteira (a traseira é `TRASEIRA` disso). */
  pata: number;
}

/** A traseira do canídeo é menor que a dianteira. */
export const TRASEIRA = 0.85;

/**
 * Lobo ao passo: a passada do clipe `Walk` (1,042 s a 28 px/s = 0,875 u/s)
 * dá 0,91 u; a pata de 14 cm é um pouco maior que a proporção do modelo,
 * para a marca ler no zoom de jogo. Sequência lateral (TE, DE, TD, DD) com `eixo` = ¾ da passada: a
 * traseira cai quase em cima da marca da dianteira do mesmo lado (registro
 * direto, como o lobo de verdade), então a trilha lê como uma fila de marcas
 * alternadas, cada uma um pouco dobrada.
 */
export const MARCHA_LOBO_PASSO: MarchaPatas = {
  passada: 0.91,
  eixo: 0.66,
  bitola: 0.07,
  fases: [0.25, 0.75, 0, 0.5],
  pata: 0.14,
};

/**
 * Lobo a galope: o clipe `Gallop` (0,542 s a 110 px/s) dá 1,86 u. Galope
 * rotatório: as traseiras tocam juntas e caem À FRENTE das dianteiras, em
 * grupos de quatro marcas.
 */
export const MARCHA_LOBO_GALOPE: MarchaPatas = {
  passada: 1.86,
  eixo: 0.66,
  bitola: 0.08,
  fases: [0.55, 0.45, 0, 0.08],
  pata: 0.14,
};

/** Uma pata que tocou o chão. */
export interface PataNoChao {
  x: number;
  z: number;
  rumo: number;
  pata: IndicePata;
  /** Comprimento da marca, em unidades. */
  tamanho: number;
}

/** Trecho maior que isto num passo é salto de janela ou teleporte: não marca. */
export const SALTO_MAX = 3;

/**
 * A fase da marcha de UM animal. `avancar` com a posição nova devolve as
 * patas que tocaram desde a última chamada (zero, uma ou várias), já no ponto
 * exato do trecho em que cada uma tocou.
 */
export class Passada {
  /** Fase acumulada, em passadas (cresce sem voltar). */
  private fase = 0;
  private x = Number.NaN;
  private z = Number.NaN;

  /** Esquece a posição (pulo, teleporte, troca de janela): o próximo passo só ancora. */
  reiniciar(): void {
    this.x = Number.NaN;
    this.z = Number.NaN;
  }

  /**
   * Avança até `(x, z)`. `noChao` falso (no ar, nadando) só move a âncora.
   * O rumo é o de agora; num passo de quadro a curva é desprezível.
   */
  avancar(x: number, z: number, rumo: number, marcha: MarchaPatas, noChao = true): PataNoChao[] {
    const saida: PataNoChao[] = [];
    const quando: number[] = [];
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(rumo)) return saida;
    const x0 = this.x, z0 = this.z;
    this.x = x;
    this.z = z;
    if (!Number.isFinite(x0) || !noChao) return saida;
    const dx = x - x0, dz = z - z0;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0 || dist > SALTO_MAX || !(marcha.passada > 0)) return saida;
    const f0 = this.fase;
    const f1 = f0 + dist / marcha.passada;
    this.fase = f1;
    const fx = Math.cos(rumo), fz = Math.sin(rumo);
    const lx = -fz, lz = fx;
    // Cada pata toca quando a fase passa por `k + fases[p]`.
    for (let p = 0 as IndicePata; p < 4; p = (p + 1) as IndicePata) {
      const fp = marcha.fases[p];
      for (let k = Math.ceil(f0 - fp); k + fp <= f1; k++) {
        const alvo = k + fp;
        if (alvo <= f0) continue;
        const t = (alvo - f0) / (f1 - f0);
        const frente = p < 2;
        const lado = p % 2 === 0 ? -1 : 1;
        const ao = frente ? marcha.eixo / 2 : -marcha.eixo / 2;
        quando.push(t);
        saida.push({
          x: x0 + dx * t + fx * ao + lx * lado * marcha.bitola,
          z: z0 + dz * t + fz * ao + lz * lado * marcha.bitola,
          rumo,
          pata: p,
          tamanho: frente ? marcha.pata : marcha.pata * TRASEIRA,
        });
      }
    }
    // Na ordem em que tocaram.
    const ordem = saida.map((_, i) => i).sort((a, b) => quando[a] - quando[b]);
    return ordem.map((i) => saida[i]);
  }
}

/** Uma marca de pata na lama. */
export interface Pegada {
  readonly x: number;
  readonly z: number;
  readonly rumo: number;
  readonly pata: IndicePata;
  readonly tamanho: number;
  /** O quanto afundou ao nascer (0..1). */
  readonly funda: number;
  /** A força de agora (0..1): `funda` vezes o que já se desfez. */
  forca: number;
  /** Ordem de nascimento (para sair a mais velha e para a variação da marca). */
  readonly id: number;
}

/** Números da regra; todos opcionais, com reserva em `PADRAO_PEGADAS`. */
export interface PegadasCfg {
  /** Lama mínima no ponto para a pata marcar (0..1). */
  lama_min?: number;
  /** A marca na lama mais rasa afunda isto; na lama cheia, 1. */
  funda_min?: number;
  /** Meia-vida da marca no tempo seco, em horas de jogo. */
  meia_vida_h?: number;
  /** Na chuva cheia a marca se desfaz `1 + chuva_acelera` vezes mais depressa. */
  chuva_acelera?: number;
  /** Abaixo desta força a marca sai da lista. */
  some_abaixo?: number;
  /** Teto de marcas guardadas (passou, sai a mais velha). */
  max?: number;
}

/**
 * Seco: meia-vida de 2,5 h de jogo (1 h de jogo ≈ 1 min real no relógio
 * padrão), então a trilha some em ~10 min reais. Na chuva cheia, 11× mais
 * depressa: ~15 s reais de meia-vida, a chuva apaga a trilha num minuto.
 */
export const PADRAO_PEGADAS: Required<PegadasCfg> = {
  lama_min: 0.2,
  funda_min: 0.45,
  meia_vida_h: 2.5,
  chuva_acelera: 10,
  some_abaixo: 0.05,
  max: 384,
};

/** As pegadas de um mundo (todas as espécies na mesma lista). */
export class Pegadas {
  readonly cfg: Required<PegadasCfg>;
  private readonly marcas: Pegada[] = [];
  private proximoId = 0;
  /** Sobe a cada marca que entra ou sai (a vista redesenha quando muda). */
  versao = 0;

  constructor(cfg: PegadasCfg = {}) {
    const p = PADRAO_PEGADAS;
    const pos = (v: number | undefined, r: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : r);
    this.cfg = {
      lama_min: clamp01(cfg.lama_min ?? p.lama_min),
      funda_min: clamp01(cfg.funda_min ?? p.funda_min),
      meia_vida_h: pos(cfg.meia_vida_h, p.meia_vida_h),
      chuva_acelera: Math.max(0, cfg.chuva_acelera ?? p.chuva_acelera),
      some_abaixo: clamp01(cfg.some_abaixo ?? p.some_abaixo),
      max: Math.max(1, Math.floor(pos(cfg.max, p.max))),
    };
  }

  /** As marcas vivas, da mais velha para a mais nova. */
  get lista(): readonly Pegada[] {
    return this.marcas;
  }

  /**
   * Uma pata tocou o chão com `lama` (0..1) no ponto. Marca se a lama passa
   * de `lama_min`; a marca afunda mais na lama mais mole. `true` se marcou.
   */
  marcar(p: PataNoChao, lama: number): boolean {
    if (!Number.isFinite(lama) || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return false;
    const c = this.cfg;
    if (lama < c.lama_min) return false;
    const t = c.lama_min >= 1 ? 1 : clamp01((lama - c.lama_min) / (1 - c.lama_min));
    const funda = c.funda_min + (1 - c.funda_min) * t;
    if (this.marcas.length >= c.max) this.marcas.shift();
    this.marcas.push({
      x: p.x,
      z: p.z,
      rumo: p.rumo,
      pata: p.pata,
      tamanho: p.tamanho > 0 ? p.tamanho : 0.1,
      funda,
      forca: funda,
      id: this.proximoId++,
    });
    this.versao++;
    return true;
  }

  /**
   * Desfaz as marcas por `dtJogo` SEGUNDOS DE JOGO, com a chuva de agora
   * (0..1, `EstadoClima.chuva`).
   */
  passo(dtJogo: number, chuva: number): void {
    if (!(dtJogo > 0) || this.marcas.length === 0) return;
    const c = this.cfg;
    const ritmo = 1 + c.chuva_acelera * clamp01(Number.isFinite(chuva) ? chuva : 0);
    const fator = Math.pow(0.5, (dtJogo / 3600 / c.meia_vida_h) * ritmo);
    let w = 0;
    for (const m of this.marcas) {
      m.forca *= fator;
      if (m.forca >= c.some_abaixo) this.marcas[w++] = m;
    }
    if (w !== this.marcas.length) {
      this.marcas.length = w;
      this.versao++;
    }
  }

  /** Apaga tudo (troca de mundo, edição que refaz o chão). */
  limpar(): void {
    if (this.marcas.length === 0) return;
    this.marcas.length = 0;
    this.versao++;
  }
}

/**
 * Lama da beira num ponto, a MESMA conta da casca (`relevo_view.relevoLamaBeira`
 * e `lamaBordaBeira`) com o ruído da borda no meio (mancha 0,5, borda 0):
 * `beira` é o atributo `beiraAgua` (0 seco, 1 na linha d'água, >1 sob a
 * água), `altura` a altura acima da água e `causa` a lama com causa
 * (`margemAgua`). Serve para quem chama decidir se a pata caiu na lama; a
 * borda exata (com ruído) é a casca que desenha.
 */
export function lamaDaBeira(beira: number, altura: number, causa: number): number {
  if (!(beira >= 0.001) || beira > 1.2) return 0;
  const passo = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const dist = (1 - beira) * 2;
  const c = passo(0.32, 0.55, causa);
  if (c <= 0) return 0;
  const zona = 1 - passo(0.04, 0.12, altura);
  const plano = 1 - passo(0.6, 1.7, dist);
  const sob = 1 - passo(0.18, 0.38, -dist);
  return c * zona * plano * sob * 0.85;
}
