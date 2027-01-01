/**
 * SUPERFÍCIE DO CHÃO — LÓGICA PURA (fatia C4 do plano de clima).
 *
 * Uma grade própria, na mesma resolução do splat do chão (`resolucao` texels
 * por célula do mapa), com quatro canais escritos pela simulação:
 *
 * | canal | nome | o que significa |
 * | R | neve | profundidade de neve (0–1) |
 * | G | umidade | chão molhado (chuva, degelo) |
 * | B | serapilheira | folhas no chão, por estação |
 * | A | pegada | o que foi pisado: terra na grama, trilha na neve |
 *
 * A textura é RGBA (`Uint8Array`, byte = round(valor·255)) e é escrita linha a
 * linha, j crescente. O texel (i,j) cai no ponto de mundo
 * `x = X0 + (i+0,5)/res`, `z = Z0 + (j+0,5)/res`; o shader amostra por UV
 * `((xz − origem) / tamanho)` com `flipY = false`, então a posição confere.
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random`, sem
 * relógio real. O `passo` recebe `dt` em SEGUNDOS DE JOGO (já multiplicado pelo
 * acelerador) e o clima como estado contínuo (`EstadoClima`). Nada aqui sorteia:
 * a mesma sequência de passos e de pisadas dá sempre os mesmos bytes.
 *
 * Coordenadas: os mapas do jogo começam em `X0, Z0` (`natureza.ts`) e a
 * `origem` do JSON é a mesma; se o cfg mudar a origem, a grade de células
 * acompanha. Ponto fora do mapa devolve zeros em `amostrar` e `false` em
 * `pisar`; nada aqui produz NaN ou Infinity (dt negativo, temperatura absurda
 * e cfg incompleto caem na reserva).
 *
 * Números de design: `dados/superficie.json`; o
 * `PADRAO` abaixo repete os MESMOS valores, no padrão de `sim/agua.ts`.
 */

import { finito, fracao, numero, positivo, registro, secao, taxa } from './cfg';
import type { EstadoClima } from './clima';
import { X0, Z0 } from './natureza';
import { clamp, clamp01, smoothstep } from './rng';
import { linhaDaNeve, nevePereneDaArea } from './mapa/neve_montanha';
import { ruidoValor } from './mapa/ruido';

/** N1: sal do ruído dos baixos do banhado (onde a lama fica à vista). */
const SAL_BAIXO_BANHADO = 61597;

/** Uma copa de árvore em unidades de mundo: centro (x,z) e raio da copa. */
export interface CopaCenario {
  x: number;
  z: number;
  raio: number;
}

/** O mapa no formato que a superfície precisa (mesma ordem de `sim/mundo.ts`). */
export interface MapaSuperficie {
  /** Células na horizontal (80 na janela do jogo). */
  largura: number;
  /** Células na vertical (80 na janela do jogo). */
  altura: number;
  /** Linhas de símbolo: `celulas[cz][cx]`, z crescente. */
  celulas: string[];
  /** Copas das árvores para a exposição da neve (estática). */
  copas?: CopaCenario[];
  /** Símbolos que não acumulam neve; padrão `['~']`. */
  agua?: string[];
  /**
   * R4: banhado (0..1) por célula, linha a linha (`z * largura + x`). Onde há,
   * o chão fica úmido o tempo todo (piso `umidade.banhado`) e a lama atrasa
   * a marcha (`velocidade.lama`). Ausente: nada muda.
   */
  banhado?: ArrayLike<number>;
  /** B94: praia (0..1) no ponto do mundo: ali a lama do banhado não aparece. Só é lida onde ela apareceria. */
  praia?: (x: number, z: number) => number;
  /** O estático do Worker, ainda que feito antes de uma cratera: a lama e o piso dele valem, a exposição (as copas) não. */
  deOutrosSelos?: SuperficieEstatica | null;
  /** A frieza da neve perene por texel, e depois a borda de cada um (`neve_montanha.friezaDaArea`). Ausente: nenhuma. */
  frieza?: Float32Array;
}

/** Configuração lida do JSON; TUDO opcional, com reserva no `PADRAO`. */
export interface SuperficieConfig {
  /** Texels por lado de célula (2 no jogo). */
  resolucao?: number;
  /** Canto do mundo em unidades (x0,z0). */
  origem?: { x0?: number; z0?: number };
  acumulo?: {
    limiar_c?: number;
    faixa_c?: number;
    /** Neve por hora no frio máximo e no aberto. */
    taxa_hora?: number;
    /** Exposição sob copa cheia (1 no aberto). */
    exposicao_copa?: number;
    /** Exposição por símbolo de terreno (ausente = 1). */
    exposicao_simbolo?: Record<string, number>;
  };
  degelo?: {
    limiar_c?: number;
    /** Neve derretida por hora por °C acima do limiar. */
    taxa_hora?: number;
    /** Quanto da neve derretida vira umidade. */
    umidade_por_unidade?: number;
  };
  umidade?: {
    /** Umidade por hora de chuva cheia. */
    chuva_hora?: number;
    /** Meia-vida da secagem, em horas de jogo. */
    secagem_meia_vida_h?: number;
    /** R4: piso da umidade no banhado cheio (o chão não seca abaixo disto). */
    banhado?: number;
    /**
     * N1: piso entre os baixos do banhado, em fração de `banhado`: o chão
     * fica úmido e escuro, sem a casca de lama; ela só aparece nos baixos.
     */
    banhado_entre?: number;
  };
  serapilheira?: {
    /** Alvo por estação: primavera, verão, outono, inverno. */
    por_estacao?: number[];
    /** Fração do alvo por hora. */
    taxa_hora?: number;
    /** Meia-vida do envelhecimento (grande: não zera). */
    meia_vida_h?: number;
  };
  pisada?: {
    /** Raio do disco em unidades de mundo. */
    raio?: number;
    /** Quanto o disco sobe A, baixa R e sobe G. */
    pegada?: number;
    neve_baixa?: number;
    umidade?: number;
    /** Meia-vida da pegada NA NEVE (trilha que compacta), em horas de jogo. */
    meia_vida_h?: number;
    /**
     * A7c: meia-vida da pegada FORA da neve (grama que volta, terra), em horas
     * de jogo — curta: a cerda levanta em segundos, sem rastro sem fim.
     */
    meia_vida_sem_neve_h?: number;
  };
  /** Regra de terreno (sempre ligada, decisão do operador em 2026-11-29). */
  velocidade?: {
    neve_funda?: number;
    atraso?: number;
    trilha?: number;
    /** R4: quanto a lama do banhado cheio atrasa a marcha (0..1). */
    lama?: number;
  };
}

