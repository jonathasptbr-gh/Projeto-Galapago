/**
 * PEGADAS NA LAMA — LÓGICA PURA (P1, pedido do operador em 2026-12-14).
 *
 * Três peças, para qualquer animal com posição, rumo e patas:
 *
 * - `ToquePatas` (uma por animal COM esqueleto, L14/B27): recebe, a cada
 *   quadro, as quatro patas que a apresentação leu dos ossos do modelo e
 *   devolve as que POUSARAM — a marca nasce onde e quando a pata da
 *   animação toca o chão. A sim não lê ossos: recebe números.
 * - `Passada` (RESERVA, animal sem esqueleto): recebe a posição e o rumo a cada passo e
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
 * nem textura. A regra é a mesma para o lobo e para a fauna da Fase 2: com
 * esqueleto, cada espécie dá ao `ToquePatas` o apoio e o tamanho da pata;
 * sem, a `MarchaPatas` (passada = velocidade × ciclo do clipe, eixo,
 * bitola, fases e tamanho da pata).
 *
 * Coordenadas em unidades de mundo (x, z). `rumo` em radianos: a frente do
 * animal é `(cos rumo, sin rumo)` no plano (x, z); a direita é
 * `(−sin rumo, cos rumo)`.
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random`, sem
 * relógio real. A mesma sequência de chamadas dá as mesmas pegadas.
 */

import { numero, positivo } from './cfg';
import { clamp01, smoothstep } from './rng';
import { PROF_NADO } from './agua';

/** Patas: 0 dianteira esquerda, 1 dianteira direita, 2 traseira esquerda, 3 traseira direita. */
export type IndicePata = 0 | 1 | 2 | 3;
/** Quem marca: uma pata, ou o corpo inteiro, de quem não tem patas (a marca é redonda). */
export const CORPO_INTEIRO = 4;
export type QuemMarca = IndicePata | typeof CORPO_INTEIRO;

