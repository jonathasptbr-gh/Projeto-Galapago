/**
 * CLIMA — o plano do dia e os canais contínuos (fatia C2 do plano de clima).
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random`, sem
 * relógio real. Quem manda no tempo é o `Tempo`; este módulo só responde "que
 * clima faz agora" a partir do dia, da estação e da hora.
 *
 * O clima NÃO é um rótulo: são canais contínuos (nuvem, precipitação, vento,
 * névoa, temperatura) e o rótulo é só o que o HUD mostra. É isso que evita
 * chuva que liga e desliga.
 *
 * O dia nasce em 1 ou 2 segmentos de 10 a 24 h (item 5, dia de ~6,4 min:
 * um estado dura ~2,7 a 6,4 min reais, perto dos 4–9 min do dia de 24 min), sorteados pelos pesos da estação
 * com uma semente que depende só de (dia, estação): o mesmo dia é sempre o
 * mesmo clima, com ou sem recarga. A troca de um segmento para o outro é uma
 * rampa de `rampa_h` (sem pop) e a virada da meia-noite continua o último
 * estado do dia anterior.
 *
 * A neve não é um estado: é a precipitação desenhada quando a temperatura cai.
 * O vento é um multiplicador do campo de vento (`Vento.ambiente`), nunca um
 * substituto dele — os ventos locais somam por cima.
 *
 * Números de design: `dados/clima.json`.
 */

import { fracao, numero, positivo, texto } from './cfg';
import { Rng, clamp, smoothstep } from './rng';
import type { EstadoTempo } from './tempo';
import { CHUVA_SEM_PINGO } from './chuva_agua';

/** Os canais de um estado base. */
export interface CanaisClima {
  nuvens: number;
  precipitacao: number;
  vento: number;
  neblina: number;
  temperatura: number;
}

export interface SegmentoClima {
  /** Hora do dia em que o segmento começa (0–24). */
  inicio: number;
  duracao: number;
  tipo: string;
}

export interface PlanoClima {
  dia: number;
  estacao: number;
  segmentos: SegmentoClima[];
}

/** O clima num instante, já com rampa e ruído aplicados. */
export interface EstadoClima extends CanaisClima {
  /** Estado base do segmento atual (`chuva`, `tempestade`, ...). */
  tipo: string;
  /** O que o HUD mostra (neve/chuva/tempestade são decididos pela temperatura e pelo vento). */
  rotulo: string;
  chuva: number;
  neve: number;
}

export interface ClimaConfig {
  plano?: Record<string, unknown>;
  neve?: Record<string, unknown>;
  vento_campo?: Record<string, unknown>;
  estados?: Record<string, Record<string, unknown>>;
  pesos?: Record<string, number>[];
  forcar?: unknown;
}

/** Uma parada do botão de clima forçado (AUTO fica fora da lista). */
export interface OpcaoForcar {
  id: string;
  rotulo: string;
  /** Estado base de `estados` que ela aplica. */
  estado: string;
  /** Estação para onde o relógio pula (0 primavera … 3 inverno). */
  estacao: number;
  /** Hora para onde o relógio pula. */
  hora: number;
  /** Desvio de temperatura somado (a neve precisa de frio garantido). */
  frioC: number;
}

/**
 * Lista do botão de clima forçado, lida de `dados/clima.json`.
 * É ferramenta de teste: força o ESTADO e leva o relógio para a estação/hora
 * em que aquele clima faz sentido (neve no inverno, tempestade no verão).
 */
export function opcoesDeForcar(cfg: ClimaConfig): OpcaoForcar[] {
  if (!Array.isArray(cfg.forcar)) return [];
  const saida: OpcaoForcar[] = [];
  for (const bruto of cfg.forcar as unknown[]) {
    if (!bruto || typeof bruto !== 'object') continue;
    const o = bruto as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id : null;
    const estado = typeof o.estado === 'string' ? o.estado : null;
    if (!id || !estado) continue;
    saida.push({
      id,
      rotulo: texto(o.rotulo, id.toUpperCase()),
      estado,
      estacao: clamp(Math.round(numero(o.estacao, 0)), 0, 3),
      hora: clamp(numero(o.hora, 12), 0, 24),
      frioC: numero(o.frio_c, 0),
    });
  }
  return saida;
}

interface Norm {
  semente: number;
  segMin: number;
  segMax: number;
  durMin: number;
  durMax: number;
  rampa: number;
  ruido: number;
  /** Escala do seno do ruído, em segundos de jogo. */
  ruidoS: number;
  neveLimiar: number;
  neveFaixa: number;
  ventoMin: number;
  ventoMax: number;
  estados: Record<string, CanaisClima>;
  pesos: Record<string, number>[];
}