/** A reserva: os mesmos valores de `dados/superficie.json`. */
export const PADRAO: SuperficieConfig = {
  resolucao: 2,
  origem: { x0: X0, z0: Z0 },
  acumulo: {
    limiar_c: 1.5,
    faixa_c: 3,
    taxa_hora: 0.125,
    exposicao_copa: 0.35,
    exposicao_simbolo: { '~': 0, '#': 0.6, '.': 0.85 },
  },
  // Item 5 (dia de ~6,4 min, era 24 min): as taxas de efeito em tempo real
  // (nevar, derreter, molhar, secar, pegada) foram divididas por 4 (o dia
  // encurtou ~3,73×) — quase o mesmo ritmo em segundos reais de antes; a
  // meia-vida da serapilheira segue o calendário (30 dias).
  degelo: { limiar_c: 3, taxa_hora: 0.03, umidade_por_unidade: 0.8 },
  umidade: { chuva_hora: 0.5, secagem_meia_vida_h: 24, banhado: 0.8, banhado_entre: 0.35 },
  serapilheira: { por_estacao: [0.25, 0.15, 1, 0.4], taxa_hora: 0.0625, meia_vida_h: 720 },
  pisada: { raio: 0.4, pegada: 0.4, neve_baixa: 0.14, umidade: 0.1, meia_vida_h: 72, meia_vida_sem_neve_h: 0.6 },
  velocidade: { neve_funda: 0.5, atraso: 0.35, trilha: 0.6, lama: 0.25 },
};

/**
 * L4: os arrays ESTÁTICOS da superfície de uma
 * janela (o que o construtor calcula por texel), feitos no Worker por
 * `Superficie.estaticoDe` e entregues ao construtor da thread principal, que
 * só faz a umidade e a textura. `chave` confere a grade e os números do cfg
 * que entram na conta; `selos`, os selos que o mapa tinha (as copas mudam com
 * a cratera).
 */
export interface SuperficieEstatica {
  chave: string;
  selos: number;
  exposicao: Float32Array;
  lama: Float32Array;
  piso: Float32Array;
  frieza?: Float32Array;
}

/** Configuração já validada (todos os campos presentes). */
interface Resolvido {
  resolucao: number;
  x0: number;
  z0: number;
  acumulo: {
    limiar_c: number;
    faixa_c: number;
    taxa_hora: number;
    exposicao_copa: number;
    exposicao_simbolo: Record<string, number>;
  };
  degelo: { limiar_c: number; taxa_hora: number; umidade_por_unidade: number };
  umidade: { chuva_hora: number; secagem_meia_vida_h: number; banhado: number; banhado_entre: number };
  serapilheira: { por_estacao: number[]; taxa_hora: number; meia_vida_h: number };
  pisada: { raio: number; pegada: number; neve_baixa: number; umidade: number; meia_vida_h: number; meia_vida_sem_neve_h: number };
  velocidade: {
    neve_funda: number;
    atraso: number;
    trilha: number;
    lama: number;
  };
}

/** Resolve o cfg parcial contra o `PADRAO` (cfg ausente ou inválido não quebra). */
function resolver(cfg: SuperficieConfig | null | undefined): Resolvido {
  const resolucao = clamp(Math.floor(positivo(registro(cfg)?.resolucao, PADRAO.resolucao!)), 1, 8);
  const origem = secao(cfg, 'origem');

  const ac = secao(cfg, 'acumulo');
  const simbolos: Record<string, number> = { ...PADRAO.acumulo!.exposicao_simbolo };
  const vindos = registro(ac.exposicao_simbolo);
  if (vindos) {
    for (const chave of Object.keys(vindos)) {
      const v = vindos[chave];
      if (finito(v)) simbolos[chave] = clamp01(v);
    }
  }

  const dg = secao(cfg, 'degelo');
  const um = secao(cfg, 'umidade');
  const se = secao(cfg, 'serapilheira');
  const pi = secao(cfg, 'pisada');
  const ve = secao(cfg, 'velocidade');

  const alvos = PADRAO.serapilheira!.por_estacao!;
  const lista = Array.isArray(se.por_estacao) ? se.por_estacao : [];
  const porEstacao = alvos.map((alvo, i) => fracao(lista[i], alvo));

  return {
    resolucao,
    x0: numero(origem.x0, X0),
    z0: numero(origem.z0, Z0),
    acumulo: {
      limiar_c: numero(ac.limiar_c, PADRAO.acumulo!.limiar_c!),
      faixa_c: positivo(ac.faixa_c, PADRAO.acumulo!.faixa_c!),
      taxa_hora: taxa(ac.taxa_hora, PADRAO.acumulo!.taxa_hora!),
      exposicao_copa: fracao(ac.exposicao_copa, PADRAO.acumulo!.exposicao_copa!),
      exposicao_simbolo: simbolos,
    },
    degelo: {
      limiar_c: numero(dg.limiar_c, PADRAO.degelo!.limiar_c!),
      taxa_hora: taxa(dg.taxa_hora, PADRAO.degelo!.taxa_hora!),
      umidade_por_unidade: fracao(dg.umidade_por_unidade, PADRAO.degelo!.umidade_por_unidade!),
    },
    umidade: {
      chuva_hora: taxa(um.chuva_hora, PADRAO.umidade!.chuva_hora!),
      secagem_meia_vida_h: positivo(um.secagem_meia_vida_h, PADRAO.umidade!.secagem_meia_vida_h!),
      banhado: fracao(um.banhado, PADRAO.umidade!.banhado!),
      banhado_entre: fracao(um.banhado_entre, PADRAO.umidade!.banhado_entre!),
    },
    serapilheira: {
      por_estacao: porEstacao,
      taxa_hora: taxa(se.taxa_hora, PADRAO.serapilheira!.taxa_hora!),
      meia_vida_h: positivo(se.meia_vida_h, PADRAO.serapilheira!.meia_vida_h!),
    },
    pisada: {
      raio: positivo(pi.raio, PADRAO.pisada!.raio!),
      pegada: fracao(pi.pegada, PADRAO.pisada!.pegada!),
      neve_baixa: fracao(pi.neve_baixa, PADRAO.pisada!.neve_baixa!),
      umidade: fracao(pi.umidade, PADRAO.pisada!.umidade!),
      meia_vida_h: positivo(pi.meia_vida_h, PADRAO.pisada!.meia_vida_h!),
      meia_vida_sem_neve_h: positivo(pi.meia_vida_sem_neve_h, PADRAO.pisada!.meia_vida_sem_neve_h!),
    },
    velocidade: {
      neve_funda: fracao(ve.neve_funda, PADRAO.velocidade!.neve_funda!),
      atraso: fracao(ve.atraso, PADRAO.velocidade!.atraso!),
      trilha: fracao(ve.trilha, PADRAO.velocidade!.trilha!),
      lama: fracao(ve.lama, PADRAO.velocidade!.lama!),
    },
  };
}