/** O jeito de andar de uma espécie numa marcha (passo, galope). */
export interface MarchaPatas {
  /** Uma passada inteira (as quatro patas tocam uma vez), em unidades: velocidade × ciclo do clipe (`marchaDoClipe`). */
  passada: number;
  /** Distância entre o apoio da frente e o de trás, ao longo do corpo. */
  eixo: number;
  /** Quanto o meio entre os apoios fica à frente do ponto do corpo (0 se omitido). */
  adiante?: number;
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
 * A passada de reserva casada com a animação (L14): uma passada inteira é o
 * que o corpo anda num ciclo do clipe. Com o ritmo casado à velocidade
 * (`ritmoDoClipe`, L17), isso é a velocidade NATURAL do clipe (u/s) × o
 * `ciclo` (s), em qualquer velocidade do corpo.
 */
export function marchaDoClipe(base: Omit<MarchaPatas, 'passada'>, natural: number, ciclo: number): MarchaPatas {
  return { ...base, passada: natural * ciclo };
}

/**
 * Clipes de marcha do `Lobo.glb`: `ciclo` é a duração (s), `velocidade` a do
 * corpo no jogo (u/s, 28 e 110 px/s) e `natural` a velocidade em que o
 * clipe, tocado a 1×, deixa a pata parada no chão durante o apoio (L17/B30,
 * medida no próprio modelo: o deslize no apoio é mínimo nela). O clipe é
 * tocado a `velocidade do corpo / natural`: o passo a ~2,1× e o galope a
 * ~1,7× — antes era a 1× e a pata andava 20–40 cm depois do pouso.
 */
export const CLIPE_LOBO_PASSO = { ciclo: 1.0417, velocidade: 28 / 32, natural: 0.55, pouso: 0.048 };
export const CLIPE_LOBO_GALOPE = { ciclo: 0.5417, velocidade: 110 / 32, natural: 2.0, pouso: 0.185 };
/** Os clipes de marcha do lobo pelo nome no GLB. */
export const CLIPES_LOBO: Readonly<Record<string, Readonly<typeof CLIPE_LOBO_PASSO> | undefined>> = { Walk: CLIPE_LOBO_PASSO, Gallop: CLIPE_LOBO_GALOPE };

/**
 * L17: na troca entre dois clipes de marcha, em que fase (0..1) o novo entra
 * para a passada continuar: a fração do ciclo em que a dianteira esquerda
 * pousa (`pouso`) fica casada. `null` se algum não for de marcha do lobo.
 */
export function faseNaTroca(de: string, faseDe: number, para: string): number | null {
  const a = CLIPES_LOBO[de], b = CLIPES_LOBO[para];
  if (!a || !b || !Number.isFinite(faseDe)) return null;
  const f = faseDe - a.pouso + b.pouso;
  return f - Math.floor(f);
}

/** O ritmo do clipe fica entre estes (fora disso o corpo está quase parado ou é um empurrão). */
export const RITMO_MIN = 0.25;
export const RITMO_MAX = 4;

/**
 * L17/B30: o ritmo (timeScale) do clipe para o corpo andando a `vel` (u/s):
 * a pata no apoio recua, em relação ao corpo, na mesma velocidade em que o
 * corpo avança, e fica parada no mundo. Vale para qualquer causa da
 * velocidade (neve, rampa, inércia, arrancada) e na troca de marcha.
 */
export function ritmoDoClipe(natural: number, vel: number): number {
  if (!(natural > 0) || !Number.isFinite(vel)) return 1;
  return Math.min(RITMO_MAX, Math.max(RITMO_MIN, vel / natural));
}

/**
 * RESERVA (L14): o lobo marca pelos ossos (`ToquePatas`); esta marcha só vale
 * para animal sem esqueleto e para comparar. Os números são os pousos do
 * próprio `Lobo.glb` medidos pelo `ToquePatas` (teste `pegadas_toque`):
 * ao passo, sequência lateral (TE, DE, TD, DD), dianteiras 0,45 u e
 * traseiras 0,09 u à frente do ponto do corpo, bitola de 8 cm; a passada é
 * a do clipe `Walk` no ritmo casado (0,57 u; era 0,91 u com o clipe a 1×). A marca de 11 cm é a do `ToquePatas`.
 */
export const MARCHA_LOBO_PASSO: MarchaPatas = marchaDoClipe(
  { eixo: 0.353, adiante: 0.27, bitola: 0.084, fases: [0.99, 0.518, 0.877, 0.361], pata: 0.11 },
  CLIPE_LOBO_PASSO.natural,
  CLIPE_LOBO_PASSO.ciclo,
);

/**
 * Reserva a galope (clipe `Gallop`, 1,08 u no ritmo casado; era 1,86 u): galope rotatório, as traseiras
 * pousam À FRENTE das marcas das dianteiras, em grupos de quatro.
 */
export const MARCHA_LOBO_GALOPE: MarchaPatas = marchaDoClipe(
  { eixo: 0.378, adiante: 0.279, bitola: 0.068, fases: [0.96, 0.165, 0.453, 0.612], pata: 0.11 },
  CLIPE_LOBO_GALOPE.natural,
  CLIPE_LOBO_GALOPE.ciclo,
);

/** Uma pata que tocou o chão. */
export interface PataNoChao {
  x: number;
  z: number;
  rumo: number;
  pata: QuemMarca;
  /** Comprimento da marca, em unidades. */
  tamanho: number;
}

/** Trecho maior que isto num passo é salto de janela ou teleporte: não marca. */
export const SALTO_MAX = 3;

/**
 * B16: a pata do lobo está no chão para marcar? Fora do pulo e dando pé:
 * onde a água passa de `PROF_NADO` (× o porte) o lobo nada e não marca o leito (nem
 * gasta vaga do teto de pegadas).
 */
export function patasNoChao(noAr: boolean, profundidadeAgua: number, porte = 1): boolean {
  return !noAr && !(profundidadeAgua >= PROF_NADO * porte);
}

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
        const ao = (marcha.adiante ?? 0) + (frente ? marcha.eixo / 2 : -marcha.eixo / 2);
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

/**
 * Uma pata num quadro, como a apresentação leu do esqueleto (L14/B27): o
 * centro da pata no mundo (x, z) e a altura `h` da ponta acima do plano de
 * apoio do modelo (o chão sob a raiz), em unidades.
 */
export interface AmostraPata {
  x: number;
  z: number;
  h: number;
}

/** Números do toque; todos opcionais, com reserva em `PADRAO_TOQUE`. */
export interface ToqueCfg {
  /** Altura de cada pata parada no chão (pose de descanso), na ordem de `IndicePata`. */
  apoio?: readonly [number, number, number, number];
  /** A pata está no chão até esta altura acima do `apoio`. */
  contato?: number;
  /** Subiu mais que isto acima do `apoio`: está no ar e pode tocar de novo. */
  arma?: number;
  /** No chão, a pata anda no mundo no máximo esta fração da velocidade do corpo… */
  lenta?: number;
  /** …ou isto (u/s), o que for maior (parado, a pata parada conta). */
  lenta_min?: number;
  /** Andando mais que esta fração da velocidade do corpo (mais `0,1` u/s), a pata está no balanço. */
  rapida?: number;
  /** Comprimento da marca da dianteira (a traseira é `TRASEIRA` disso). */
  pata?: number;
  /** A pata que pousa a menos disto (em comprimentos de `pata`) da própria marca anterior não remarca. */
  perto?: number;
  /** L17: a pata travada que ficaria mais longe que isto do ponto da animação solta (u). */
  trava_max?: number;
  /** L17: a pata que solta volta ao ponto da animação nesta constante de tempo (s). */
  solta?: number;
}

/**
 * Lobo (`Lobo.glb` a 0,25): a sola tem ~9 cm × 7 cm; a marca de 11 cm é um
 * pouco maior que a sola (a lama empurrada em volta), para ler no zoom de
 * jogo. As alturas de descanso saem do próprio modelo, medidas na carga; a
 * reserva aqui é a do `Lobo.glb`. O balanço do passo sobe a pata só ~2 cm
 * (as traseiras ~1,5 cm), por isso `contato` e `arma` são de milímetros.
 */
export const PADRAO_TOQUE: Required<ToqueCfg> = {
  apoio: [0.0136, 0.0136, 0.0196, 0.0196],
  contato: 0.005,
  arma: 0.009,
  lenta: 0.85,
  lenta_min: 0.3,
  rapida: 1.3,
  pata: 0.11,
  perto: 1,
  trava_max: 0.3,
  solta: 0.04,
};

/**
 * O TOQUE das patas de UM animal com esqueleto (L14/B27): a marca nasce onde
 * e quando a pata do modelo pousa. A apresentação lê os ossos a cada quadro
 * e passa as quatro `AmostraPata`; aqui só se decide, puro, quando cada uma
 * pousou. Pousou = estava no ar (subiu acima de `apoio + arma`, ou andava
 * bem mais depressa que o corpo — o balanço) e agora está baixa
 * (`apoio + contato`) e quase parada no mundo (no máximo `lenta` × a
 * velocidade do corpo). Cada pouso dá UMA marca, no ponto da pata nesse
 * quadro; a pata só marca de novo depois de subir. Assim a trilha tem o
 * passo, o ritmo, a curva e a parada da animação, sem marcha calculada à parte.
 *
 * A TRAVA (L17/B30): do pouso até a pata subir de novo acima de
 * `apoio + arma`, ela fica PRESA no ponto do pouso. O ritmo do clipe
 * (`ritmoDoClipe`) já deixa a pata quase parada; o resto (o clipe do lobo
 * tem dianteira e traseira com passadas diferentes, nenhum ritmo zera as
 * duas) vira `desvio`: o quanto a apresentação empurra o pé, no mundo, para
 * ele ficar na marca (ela dobra a perna com IK). Ao subir, a pata solta e o
 * desvio volta a zero em `solta` s, já no ar. Desvio maior que `trava_max`
 * (giro no lugar, tranco) também solta; salto de janela zera na hora.
 */
export class ToquePatas {
  readonly cfg: Required<ToqueCfg>;
  private readonly px = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  private readonly pz = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  private readonly armada = [false, false, false, false];
  /** Onde cada pata marcou por último. */
  private readonly mx = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  private readonly mz = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  /** Onde a pata está presa (NaN: solta). */
  private readonly tx = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  private readonly tz = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  /**
   * Quanto empurrar cada pata no mundo para ela ficar presa (x, z de cada
   * uma, na ordem de `IndicePata`): o ponto visível é o da animação + isto.
   * Vale depois de cada `amostrar`.
   */
  readonly desvio = new Float64Array(8);