/** Reserva do JSON (os mesmos números), para cfg ausente, parcial ou inválida. */
const ESTADOS_PADRAO: Record<string, CanaisClima> = {
  limpo: { nuvens: 0.08, precipitacao: 0, vento: 0.5, neblina: 0.05, temperatura: 1 },
  ensolarado: { nuvens: 0.03, precipitacao: 0, vento: 0.6, neblina: 0.02, temperatura: 2 },
  nublado: { nuvens: 0.75, precipitacao: 0.05, vento: 0.7, neblina: 0.1, temperatura: 0 },
  chuva: { nuvens: 0.88, precipitacao: 0.55, vento: 1, neblina: 0.25, temperatura: -2 },
  tempestade: { nuvens: 0.98, precipitacao: 0.95, vento: 2.2, neblina: 0.35, temperatura: -3 },
  ventania: { nuvens: 0.35, precipitacao: 0, vento: 1.8, neblina: 0.08, temperatura: -1 },
  neblina: { nuvens: 0.55, precipitacao: 0.05, vento: 0.25, neblina: 0.8, temperatura: -1 },
};

const PESOS_PADRAO: Record<string, number>[] = [
  { limpo: 25, ensolarado: 20, nublado: 25, chuva: 20, tempestade: 8, ventania: 1, neblina: 1 },
  { limpo: 30, ensolarado: 30, nublado: 12, chuva: 14, tempestade: 12, ventania: 2, neblina: 0 },
  { limpo: 20, ensolarado: 12, nublado: 28, chuva: 22, tempestade: 6, ventania: 10, neblina: 2 },
  { limpo: 10, ensolarado: 5, nublado: 30, chuva: 15, tempestade: 4, ventania: 20, neblina: 16 },
];

const VENTO_MIN_PADRAO = 0.35;
const VENTO_MAX_PADRAO = 2.6;

function normalizar(cfg: ClimaConfig): Norm {
  const plano = cfg.plano ?? {};
  const neve = cfg.neve ?? {};
  const vento = cfg.vento_campo ?? {};

  const estados: Record<string, CanaisClima> = {};
  for (const [id, base] of Object.entries(ESTADOS_PADRAO)) {
    const dado = cfg.estados?.[id] ?? {};
    estados[id] = {
      nuvens: fracao(dado.nuvens, base.nuvens),
      precipitacao: fracao(dado.precipitacao, base.precipitacao),
      vento: Math.max(0, numero(dado.vento, base.vento)),
      neblina: fracao(dado.neblina, base.neblina),
      temperatura: numero(dado.temperatura, base.temperatura),
    };
  }
  // Estados extras que o JSON trouxer entram junto (o jogo pode ganhar outros).
  for (const [id, dado] of Object.entries(cfg.estados ?? {})) {
    if (estados[id]) continue;
    estados[id] = {
      nuvens: fracao(dado.nuvens, 0.5),
      precipitacao: fracao(dado.precipitacao, 0),
      vento: Math.max(0, numero(dado.vento, 1)),
      neblina: fracao(dado.neblina, 0),
      temperatura: numero(dado.temperatura, 0),
    };
  }

  const pesos: Record<string, number>[] = [];
  for (let i = 0; i < 4; i++) {
    const fonte = cfg.pesos?.[i];
    const tabela: Record<string, number> = {};
    for (const id of Object.keys(estados)) {
      tabela[id] = Math.max(0, numero(fonte?.[id], PESOS_PADRAO[i][id] ?? 0));
    }
    pesos.push(tabela);
  }

  const ventoMin = Math.max(0, numero(vento.minimo, VENTO_MIN_PADRAO));
  return {
    semente: numero(plano.semente, 20261129),
    segMin: Math.max(1, Math.round(positivo(plano.segmentos_min, 1))),
    segMax: Math.max(1, Math.round(positivo(plano.segmentos_max, 2))),
    durMin: positivo(plano.duracao_min_h, 10),
    durMax: positivo(plano.duracao_max_h, 24),
    rampa: clamp(positivo(plano.rampa_h, 2.8), 0.05, 8),
    ruido: clamp(numero(plano.ruido, 0.15), 0, 0.5),
    ruidoS: positivo(plano.ruido_h, 1.56) * 3600,
    neveLimiar: numero(neve.limiar_c, 1.5),
    neveFaixa: Math.max(0.1, numero(neve.faixa_c, 3)),
    ventoMin,
    ventoMax: Math.max(ventoMin + 0.1, numero(vento.maximo, VENTO_MAX_PADRAO)),
    estados,
    pesos,
  };
}