/**
 * A7c: acima desta neve no texel a pegada é TRILHA (meia-vida longa,
 * `meia_vida_h`); abaixo, pegada solta (`meia_vida_sem_neve_h`).
 */
export const NEVE_TRILHA = 0.05;

/** Larguras das rampas da marcha: acima da neve funda e abaixo da trilha feita. */
const RAMPA_NEVE = 0.08;
const RAMPA_TRILHA = 0.4;
/** Quanto a leitura entorta para seguir a trilha em curva (1/u): a de uma volta de 2 u de raio. */
const CURVA_DA_TRILHA = 0.25;

/** A que distância (u) à frente a marcha lê a neve: além do disco da última pisada. */
const A_FRENTE = 0.8;

/** A neve perene que a pata tirou volta neste passo (0..1 por hora de jogo): a trilha dura um dia, não some atrás dela. */
const REPOE_HORA = 0.03;
/** A linha da neve anda isto (u) antes de o piso ser refeito; um salto maior que `LINHA_SALTA` (o relógio adiantado) neva na hora. */
const LINHA_ANDA = 0.25;
const LINHA_SALTA = 4;
/** O laço varre a grade em tantas partes, uma por passo: neve, umidade e serapilheira mudam em horas de jogo. */
const PARTES = 4;
/** Passo (s de jogo) a partir do qual a grade vai inteira: com o relógio acelerado as partes se afastariam. */
const PASSO_INTEIRO_S = 30;

/** Fator de meia-vida: `0.5 ** (dt/3600/h)`, com reserva para h inválido. */
function meiaVida(dt: number, horas: number): number {
  if (!(horas > 0)) return 1;
  const f = Math.pow(0.5, dt / 3600 / horas);
  return Number.isFinite(f) ? clamp01(f) : 1;
}

/**
 * A superfície do chão: neve (R), umidade (G), serapilheira (B) e pegada (A).
 *
 * A exposição à neve é uma máscara (símbolo do terreno × cobertura das
 * copas) refeita só quando as copas mudam (`definirCopas`): água 0, sob copa cheia
 * `exposicao_copa`, e o símbolo do terreno multiplica (ausente = 1).
 */
export class Superficie {
  /** Largura da textura em texels (`largura * resolucao`). */
  readonly larguraTex: number;
  /** Altura da textura em texels (`altura * resolucao`). */
  readonly alturaTex: number;
  /** RGBA, linha a linha (j = z), byte = round(valor * 255). */
  readonly textura: Uint8Array;

  private readonly cru: SuperficieConfig;
  private readonly cfg: Resolvido;
  private readonly largura: number;
  private readonly altura: number;
  private readonly celulas: string[];
  private readonly agua: ReadonlySet<string>;
  private readonly exposicao: Float32Array;
  private readonly neve: Float32Array;
  private readonly umidade: Float32Array;
  private readonly serapilheira: Float32Array;
  private readonly pegada: Float32Array;
  /** R4: lama do banhado por texel (0..1, estática): atraso da marcha. */
  private readonly lama: Float32Array;
  /** N1: piso da umidade por texel (estático): cheio nos baixos do banhado, menor entre eles. */
  private readonly piso: Float32Array;
  /** A frieza da neve perene por texel (estática), e o piso dela (0..1) com a linha da estação em `linha`. */
  private readonly frieza: Float32Array | null;
  private readonly pisoNeve: Float32Array | null;
  private linha = Number.NaN;
  /** A linha da neve do último passo, mesmo longe dela: a janela seguinte a herda. */
  private linhaDoAno = Number.NaN;
  /** A neve perene daqui veio de `adiantarNeve`, e a troca ainda não a conferiu. */
  private adiantada = false;
  private sujo = false;
  /** `passoEmPartes`: o tempo que cada parte ainda não andou, a da vez, se algum byte mudou nesta volta e o clima da última. */
  private readonly devendo = new Float64Array(PARTES);
  private parte = 0;
  private mudouNaVolta = false;
  private ultimo: { clima: EstadoClima; estacao: number; posicao: number } | null = null;

  /**
   * `estatico` (L4): os arrays que o Worker já
   * calculou (`Superficie.estaticoDe`) para ESTE cfg e esta grade; passam a
   * ser desta superfície (sem cópia). Com a chave ou o tamanho diferentes, a
   * conta de sempre (o `mapa` precisa trazer as copas e o banhado).
   */
  constructor(cfg: SuperficieConfig, mapa: MapaSuperficie, estatico?: SuperficieEstatica | null) {
    this.cru = cfg;
    this.cfg = resolver(cfg);
    const res = this.cfg.resolucao;
    const celulas = Array.isArray(mapa?.celulas) ? mapa.celulas : [];
    this.largura = Math.max(0, Math.floor(numero(mapa?.largura ?? celulas[0]?.length, 0)));
    this.altura = Math.max(0, Math.floor(numero(mapa?.altura ?? celulas.length, 0)));
    this.celulas = celulas;
    this.agua = new Set(mapa?.agua ?? ['~']);

    this.larguraTex = this.largura * res;
    this.alturaTex = this.altura * res;
    const n = this.larguraTex * this.alturaTex;

    this.textura = new Uint8Array(n * 4);
    this.neve = new Float32Array(n);
    this.serapilheira = new Float32Array(n);
    this.pegada = new Float32Array(n);
    const serve = (e: SuperficieEstatica | null | undefined): SuperficieEstatica | null => (e && e.chave === this.chaveEstatica() &&
      e.exposicao.length === n && e.lama.length === n && e.piso.length === n ? e : null);
    const pronto = serve(estatico), chao = pronto ?? serve(mapa?.deOutrosSelos);
    const frieza = pronto ? pronto.frieza : mapa?.frieza;
    this.frieza = frieza?.length === 2 * n ? frieza : null;
    this.pisoNeve = this.frieza && new Float32Array(n);
    if (chao) {
      // O que `preencherLama` deixa: a umidade no piso (0 fora do banhado) e
      // o texel com o byte dela em G (os outros canais nascem 0).
      this.lama = chao.lama;
      this.piso = chao.piso;
      this.umidade = chao.piso.slice();
      const t = this.textura;
      for (let k = 0; k < n; k++) {
        const u = this.piso[k];
        if (u > 0) t[k * 4 + 1] = Math.round(clamp01(u) * 255);
      }
    } else {
      this.umidade = new Float32Array(n);
      this.lama = new Float32Array(n);
      this.piso = new Float32Array(n);
      this.preencherLama(mapa?.banhado, mapa?.praia);
    }
    this.exposicao = pronto?.exposicao ?? new Float32Array(n);
    if (pronto) return;
    this.definirCopas(Array.isArray(mapa?.copas) ? mapa.copas : []);
  }