  constructor(cfg: ToqueCfg = {}) {
    const p = PADRAO_TOQUE;
    const apoio = cfg.apoio && cfg.apoio.length === 4 && cfg.apoio.every(Number.isFinite) ? cfg.apoio : p.apoio;
    this.cfg = {
      apoio: [apoio[0], apoio[1], apoio[2], apoio[3]],
      contato: Math.max(0, numero(cfg.contato, p.contato)),
      arma: Math.max(0, numero(cfg.arma, p.arma)),
      lenta: Math.max(0, numero(cfg.lenta, p.lenta)),
      lenta_min: Math.max(0, numero(cfg.lenta_min, p.lenta_min)),
      rapida: Math.max(0, numero(cfg.rapida, p.rapida)),
      pata: positivo(cfg.pata, p.pata),
      perto: Math.max(0, numero(cfg.perto, p.perto)),
      trava_max: Math.max(0, numero(cfg.trava_max, p.trava_max)),
      solta: Math.max(0, numero(cfg.solta, p.solta)),
    };
  }

  /** Esquece as posições (teleporte, troca de janela): o próximo quadro só ancora. */
  reiniciar(): void {
    for (let i = 0; i < 4; i++) {
      this.px[i] = Number.NaN;
      this.pz[i] = Number.NaN;
      this.armada[i] = false;
      this.mx[i] = Number.NaN;
      this.mz[i] = Number.NaN;
      this.tx[i] = Number.NaN;
      this.tz[i] = Number.NaN;
    }
    this.desvio.fill(0);
  }