/** Semente do dia: mistura (dia, estação) com a semente de design. */
function semear(semente: number, dia: number, estacao: number): number {
  let h = (semente ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (dia + 0x9e3779b9), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (estacao + 0x165667b1), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Sorteia o estado do segmento pelos pesos da estação, com vizinhança: repetir
 * o mesmo estado é raro e tempestade não vira céu limpo no minuto seguinte.
 */
function sortearEstado(rng: Rng, pesos: Record<string, number>, anterior: string | null): string {
  const ids = Object.keys(pesos);
  let total = 0;
  const ajustado: number[] = [];
  for (const id of ids) {
    let w = Math.max(0, pesos[id]);
    if (anterior) {
      if (id === anterior) w *= 0.45;
      if (anterior === 'tempestade' && (id === 'limpo' || id === 'ensolarado')) w *= 0.2;
      if ((anterior === 'limpo' || anterior === 'ensolarado') && id === 'tempestade') w *= 0.5;
      if (anterior === 'chuva' && (id === 'limpo' || id === 'ensolarado')) w *= 0.6;
    }
    ajustado.push(w);
    total += w;
  }
  if (total <= 0) return ids[0] ?? 'nublado';
  let r = rng.next() * total;
  for (let i = 0; i < ids.length; i++) {
    r -= ajustado[i];
    if (r <= 0) return ids[i];
  }
  return ids[ids.length - 1];
}

function misturar(a: CanaisClima, b: CanaisClima, t: number): CanaisClima {
  const k = clamp(t, 0, 1);
  return {
    nuvens: a.nuvens + (b.nuvens - a.nuvens) * k,
    precipitacao: a.precipitacao + (b.precipitacao - a.precipitacao) * k,
    vento: a.vento + (b.vento - a.vento) * k,
    neblina: a.neblina + (b.neblina - a.neblina) * k,
    temperatura: a.temperatura + (b.temperatura - a.temperatura) * k,
  };
}

/**
 * A neblina do clima em que o ar começa a ter névoa (o resto do nublado, 0,1, fica fora) e em que a tem toda. Larga:
 * na troca de tempo mais rápida ela leva uns 10 s para entrar.
 */
const NEVOA_NA_NEBLINA = [0.12, 0.5] as const;
/** O mesmo pela precipitação, a partir do que já pinga: a garoa fica no meio, a chuva (0,55) dentro. */
const NEVOA_NA_CHUVA = [CHUVA_SEM_PINGO, 0.4] as const;
/**
 * LONGE SEM NÉVOA (operador): quanto há de névoa no ar (0–1). Zero exato no limpo, no ensolarado, no nublado e na
 * ventania, a qualquer hora; inteira na chuva, na neve, na tempestade e na neblina. Segue os canais, que andam
 * em rampa: entra e sai aos poucos. Só o desenho lê.
 */
export function nevoaNoAr(c: Pick<CanaisClima, 'neblina' | 'precipitacao'>): number {
  return Math.max(smoothstep(...NEVOA_NA_NEBLINA, c.neblina), smoothstep(...NEVOA_NA_CHUVA, c.precipitacao));
}

/** Rótulo do HUD a partir dos canais (neve/chuva vêm da temperatura). */
export function rotuloDe(
  canais: { nuvens: number; precipitacao: number; neblina: number; vento: number },
  neve: number,
  chuva: number,
  luzSolar: number
): string {
  if (canais.precipitacao > 0.12) {
    if (neve >= chuva && neve > 0.05) return 'neve';
    return canais.vento > 1.6 ? 'tempestade' : 'chuva';
  }
  if (canais.neblina > 0.45) return 'neblina';
  if (canais.vento > 1.35 && canais.nuvens < 0.55) return 'ventania';
  if (canais.nuvens > 0.55) return 'nublado';
  return luzSolar > 0.5 ? 'ensolarado' : 'limpo';
}

export class Clima {
  private readonly cfg: Norm;
  private readonly cache = new Map<number, PlanoClima>();
  private _forcado: string | null = null;
  private _forcadoFrio = 0;

  constructor(cfg: ClimaConfig = {}) {
    this.cfg = normalizar(cfg);
  }

  /** Estado forçado à mão (ferramenta de teste); `null` = plano do dia. */
  get forcado(): string | null {
    return this._forcado;
  }

  /**
   * Força um estado base (ou `null` para voltar ao plano do dia). `frioC`
   * desloca a temperatura — a neve usa para continuar neve mesmo ao meio-dia.
   */
  forcar(estado: string | null, frioC = 0): void {
    this._forcado = estado && this.cfg.estados[estado] ? estado : null;
    this._forcadoFrio = this._forcado ? numero(frioC, 0) : 0;
  }

  /**
   * Plano do dia (1–2 segmentos que cobrem 24 h). Determinístico: o mesmo
   * (dia, estação) devolve sempre o mesmo plano; fica em cache.
   */
  plano(dia: number, estacao: number): PlanoClima {
    const chave = dia * 8 + (estacao & 7);
    const hit = this.cache.get(chave);
    if (hit) return hit;

    const rng = new Rng(semear(this.cfg.semente, dia, estacao));
    const n = rng.int(this.cfg.segMin, Math.max(this.cfg.segMin, this.cfg.segMax));
    const pesos = this.cfg.pesos[((estacao % 4) + 4) % 4];
    const segmentos: SegmentoClima[] = [];
    let anterior: string | null = null;
    let inicio = 0;
    let restante = 24;
    for (let i = 0; i < n; i++) {
      const faltam = n - i - 1;
      const lo = Math.max(this.cfg.durMin, restante - this.cfg.durMax * faltam);
      const hi = Math.min(this.cfg.durMax, restante - this.cfg.durMin * faltam);
      const duracao =
        faltam === 0 ? restante : rng.range(lo, Math.max(lo, hi));
      const tipo = sortearEstado(rng, pesos, anterior);
      segmentos.push({ inicio, duracao, tipo });
      inicio += duracao;
      restante -= duracao;
      anterior = tipo;
    }

    const plano: PlanoClima = { dia, estacao, segmentos };
    this.cache.set(chave, plano);
    if (this.cache.size > 16) {
      const maisVelha = this.cache.keys().next().value;
      if (maisVelha !== undefined) this.cache.delete(maisVelha);
    }
    return plano;
  }

  /** Estação do dia anterior, para a rampa da meia-noite não dar pop. */
  private estacaoDoDiaAnterior(t: EstadoTempo): number {
    const diasPorEstacao = Math.max(1, t.diasDaEstacao);
    const diaAnterior = (t.diaNoAno + t.diasPorAno - 1) % t.diasPorAno;
    return Math.floor(diaAnterior / diasPorEstacao);
  }

  /**
   * Clima no instante `t`: acha o segmento, aplica a rampa de entrada e o
   * ruído lento, deriva chuva/neve da temperatura e devolve os canais.
   */
  atualizar(t: EstadoTempo): EstadoClima {
    const planoAtual = this.plano(t.dia, t.estacao);
    const planoAnterior = this.plano(t.dia - 1, this.estacaoDoDiaAnterior(t));
    const segs = planoAtual.segmentos;

    let i = segs.length - 1;
    for (let k = 0; k < segs.length; k++) {
      if (t.hora < segs[k].inicio + segs[k].duracao) {
        i = k;
        break;
      }
    }
    const seg = segs[i];
    const forcado = this._forcado;
    const tipoBase = forcado ?? seg.tipo;
    const canais = this.cfg.estados[tipoBase] ?? ESTADOS_PADRAO.nublado;

    let alvo = canais;
    const desdeInicio = t.hora - seg.inicio;
    if (!forcado && desdeInicio < this.cfg.rampa) {
      const anteriorTipo =
        i > 0 ? segs[i - 1].tipo : planoAnterior.segmentos[planoAnterior.segmentos.length - 1].tipo;
      const anterior = this.cfg.estados[anteriorTipo] ?? canais;
      alvo = misturar(anterior, canais, smoothstep(0, 1, desdeInicio / this.cfg.rampa));
    }

    // Ruído lento (ciclo de 2π × `ruido_h`, ≈9 h de jogo ≈ 2,4 min reais): a chuva de planilha respira um pouco. A
    // fase sai dos SEGUNDOS (contínuos), nunca do número do dia — senão a
    // meia-noite daria um degrau no ruído.
    const ruido = 1 + this.cfg.ruido * Math.sin(t.segundos / this.cfg.ruidoS);
    const nuvens = clamp(alvo.nuvens * ruido, 0, 1);
    const precipitacao = clamp(alvo.precipitacao * ruido, 0, 1);
    const vento = clamp(alvo.vento * ruido, 0, 3);
    const neblina = clamp(alvo.neblina * ruido, 0, 1);
    const temperatura = t.temperatura + alvo.temperatura + (forcado ? this._forcadoFrio : 0);

    const frio = clamp((this.cfg.neveLimiar + this.cfg.neveFaixa - temperatura) / this.cfg.neveFaixa, 0, 1);
    const neve = precipitacao * frio;
    const chuva = precipitacao * (1 - frio);

    return {
      tipo: tipoBase,
      rotulo: rotuloDe({ nuvens, precipitacao, neblina, vento }, neve, chuva, t.luzSolar),
      nuvens,
      precipitacao,
      chuva,
      neve,
      vento: clamp(vento, this.cfg.ventoMin, this.cfg.ventoMax),
      neblina,
      temperatura,
    };
  }
}