  /**
   * A exposição à neve com estas copas: no construtor, e de novo quando uma
   * copa queima, volta ou some com a cratera. A neve que já está no chão fica.
   */
  definirCopas(copas: readonly CopaCenario[]): void {
    const res = this.cfg.resolucao;
    const n = this.larguraTex * this.alturaTex;
    const base = new Float32Array(n);
    for (let j = 0; j < this.alturaTex; j++) {
      const cz = Math.floor((j + 0.5) / res);
      const linha = this.celulas[cz];
      for (let i = 0; i < this.larguraTex; i++) {
        const cx = Math.floor((i + 0.5) / res);
        const simbolo = linha?.[cx] ?? '';
        base[j * this.larguraTex + i] = this.agua.has(simbolo)
          ? 0
          : (this.cfg.acumulo.exposicao_simbolo[simbolo] ?? 1);
      }
    }

    // A cobertura de copa é o MÁXIMO de um disco gaussiano por árvore. Antes
    // cada texel consultava TODAS as copas (25.600 × 658 árvores na janela do
    // selo — ~1,1 s no navegador headless). Agora cada copa visita só os texels
    // do seu raio e escreve na máscara; o resultado é o mesmo, custo ~área.
    const cobertura = new Float32Array(n);
    const { larguraTex, alturaTex } = this;
    for (const copa of copas) {
      const raio = numero(copa?.raio, 0);
      if (!(raio > 0)) continue;
      const cx = numero(copa?.x, 0);
      const cz = numero(copa?.z, 0);
      const i0 = Math.max(0, Math.floor((cx - raio - this.cfg.x0) * res));
      const i1 = Math.min(larguraTex - 1, Math.ceil((cx + raio - this.cfg.x0) * res));
      const j0 = Math.max(0, Math.floor((cz - raio - this.cfg.z0) * res));
      const j1 = Math.min(alturaTex - 1, Math.ceil((cz + raio - this.cfg.z0) * res));
      for (let j = j0; j <= j1; j++) {
        const z = this.cfg.z0 + (j + 0.5) / res;
        for (let i = i0; i <= i1; i++) {
          const x = this.cfg.x0 + (i + 0.5) / res;
          const d = Math.hypot(x - cx, z - cz);
          if (!Number.isFinite(d)) continue;
          const c = smoothstep(raio, raio * 0.65, d);
          const k = j * larguraTex + i;
          if (c > cobertura[k]) cobertura[k] = c;
        }
      }
    }
    const exposicaoCopa = this.cfg.acumulo.exposicao_copa;
    for (let k = 0; k < n; k++) {
      this.exposicao[k] = clamp01(base[k] * (1 - (1 - exposicaoCopa) * cobertura[k]));
    }
  }

  /**
   * L4: os arrays estáticos desta grade (para o Worker): uma superfície feita
   * pela conta de sempre, de onde saem a exposição, a lama e o piso. `selos`
   * é o que o mapa tinha (`selosDoCampo`).
   */
  static estaticoDe(cfg: SuperficieConfig, mapa: MapaSuperficie, selos: number): SuperficieEstatica {
    const s = new Superficie(cfg, mapa);
    return { chave: s.chaveEstatica(), selos, exposicao: s.exposicao, lama: s.lama, piso: s.piso, ...(s.frieza ? { frieza: s.frieza } : {}) };
  }

  /** L4: a grade e os números do cfg que entram nos arrays estáticos. */
  private chaveEstatica(): string {
    const c = this.cfg;
    return JSON.stringify([
      c.resolucao, c.x0, c.z0, this.largura, this.altura, [...this.agua],
      c.acumulo.exposicao_copa, c.acumulo.exposicao_simbolo, c.umidade.banhado, c.umidade.banhado_entre,
    ]);
  }

  /**
   * R4: lama por texel a partir do banhado por célula (bilinear entre os
   * centros das células, para a borda não sair em degraus de 1 u): cheia a
   * partir de banhado 0,5, nada abaixo de 0,1. O chão já nasce no piso.
   */
  private preencherLama(banhado: ArrayLike<number> | undefined, praia: MapaSuperficie['praia']): void {
    if (!banhado || banhado.length < this.largura * this.altura) return;
    const res = this.cfg.resolucao;
    const L = this.largura, A = this.altura;
    const cel = (x: number, z: number): number => {
      const v = banhado[Math.min(A - 1, Math.max(0, z)) * L + Math.min(L - 1, Math.max(0, x))];
      return Number.isFinite(v) ? v : 0;
    };
    const piso = this.cfg.umidade.banhado;
    for (let j = 0; j < this.alturaTex; j++) {
      const fz = (j + 0.5) / res - 0.5;
      const z0 = Math.floor(fz), tz = fz - z0;
      for (let i = 0; i < this.larguraTex; i++) {
        const fx = (i + 0.5) / res - 0.5;
        const x0 = Math.floor(fx), tx = fx - x0;
        const b = (cel(x0, z0) * (1 - tx) + cel(x0 + 1, z0) * tx) * (1 - tz)
          + (cel(x0, z0 + 1) * (1 - tx) + cel(x0 + 1, z0 + 1) * tx) * tz;
        const lama = smoothstep(0.1, 0.5, b);
        if (!(lama > 0)) continue;
        const k = j * this.larguraTex + i;
        this.lama[k] = lama;
        // N1: o banhado é úmido em toda parte, mas a lama à vista fica nos
        // baixos (manchas de ~4 u pelo mundo, ~1/3 do chão); entre eles o
        // piso fica abaixo da casca de lama: chão escuro sob a vegetação.
        const x = this.cfg.x0 + (i + 0.5) / res, z = this.cfg.z0 + (j + 0.5) / res;
        let baixo = smoothstep(0.52, 0.66, ruidoValor(x / 4.5, z / 4.5, SAL_BAIXO_BANHADO));
        // B94: a praia é pedra lavada: a mancha para na borda dela.
        if (baixo > 0 && praia) baixo *= 1 - praia(x, z);
        const entre = this.cfg.umidade.banhado_entre;
        this.piso[k] = Math.fround(lama * piso * (entre + (1 - entre) * baixo));
        this.umidade[k] = this.piso[k];
        this.escreverTexel(k);
      }
    }
  }