  /** A pata `i` está presa no chão agora. */
  travada(i: IndicePata): boolean {
    return Number.isFinite(this.tx[i]);
  }

  /**
   * Um quadro: `patas` (as quatro, na ordem de `IndicePata`, no ponto da
   * ANIMAÇÃO), `dt` em s, `vel` a velocidade do corpo (u/s), `rumo` o do
   * corpo agora. `noChao` falso (pulo, nado) não marca, mas deixa as patas no
   * ar: ao pousar, marcam. Devolve as patas que pousaram neste quadro, no
   * ponto VISÍVEL (animação + desvio), e atualiza o `desvio`.
   */
  amostrar(patas: readonly AmostraPata[], dt: number, vel: number, rumo: number, noChao = true): PataNoChao[] {
    const saida: PataNoChao[] = [];
    if (patas.length < 4 || !(dt > 0) || !Number.isFinite(rumo)) return saida;
    const c = this.cfg;
    const v = Number.isFinite(vel) ? Math.max(0, vel) : 0;
    const lenta = Math.max(c.lenta_min, c.lenta * v);
    const rapida = c.rapida * v + 0.1;
    const volta = c.solta > 0 ? Math.exp(-dt / c.solta) : 0;
    const dv = this.desvio;
    for (let i = 0; i < 4; i++) {
      const a = patas[i];
      if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || !Number.isFinite(a.h)) continue;
      const x0 = this.px[i], z0 = this.pz[i];
      this.px[i] = a.x;
      this.pz[i] = a.z;
      const d = Math.hypot(a.x - x0, a.z - z0);
      if (!Number.isFinite(x0) || d > SALTO_MAX) {
        this.armada[i] = false;
        this.tx[i] = this.tz[i] = Number.NaN;
        dv[i * 2] = dv[i * 2 + 1] = 0;
        continue;
      }
      const vp = d / dt;
      const acima = a.h - c.apoio[i];
      let presa = Number.isFinite(this.tx[i]);
      if (!noChao || acima > c.arma) {
        // Subiu (ou o corpo saiu do chão): solta e pode tocar de novo.
        this.armada[i] = true;
        presa = false;
      } else if (!presa && vp > rapida) {
        // Baixa mas no balanço (o passo sobe a pata só ~2 cm). Presa não arma:
        // é o empurrão da trava, não um passo.
        this.armada[i] = true;
      } else if (this.armada[i] && acima <= c.contato && vp <= lenta) {
        this.armada[i] = false;
        // Pousou: prende onde a pata está à vista (o desvio que sobrou da soltura incluso).
        const vx = a.x + dv[i * 2], vz = a.z + dv[i * 2 + 1];
        this.tx[i] = vx;
        this.tz[i] = vz;
        presa = true;
        const tam = i < 2 ? c.pata : c.pata * TRASEIRA;
        // A pata que só se ajeita (parada, giro no lugar) não remarca em cima da marca.
        if (!(Math.hypot(vx - this.mx[i], vz - this.mz[i]) < c.perto * tam)) {
          this.mx[i] = vx;
          this.mz[i] = vz;
          saida.push({ x: vx, z: vz, rumo, pata: i as IndicePata, tamanho: tam });
        }
      }
      if (presa) {
        const ox = this.tx[i] - a.x, oz = this.tz[i] - a.z;
        if (Math.hypot(ox, oz) <= c.trava_max) {
          dv[i * 2] = ox;
          dv[i * 2 + 1] = oz;
          continue;
        }
      }
      // Solta: o desvio volta a zero (no ar, não se vê).
      this.tx[i] = this.tz[i] = Number.NaN;
      dv[i * 2] *= volta;
      dv[i * 2 + 1] *= volta;
    }
    return saida;
  }
}