  /**
   * Põe a linha da neve perene em `linha` (u de frieza) e refaz o piso dela.
   * Na primeira vez, e quando ela salta, a neve já nasce no chão.
   */
  private porLinhaDaNeve(linha: number): void {
    const { frieza, pisoNeve } = this;
    if (!frieza || !pisoNeve || Math.abs(linha - this.linha) < LINHA_ANDA || !Number.isFinite(linha)) return;
    const jaNeva = !(Math.abs(linha - this.linha) < LINHA_SALTA);
    this.linha = linha;
    nevePereneDaArea(frieza, linha, pisoNeve);
    for (let k = 0; k < pisoNeve.length; k++) {
      const p = pisoNeve[k];
      if (!jaNeva || this.neve[k] >= p) continue;
      this.neve[k] = p;
      if (this.escreverTexel(k)) this.sujo = true;
    }
  }

  /**
   * DS23: a neve perene desta janela com a linha da que está na tela, ainda no preparo. Se a linha andar até a troca,
   * `copiarSobreposicaoDe` recomeça do chão sem neve: a faixa nova nasce sempre na linha da troca.
   */
  adiantarNeve(atual: Superficie): void {
    this.porLinhaDaNeve(atual.linhaDoAno);
    this.adiantada = true;
  }

  /** A neve perene do dia `posicao` do ano já no chão, antes do primeiro passo: quem abre o jogo no alto não a vê chegar. */
  nascerNeve(posicao: number): void {
    this.porLinhaDaNeve(this.linhaDoAno = linhaDaNeve(posicao));
  }

  /** O chão sem neve de quando a janela nasceu, e a linha por pôr. */
  private esquecerNeve(): void {
    this.linha = Number.NaN;
    this.pisoNeve?.fill(0);
    for (let k = 0; k < this.neve.length; k++) {
      if (this.neve[k] === 0) continue;
      this.neve[k] = 0;
      this.escreverTexel(k);
    }
  }

  /**
   * Avança neve/umidade/serapilheira/pegada.
   * `dt` em SEGUNDOS DE JOGO (já multiplicado pelo acelerador); dt não-finito
   * ou negativo não muda nada. `posicao` é a do ano, contínua: move a linha da neve perene.
   */
  passo(dt: number, clima: EstadoClima, estacao: number, posicao: number = estacao): void {
    if (!(Number.isFinite(dt) && dt > 0)) return;
    this.porLinhaDaNeve(this.linhaDoAno = linhaDaNeve(posicao));
    if (this.varrer(dt, clima, estacao, 0, this.neve.length)) this.sujo = true;
  }

  /**
   * O `passo` do laço: uma parte da grade por chamada, com o tempo que ela ficou
   * devendo. A textura só fica suja no fim da volta; a pisada segue na hora.
   */
  passoEmPartes(dt: number, clima: EstadoClima, estacao: number, posicao: number = estacao): void {
    if (!(Number.isFinite(dt) && dt > 0)) return;
    this.porLinhaDaNeve(this.linhaDoAno = linhaDaNeve(posicao));
    this.ultimo = { clima, estacao, posicao };
    for (let i = 0; i < PARTES; i++) this.devendo[i] += dt;
    if (dt >= PASSO_INTEIRO_S) this.quitar();
    else this.andarParte();
  }

  /** Anda a parte da vez até agora; no fim da volta, a textura leva o que mudou. */
  private andarParte(): void {
    const i = this.parte, n = this.neve.length, u = this.ultimo!;
    if (this.varrer(this.devendo[i], u.clima, u.estacao, Math.floor((n * i) / PARTES), Math.floor((n * (i + 1)) / PARTES))) this.mudouNaVolta = true;
    this.devendo[i] = 0;
    this.parte = (i + 1) % PARTES;
    if (this.parte !== 0) return;
    if (this.mudouNaVolta) this.sujo = true;
    this.mudouNaVolta = false;
  }

  /** Todas as partes até agora (antes de a janela seguinte copiar esta). */
  private quitar(): void {
    if (!this.ultimo) return;
    this.parte = 0;
    for (let i = 0; i < PARTES; i++) this.andarParte();
  }