/** Uma marca de pata na lama. */
export interface Pegada {
  readonly x: number;
  readonly z: number;
  readonly rumo: number;
  readonly pata: QuemMarca;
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
 * Seco: meia-vida de 10 h de jogo (1 h de jogo ≈ 16 s reais no dia de
 * ~6,4 min do item 5; eram 2,5 h com o dia de 24 min — × 4, quase o mesmo ritmo real),
 * então a trilha some em ~10 min reais. Na chuva cheia, 11× mais
 * depressa: ~15 s reais de meia-vida, a chuva apaga a trilha num minuto.
 */
export const PADRAO_PEGADAS: Required<PegadasCfg> = {
  lama_min: 0.2,
  funda_min: 0.45,
  meia_vida_h: 10,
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
    this.cfg = {
      lama_min: clamp01(cfg.lama_min ?? p.lama_min),
      funda_min: clamp01(cfg.funda_min ?? p.funda_min),
      meia_vida_h: positivo(cfg.meia_vida_h, p.meia_vida_h),
      chuva_acelera: Math.max(0, cfg.chuva_acelera ?? p.chuva_acelera),
      some_abaixo: clamp01(cfg.some_abaixo ?? p.some_abaixo),
      max: Math.max(1, Math.floor(positivo(cfg.max, p.max))),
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
}

/**
 * Quanto a lama, a da beira ou a do splat, ainda entra na água no ponto (1 em terra, 0 dali para dentro): a
 * `relevo_view.relevoLamaEntra` com a mancha 0,5. `beira` é o atributo `beiraAgua`.
 */
export const lamaEntra = (beira: number): number => 1 - smoothstep(0.05, 0.2, (beira - 1) * 2);

/**
 * B99: quanto da lama da chuva a pata encontra onde há gramado (0..1): nenhuma entre os fios, e toda na terra nua
 * (`mapa/terra_nua`), que só ela marca. A conta de `relevoMarcada` da casca, com a marca cheia.
 */
export const lamaNoGramado = (gramado: number, terra: number): number => 1 - gramado * (1 - smoothstep(0.4, 0.9, terra * gramado));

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
  const dist = (1 - beira) * 2;
  const c = smoothstep(0.32, 0.55, causa);
  if (c <= 0) return 0;
  const zona = 1 - smoothstep(0.04, 0.12, altura);
  const plano = 1 - smoothstep(0.6, 1.7, dist);
  return c * zona * plano * lamaEntra(beira) * 0.85;
}