  /** Avança os texels `[k0, k1)` em `dt` s de jogo; `true` se algum byte da textura mudou. */
  private varrer(dt: number, clima: EstadoClima, estacao: number, k0: number, k1: number): boolean {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (d <= 0) return false;
    let mudou = false;
    const pisoNeve = this.pisoNeve;

    const horas = d / 3600;
    const temp = numero(clima?.temperatura, 0);
    const neveCeu = fracao(clima?.neve, 0);
    const chuvaCeu = fracao(clima?.chuva, 0);
    const cfg = this.cfg;

    // frio: 1 bem abaixo do limiar, 0 na faixa de chuva.
    const frio = clamp((cfg.acumulo.limiar_c + cfg.acumulo.faixa_c - temp) / cfg.acumulo.faixa_c, 0, 1);
    const neveHora = cfg.acumulo.taxa_hora * neveCeu * frio;
    const degeloHora = cfg.degelo.taxa_hora * Math.max(0, temp - cfg.degelo.limiar_c);
    const chuvaHora = cfg.umidade.chuva_hora * chuvaCeu;
    const seca = meiaVida(d, cfg.umidade.secagem_meia_vida_h);
    const est = Number.isFinite(estacao) ? clamp(Math.floor(estacao), 0, 3) : 0;
    const alvo = cfg.serapilheira.por_estacao[est];
    const litterHora = cfg.serapilheira.taxa_hora * horas;
    const litterIdade = meiaVida(d, cfg.serapilheira.meia_vida_h);
    const pegadaIdade = meiaVida(d, cfg.pisada.meia_vida_h);
    const pegadaSolta = meiaVida(d, cfg.pisada.meia_vida_sem_neve_h);

    for (let k = k0; k < k1; k++) {
      const r0 = this.neve[k];
      const g0 = this.umidade[k];
      const b0 = this.serapilheira[k];
      const a0 = this.pegada[k];

      let r = r0;
      let g = g0;
      let b = b0;
      let a = a0;

      if (neveHora > 0) r += horas * neveHora * this.exposicao[k];
      if (chuvaHora > 0) g += chuvaHora * horas;
      if (seca !== 1) g *= seca;
      // R4: o banhado não seca abaixo do piso.
      const piso = this.piso[k];
      if (g < piso) g = piso;
      // A neve perene não derrete, e a que a pata tirou volta devagar.
      const fica = pisoNeve ? pisoNeve[k] : 0;
      if (r < fica) r = Math.min(fica, r + REPOE_HORA * horas);
      else if (degeloHora > 0 && r > 0) {
        const derrete = Math.min(r - fica, horas * degeloHora);
        r -= derrete;
        g += derrete * cfg.degelo.umidade_por_unidade;
      }

      // A serapilheira persegue o alvo da estação e envelhece devagar: nunca
      // é zerada por tempo (meia-vida longa), só o uso e a neve a cobrem.
      if (litterHora > 0) b += clamp(alvo - b, -litterHora, litterHora);
      if (litterIdade !== 1) b *= litterIdade;
      // A7c: só a trilha na NEVE dura (ela compacta e é regra de marcha); na
      // grama e na terra a pegada some em segundos e a cerda volta.
      const idade = r0 > NEVE_TRILHA ? pegadaIdade : pegadaSolta;
      if (idade !== 1) a *= idade;

      r = clamp01(r);
      g = clamp01(g);
      b = clamp01(b);
      a = clamp01(a);

      const rf = Math.fround(r);
      const gf = Math.fround(g);
      const bf = Math.fround(b);
      const af = Math.fround(a);
      if (rf !== r0 || gf !== g0 || bf !== b0 || af !== a0) {
        this.neve[k] = rf;
        this.umidade[k] = gf;
        this.serapilheira[k] = bf;
        this.pegada[k] = af;
        // Sujo só quando um BYTE da textura muda: a secagem e a serapilheira
        // mexem nos floats de quase todo texel a cada passo, mas a GPU só vê os
        // bytes — antes a textura subia (com mipmaps) a cada quadro à toa.
        if (this.escreverTexel(k)) mudou = true;
      }
    }
    return mudou;
  }

  /**
   * Carimba uma pisada num ponto em UNIDADES DE MUNDO (x,z).
   * O disco tem borda suave; devolve `true` se algum canal mudou de fato. `forca`: quanto o corpo pesa (1: o lobo); o leve
   * marca menos, no mesmo disco, porque um menor cairia entre os texels.
   *
   * O disco é pequeno de propósito (`raio`, 0,4): a pegada ISOLADA aparece pela cor e pelo bump da casca de
   * relevo, porque o deslocamento dela é por vértice (2 segmentos por célula) e
   * não consegue cavar um disco desse tamanho. A vala geométrica só nasce
   * depois de várias passadas no mesmo texel (A alto, `vala_borda`).
   */
  pisar(x: number, z: number, forca = 1): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const cfg = this.cfg;
    const raio = cfg.pisada.raio;
    const res = cfg.resolucao;

    // Ponto fora do mapa (bordas exclusivas): não carimba nada.
    if (x < cfg.x0 || x >= cfg.x0 + this.largura || z < cfg.z0 || z >= cfg.z0 + this.altura) {
      return false;
    }

    const i0 = Math.max(0, Math.floor((x - raio - cfg.x0) * res));
    const i1 = Math.min(this.larguraTex - 1, Math.floor((x + raio - cfg.x0) * res));
    const j0 = Math.max(0, Math.floor((z - raio - cfg.z0) * res));
    const j1 = Math.min(this.alturaTex - 1, Math.floor((z + raio - cfg.z0) * res));
    if (i0 > i1 || j0 > j1) return false;

    let mudou = false;
    for (let j = j0; j <= j1; j++) {
      const cz = cfg.z0 + (j + 0.5) / res;
      for (let i = i0; i <= i1; i++) {
        const cx = cfg.x0 + (i + 0.5) / res;
        const dist = Math.hypot(cx - x, cz - z);
        if (dist >= raio) continue;
        // Borda suave: núcleo cheio até 40% do raio, zero na borda.
        const peso = forca * (1 - smoothstep(raio * 0.4, raio, dist));
        if (!(peso > 0)) continue;

        const k = j * this.larguraTex + i;
        const r = Math.fround(clamp01(this.neve[k] - cfg.pisada.neve_baixa * peso));
        const g = Math.fround(clamp01(this.umidade[k] + cfg.pisada.umidade * peso));
        const a = Math.fround(clamp01(this.pegada[k] + cfg.pisada.pegada * peso));

        if (r !== this.neve[k] || g !== this.umidade[k] || a !== this.pegada[k]) {
          this.neve[k] = r;
          this.umidade[k] = g;
          this.pegada[k] = a;
          if (this.escreverTexel(k)) this.sujo = true;
          mudou = true;
        }
      }
    }
    return mudou;
  }

  /** Lê um ponto em unidades de mundo; fora do mapa devolve zeros. */
  amostrar(x: number, z: number): { neve: number; umidade: number; serapilheira: number; pegada: number } {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { neve: 0, umidade: 0, serapilheira: 0, pegada: 0 };
    const i = Math.floor((x - this.cfg.x0) * this.cfg.resolucao);
    const j = Math.floor((z - this.cfg.z0) * this.cfg.resolucao);
    if (i < 0 || j < 0 || i >= this.larguraTex || j >= this.alturaTex) return { neve: 0, umidade: 0, serapilheira: 0, pegada: 0 };
    const k = j * this.larguraTex + i;
    return {
      neve: this.neve[k],
      umidade: this.umidade[k],
      serapilheira: this.serapilheira[k],
      pegada: this.pegada[k],
    };
  }

  /**
   * CONTINUIDADE NA TROCA DE JANELA (B1, decisão do operador 2026-12-02): neve,
   * umidade, serapilheira e pegada da janela ANTERIOR passam para esta só onde
   * as duas se sobrepõem — o resto continua com o estado inicial, e o que saiu
   * da janela não é guardado. Copia os valores em ponto flutuante (não os bytes
   * da textura), para não perder o acúmulo ainda abaixo de 1/255. A máscara de
   * exposição e as copas são desta janela e não mudam. Devolve os texels
   * copiados (0 sem sobreposição ou com grades incompatíveis).
   *
   * L4: a textura também é copiada por linha. Vale porque ela é SEMPRE os
   * bytes dos floats: todo caminho que escreve neve/umidade/serapilheira/
   * pegada (construtor, `preencherLama`, `passo`, `pisar`, as heranças) chama
   * `escreverTexel` no texel, e o `passo` só pula o texel cujos floats não
   * mudaram. Então os bytes da anterior são os `escreverTexel` dos floats
   * copiados.
   */
  copiarSobreposicaoDe(anterior: Superficie): number {
    if (anterior === this) return 0;
    const res = this.cfg.resolucao;
    if (anterior.cfg.resolucao !== res) return 0;
    // O texel `i` daqui é o `i + dx` da anterior (mesmo ponto do mundo).
    const dx = (this.cfg.x0 - anterior.cfg.x0) * res;
    const dz = (this.cfg.z0 - anterior.cfg.z0) * res;
    if (!Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    anterior.quitar();
    // A faixa nova já nasce com a neve perene.
    if (this.adiantada && this.linha !== anterior.linhaDoAno) this.esquecerNeve();
    this.adiantada = false;
    this.porLinhaDaNeve(anterior.linhaDoAno);
    const i0 = Math.max(0, -dx);
    const i1 = Math.min(this.larguraTex, anterior.larguraTex - dx);
    const j0 = Math.max(0, -dz);
    const j1 = Math.min(this.alturaTex, anterior.alturaTex - dz);
    if (i1 <= i0 || j1 <= j0) return 0;
    const n = i1 - i0;
    for (let j = j0; j < j1; j++) {
      const destino = j * this.larguraTex + i0;
      const origem = (j + dz) * anterior.larguraTex + i0 + dx;
      this.neve.set(anterior.neve.subarray(origem, origem + n), destino);
      this.umidade.set(anterior.umidade.subarray(origem, origem + n), destino);
      this.serapilheira.set(anterior.serapilheira.subarray(origem, origem + n), destino);
      this.pegada.set(anterior.pegada.subarray(origem, origem + n), destino);
      this.textura.set(anterior.textura.subarray(origem * 4, (origem + n) * 4), destino * 4);
    }
    this.sujo = true;
    return n * (j1 - j0);
  }

  /**
   * A7c: os texels daqui que NÃO existiam na anterior (a faixa nova da troca
   * de janela) recebem a umidade MEDIANA da anterior, se ela for maior que a
   * deles — a chuva molha a janela inteira e a faixa nova não nasce seca. Só a
   * umidade: neve, serapilheira e pegada seguem a regra da B1. Devolve os
   * texels molhados.
   *
   * Mediana pelo byte da textura (histograma de 256): a pisada molha um pouco
   * o chão por onde passa e não pode molhar a faixa nova inteira. O byte G da
   * textura da anterior é `round(clamp01(umidade) * 255)` (ver
   * `copiarSobreposicaoDe`), e só a faixa nova é visitada.
   */
  preencherUmidadeFora(anterior: Superficie): number {
    if (anterior === this) return 0;
    const res = this.cfg.resolucao;
    if (anterior.cfg.resolucao !== res) return 0;
    const dx = (this.cfg.x0 - anterior.cfg.x0) * res;
    const dz = (this.cfg.z0 - anterior.cfg.z0) * res;
    if (!Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    const hist = new Uint32Array(256);
    const ta = anterior.textura;
    for (let p = 1; p < ta.length; p += 4) hist[ta[p]]++;
    const total = anterior.umidade.length;
    let acum = 0;
    let byte = 0;
    while (byte < 255 && (acum += hist[byte]) * 2 < total) byte++;
    const mediana = Math.fround(byte / 255);
    if (!(mediana > 0)) return 0;
    const L = this.larguraTex;
    // Colunas daqui que existiam na anterior: [c0, c1).
    const c0 = Math.min(L, Math.max(0, -dx));
    const c1 = Math.max(c0, Math.min(L, anterior.larguraTex - dx));
    let n = 0;
    for (let j = 0; j < this.alturaTex; j++) {
      const jAnt = j + dz;
      const base = j * L;
      if (jAnt < 0 || jAnt >= anterior.alturaTex) {
        n += this.molharFaixa(base, base + L, mediana);
      } else {
        n += this.molharFaixa(base, base + c0, mediana);
        n += this.molharFaixa(base + c1, base + L, mediana);
      }
    }
    return n;
  }

  /** Os texels `[k0, k1)` sobem à umidade `u` onde estão abaixo dela. */
  private molharFaixa(k0: number, k1: number, u: number): number {
    let n = 0;
    for (let k = k0; k < k1; k++) {
      if (u <= this.umidade[k]) continue;
      this.umidade[k] = u;
      if (this.escreverTexel(k)) this.sujo = true;
      n++;
    }
    return n;
  }

  /** `true` quando o conteúdo mudou desde a última chamada (limpa a marca). */
  consumirSujo(): boolean {
    const s = this.sujo;
    this.sujo = false;
    return s;
  }

  /**
   * Multiplicador de velocidade no ponto (regra ligada por decisão do
   * operador em 2026-11-29): a neve funda atrasa e a trilha compacta devolve
   * a velocidade normal. A neve é a de `adiante`.
   */
  fatorVelocidade(x: number, z: number, olhar?: { x: number; y: number }): number {
    const v = this.cfg.velocidade;
    const a = this.adiante(x, z, olhar);
    // R4: a lama do banhado atrasa a marcha (a neve funda, quando há, manda).
    return Math.min(1 - v.atraso * this.pesoDaNeve(a), 1 - v.lama * (1 - this.pesoDaNeve(a)) * this.lamaEm(x, z));
  }

  /** Quanto a neve pesa na marcha (0..1): cheio na funda sem trilha, em rampa no meio-termo. */
  private pesoDaNeve(a: { neve: number; pegada: number }): number {
    const v = this.cfg.velocidade;
    return smoothstep(v.neve_funda, v.neve_funda + RAMPA_NEVE, a.neve) * (1 - smoothstep(v.trilha - RAMPA_TRILHA, v.trilha, a.pegada));
  }

  /**
   * O chão em que ela vai pisar: `A_FRENTE` u adiante no rumo do `olhar` (sem
   * ele, no ponto). Sob o corpo está a pegada que ela acabou de fazer, e com
   * ela a neve virava trilha e voltava a ser funda a cada passo.
   */
  private adiante(x: number, z: number, olhar?: { x: number; y: number }): { neve: number; pegada: number } {
    const l = olhar ? Math.hypot(olhar.x, olhar.y) : 0;
    if (!(l > 1e-6)) return this.amostrar(x, z);
    // Três pontos em fila (a trilha não é lida texel a texel), em frente e nas duas
    // curvas: vale a fila em que a neve pesa menos, que é a trilha que ela segue. A curva só
    // conta pisada de ponta a ponta: a trilha vizinha, vista de relance, não alivia.
    const ox = olhar!.x / l, oz = olhar!.y / l;
    let melhor = { neve: 0, pegada: 0 }, menor = Infinity;
    for (const lado of [0, -CURVA_DA_TRILHA, CURVA_DA_TRILHA]) {
      let neve = 0, pegada = lado ? 1 : 0;
      for (const d of [A_FRENTE, A_FRENTE + 0.3, A_FRENTE + 0.6]) {
        const s = lado * d * d;
        const a = this.amostrar(x + ox * d - oz * s, z + oz * d + ox * s);
        neve = lado ? Math.max(neve, a.neve) : neve + a.neve / 3;
        pegada = lado ? Math.min(pegada, a.pegada) : pegada + a.pegada / 3;
      }
      const peso = this.pesoDaNeve({ neve, pegada });
      if (peso < menor) { menor = peso; melhor = { neve, pegada }; }
    }
    return melhor;
  }

  /** Neve (0..1) no ponto em unidades de mundo; fora do mapa 0. */
  neveEm(x: number, z: number): number {
    const k = this.texelEm(x, z);
    return k < 0 ? 0 : this.neve[k];
  }

  /** O texel do ponto em unidades de mundo; fora do mapa −1. */
  private texelEm(x: number, z: number): number {
    const i = Math.floor((x - this.cfg.x0) * this.cfg.resolucao);
    const j = Math.floor((z - this.cfg.z0) * this.cfg.resolucao);
    return i >= 0 && j >= 0 && i < this.larguraTex && j < this.alturaTex ? j * this.larguraTex + i : -1;
  }

  /**
   * Tira a neve e a trilha dos texels a até `raio` u de (x, z) em que `onde`
   * vale: a cratera leva a neve com a terra, e a água dela não a deixa juntar.
   */
  tirarNeve(x: number, z: number, raio: number, onde: (x: number, z: number) => boolean): void {
    const { x0, z0, resolucao: res } = this.cfg;
    const i0 = Math.max(0, Math.floor((x - raio - x0) * res)), i1 = Math.min(this.larguraTex - 1, Math.floor((x + raio - x0) * res));
    const j0 = Math.max(0, Math.floor((z - raio - z0) * res)), j1 = Math.min(this.alturaTex - 1, Math.floor((z + raio - z0) * res));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * this.larguraTex + i;
        if (this.neve[k] <= 0 || !onde(x0 + (i + 0.5) / res, z0 + (j + 0.5) / res)) continue;
        this.neve[k] = 0;
        this.pegada[k] = 0;
        if (this.escreverTexel(k)) this.sujo = true;
      }
    }
  }

  /**
   * O chão depois de `passos` seguidos de clima sem ninguém por perto (o jogo
   * restaurado não guarda a superfície): a conta do `passo` numa tabela de
   * exposições, levada a cada texel pela dele.
   */
  reconstituir(passos: Iterable<{ dt: number; clima: EstadoClima; estacao: number }>): void {
    const n = 64;
    const tabela = new Superficie({ ...this.cru, resolucao: 1 }, { largura: n, altura: 1, celulas: [] });
    for (let k = 0; k < n; k++) tabela.exposicao[k] = k / (n - 1);
    for (const p of passos) tabela.passo(p.dt, p.clima, p.estacao);
    for (let k = 0; k < this.exposicao.length; k++) {
      const e = this.exposicao[k] * (n - 1), a = Math.min(n - 2, Math.floor(e)), t = e - a;
      const em = (v: Float32Array): number => v[a] + (v[a + 1] - v[a]) * t;
      this.neve[k] = Math.max(em(tabela.neve), this.pisoNeve ? this.pisoNeve[k] : 0);
      this.umidade[k] = Math.max(this.piso[k], em(tabela.umidade));
      this.serapilheira[k] = em(tabela.serapilheira);
      this.pegada[k] = 0;
      this.escreverTexel(k);
    }
    this.devendo.fill(0);
    this.sujo = true;
  }

  /** R4: lama do banhado (0..1) no ponto em unidades de mundo; fora do mapa 0. */
  lamaEm(x: number, z: number): number {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
    const i = Math.floor((x - this.cfg.x0) * this.cfg.resolucao);
    const j = Math.floor((z - this.cfg.z0) * this.cfg.resolucao);
    if (i < 0 || j < 0 || i >= this.larguraTex || j >= this.alturaTex) return 0;
    return this.lama[j * this.larguraTex + i];
  }

  /** Escreve os quatro canais do texel `k` na textura RGBA; `true` se algum byte mudou. */
  private escreverTexel(k: number): boolean {
    const t = this.textura;
    const p = k * 4;
    const r = Math.round(clamp01(this.neve[k]) * 255);
    const g = Math.round(clamp01(this.umidade[k]) * 255);
    const b = Math.round(clamp01(this.serapilheira[k]) * 255);
    const a = Math.round(clamp01(this.pegada[k]) * 255);
    if (t[p] === r && t[p + 1] === g && t[p + 2] === b && t[p + 3] === a) return false;
    t[p] = r;
    t[p + 1] = g;
    t[p + 2] = b;
    t[p + 3] = a;
    return true;
  }
}
