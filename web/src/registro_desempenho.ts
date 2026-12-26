/**
 * REGISTRO DETALHADO DE DESEMPENHO (2026-12-15) — onde vai o tempo do quadro.
 *
 * O registro do jogo (GRAVAR DADOS / COPIAR REGISTRO) dizia QUANTO o quadro
 * demorava, não ONDE. Esta camada, sempre ligada,
 * mede o laço do `main` em FASES sequenciais e guarda o bastante para um
 * registro copiado do celular apontar a causa:
 *
 * - fases do quadro: cada `marca(f)` atribui à fase `f` o tempo desde a marca
 *   anterior (a primeira parte do início do quadro), então as fases somam o
 *   trabalho inteiro do quadro; as ETAPAS (dentro da troca de janela e do
 *   preparo, medidas pelo coordenador) somam à parte e não entram no total;
 * - anel dos últimos ~10 s de quadros (fases, etapas e os contadores de
 *   GPU/memória de cada um) → média, p95 e máximo por fase; máximo da sessão;
 * - histograma dos intervalos (sessão e últimos 60 s, anel de 60 baldes de 1 s);
 * - quadros lentos (> `lentoMs` do ritmo, os 40 últimos) com as fases do quadro ANTERIOR
 *   (o trabalho que precede o intervalo longo), em vagas pré-alocadas;
 * - janelas de troca: soma por fase nos quadros de preparo e pós-troca e o
 *   quadro mais lento de cada uma;
 * - série a cada 10 s (30 min, anel fixo);
 * - lote 8: os 10 piores da sessão por intervalo, por trabalho e pela fase
 *   `preparo` (os lentos só guardam os 40 últimos), cada quadro com o job da
 *   montagem de chunk que mais pesou (nome, chunk, ms) e a coleta vista logo
 *   depois; os long animation frames (scripts × navegador) e a abertura — os
 *   quadros atrás da tela de carregamento, que não entram nos máximos.
 *
 * Custo: nada de alocação por quadro (tudo em `Float64Array` pré-alocados) e
 * um relógio por marca. Pura: sem DOM, sem `three`; o relógio vem de fora.
 */

import { QUADROS_POS_TROCA } from './metrica_streaming';
import { percentilOrdenado } from './sim/estatistica';
import { deAcordoComATela } from './sim/potencial';
import { RITMOS, type Ritmo } from './sim/ritmo_quadros';
import { BIOMAS_TERRA } from './sim/mapa/campo';

/** Fases do laço, na ordem em que acontecem (somam o trabalho do quadro). */
export const FASES = [
  /** Métricas do quadro, gestos e o processamento dos toques. */
  'entrada',
  /** Passos fixos do corpo (`corpo.passo`). */
  'corpo',
  /** `atualizarJanela`: a troca de janela (quando há) e a checagem. */
  'janela',
  /** `processarDescarte`: a janela antiga solta em etapas. */
  'descarte',
  /** `processarRefeitos`: chunks refeitos por crateras. */
  'refeitos',
  /** `atualizarPrefetch`: o preparo da janela seguinte (dados + montagem). */
  'preparo',
  /**
   * AC19: o que vive em volta dela — eventos do corpo e frutos, a microfauna
   * e o cenário vivo (antes contava em `agua`, como `agua_eventos`,
   * `agua_micro` e `agua_cenario`).
   */
  'vida',
  /** AC19: bote, ferida, cratera, impactos do tiro e depósitos (antes `agua_acoes`). */
  'acoes',
  /** O rastro, a chuva e o passo da água viva, e as poças. */
  'agua',
  /** `atualizarFogo`. */
  'fogo',
  /** `livePath`: a rota desenhada. */
  'caminho',
  /** Lobo: posição, clipe, mixer e patas. */
  'lobo',
  /** Câmera: foco, mola, giro, oclusão e o sol. */
  'camera',
  /** Relógio, clima, céu, névoa, folhagem e frutos. */
  'ceu',
  /** Superfície (passo e pisada) e o chão. */
  'superficie',
  /** Grama (estação), marcador, overlays e o vento. */
  'vento',
  /** Passagem da grama e pegadas. */
  'pegadas',
  /** Partículas. */
  'particulas',
  /** Nuvens, luz da água, fluidez e neblina. */
  'luz_agua',
  /** Estilo do quadro e as matrizes congeladas. */
  'estilo',
  /** `pipeline.render` (CPU: o envio do desenho). */
  'render',
  /** O que sobra: HUD, painel, ajustes automáticos. */
  'resto',
] as const;

/**
 * Etapas do streaming (dentro de `janela`/`preparo`), as partes de `luz_agua`
 * (`agua_luz`, `agua_fluidez`, `agua_bocas`), as da fase
 * `vida` (AC19: `vida_eventos` … `vida_plantas`) e as da fase `agua` (B52:
 * `agua_passo`, `agua_pocas`); não somam no total.
 */
export const ETAPAS = [
  /** Troca: rebase + troca da janela (inclui a herança). */
  'troca_rebase',
  /** Troca: a herança da área sobreposta (neve, pegadas, água). */
  'troca_heranca',
  'troca_alvos',
  /** Troca: `cena.aplicar` (ou `cena.atualizar` no caminho síncrono). */
  'troca_cena',
  /** Troca: copas das partículas, fogo e URL. */
  'troca_copas',
  /** Caminho síncrono: vegetação + `Mundo` no quadro. */
  'sinc_mundo',
  /** Caminho síncrono: superfície + água no quadro. */
  'sinc_campos',
  /** Preparo (fase dados): `Mundo` da janela seguinte. */
  'prep_mundo',
  'prep_superficie',
  'prep_agua',
  /** Preparo: copas e fogo da janela seguinte. */
  'prep_extras',
  /** Preparo: `cena.preparar` (o plano da montagem). */
  'prep_preparar',
  /** Preparo: um passo da montagem escondida (terreno, flora, grama, mar). */
  'prep_passo',
  /** L7: o chunk do último recurso montado inteiro no quadro (antes contava em `prep_passo`). */
  'prep_ultimo',
  /** B39: dentro de `luz_agua` — a luz da água (uniforms, beira viva, câmera). */
  'agua_luz',
  /** B39: dentro de `luz_agua` — `atualizarFluidez` (correnteza, patas, respingos, anéis, rastro). */
  'agua_fluidez',
  /** B39: dentro de `agua_fluidez` — as bocas do rastro, quando o animal muda de célula de 32. */
  'agua_bocas',
  /** AC19: dentro de `vida` — eventos do corpo, frutos e a batida na árvore. */
  'vida_eventos',
  /** AC19: dentro de `vida` — a microfauna (sim + desenho). */
  'vida_micro',
  /** AC19: dentro de `vida` — o cenário vivo inteiro (sim, plantas e desenho). */
  'vida_cenario',
  /** AC19: dentro de `vida_cenario` — a rasteira e as flores: o chão das plantas novas e o refazer (o pico antigo). */
  'vida_plantas',
  /** B52: dentro de `agua` — o passo da água viva (rastro, chuva, `Agua.passo`). */
  'agua_passo',
  /** B52: dentro de `agua` — as poças (AC19: a obra da malha em pedaços) e a cheia. */
  'agua_pocas',
  /** Fora do quadro: a mensagem do Worker desserializada (antes deste quadro). */
  'msg_worker',
] as const;

export type NomeFase = (typeof FASES)[number];

function indices<T extends readonly string[]>(nomes: T, base: number): { [K in T[number]]: number } {
  const r = {} as Record<string, number>;
  nomes.forEach((n, i) => (r[n] = base + i));
  return r as { [K in T[number]]: number };
}

/** Índice de cada fase (coluna do anel). */
export const F = indices(FASES, 0);
/** Índice de cada etapa (coluna do anel, depois das fases). */
export const E = indices(ETAPAS, FASES.length);

export const N_FASES = FASES.length;
export const N_ETAPAS = ETAPAS.length;
/** Colunas extras de cada quadro (depois das fases e etapas). */
export const X = (() => {
  const b = N_FASES + N_ETAPAS;
  return {
    /** ms de trabalho do quadro (soma das fases). */
    trabalho: b,
    /** Intervalo real até este quadro (ms). */
    intervalo: b + 1,
    /** Chamadas de envio à GPU (bufferData, texImage…). */
    envios: b + 2,
    /** Bytes enviados à GPU. */
    bytes: b + 3,
    /** Programas ligados (`linkProgram`). */
    programas: b + 4,
    /** Buffers de GL criados. */
    buffers: b + 5,
    /** Texturas de GL criadas. */
    texturas: b + 6,
    /**
     * Coletas de lixo GRANDES vistas no intervalo até este quadro (o canário
     * de `FinalizationRegistry` do `main`; as pequenas, do jovem, não contam).
     */
    gc: b + 7,
    /**
     * Lote 8: o job mais lento da montagem de chunk neste quadro (`prep_passo`
     * ou `prep_ultimo`): índice + 1 em `NOMES_JOBS` (0 = nenhum), ms, chunk,
     * se tinha os dados do Worker (1/0), a etapa (índice em `E`) e quantos
     * jobs o quadro rodou.
     */
    picoJob: b + 8,
    picoMs: b + 9,
    picoCx: b + 10,
    picoCz: b + 11,
    picoDados: b + 12,
    picoEtapa: b + 13,
    jobs: b + 14,
  } as const;
})();
/** Colunas por quadro no anel. */
export const COLUNAS = N_FASES + N_ETAPAS + 15;
/**
 * Nomes dos jobs da montagem de um chunk, na ordem de `mundo_chunks`
 * (`criarChunk`; a lista única: o registro é puro e não importa a cena).
 */
export const NOMES_JOBS = ['regiao', 'relevo', 'margem', 'malha', 'casca', 'lamina', 'flora', 'plantio', 'grama', 'medidas', 'cortes', 'subida'] as const;
/** Piores quadros guardados por critério (intervalo, trabalho, preparo). */
export const MAX_PIORES = 10;
/** Coletas a que um objeto sobrevive até ser velho: o V8 o promove na segunda; uma de folga. */
const COLETAS_ATE_VELHO = 3;
/** Jogando, há uma coleta pequena a cada segundo ou menos: neste prazo o objeto já é velho. */
const VELHO_MS = 10_000;
/** Quadros da abertura guardados (atrás da tela de carregamento). */
export const MAX_ABERTURA = 4;
/** Long animation frames guardados (os piores da sessão). */
export const MAX_LOAF = 10;

/** Janela das estatísticas por fase (ms de tempo real). */
export const JANELA_FASES_MS = 10_000;
/** Quadros no anel (10 s a 120 Hz). */
export const CAP_QUADROS = 1200;
/** Quadros lentos guardados. */
export const MAX_LENTOS = 40;
/**
 * Leitura periódica do heap (ms): o `performance.memory` não é lido por
 * quadro (cria um objeto a cada acesso), só a cada 1 s, no quadro lento e na
 * série.
 */
export const CADENCIA_HEAP_MS = 1000;
/**
 * Mudanças de valor do heap entre leituras para tratá-lo como preciso. O
 * Chrome sem `--enable-precise-memory-info` e sem isolamento cross-origin (o
 * celular) devolve faixas guardadas em cache por ~20 min: muda uma ou duas
 * vezes numa sessão; o preciso muda quase a cada leitura.
 */
export const MIN_MUDANCAS_HEAP = 5;
/** Long tasks guardadas para o quadro lento que ainda vai ser aberto. */
export const CAP_LONGTASKS = 64;

/** Faixas do histograma (limite superior, ms; a última é "acima de 100"). */
export const FAIXAS_HIST = [17, 34, 50, 67, 100] as const;
export const N_FAIXAS = FAIXAS_HIST.length + 1;
export const ROTULOS_HIST = ['<=17', '<=34', '<=50', '<=67', '<=100', '>100'] as const;

/** Faixa do histograma de um intervalo (0..5). */
export function faixaDoIntervalo(ms: number): number {
  for (let i = 0; i < FAIXAS_HIST.length; i++) if (ms <= FAIXAS_HIST[i]) return i;
  return FAIXAS_HIST.length;
}

/** Arredonda a `casas` casas decimais (número, não texto). */
export function arred(v: number, casas = 1): number {
  if (!Number.isFinite(v)) return 0;
  const k = 10 ** casas;
  return Math.round(v * k) / k;
}

/** Percentil por posto mais próximo das `n` primeiras de `a` (ordena `a` no lugar). */
export function percentilNoLugar(a: Float64Array, n: number, p: number): number {
  if (n <= 0) return 0;
  return percentilOrdenado(a.subarray(0, n).sort(), p);
}

/**
 * HISTOGRAMA dos intervalos: sessão inteira e os últimos 60 s (anel de 60
 * baldes de 1 s de tempo real; um balde velho é zerado quando volta a ser
 * usado, então a janela anda sem alocar).
 */
export class HistogramaQuadros {
  readonly sessao = new Float64Array(N_FAIXAS);
  private readonly baldes = new Float64Array(60 * N_FAIXAS);
  private readonly segundoDoBalde = new Float64Array(60).fill(-1);

  registrar(ms: number, tMs: number): void {
    const f = faixaDoIntervalo(ms);
    this.sessao[f]++;
    const s = Math.floor(tMs / 1000);
    const slot = ((s % 60) + 60) % 60;
    if (this.segundoDoBalde[slot] !== s) {
      this.segundoDoBalde[slot] = s;
      this.baldes.fill(0, slot * N_FAIXAS, slot * N_FAIXAS + N_FAIXAS);
    }
    this.baldes[slot * N_FAIXAS + f]++;
  }

  /** Contagem por faixa nos últimos 60 s até `tMs` (escreve em `saida`). */
  ultimos60s(tMs: number, saida = new Float64Array(N_FAIXAS)): Float64Array {
    saida.fill(0);
    const agora = Math.floor(tMs / 1000);
    for (let slot = 0; slot < 60; slot++) {
      const s = this.segundoDoBalde[slot];
      if (s < 0 || s <= agora - 60 || s > agora) continue;
      for (let f = 0; f < N_FAIXAS; f++) saida[f] += this.baldes[slot * N_FAIXAS + f];
    }
    return saida;
  }
}

/** `{ faixa: [contagem, %] }` de um histograma (para o relatório). */
export function resumoHistograma(contagens: ArrayLike<number>): Record<string, [number, number]> {
  let total = 0;
  for (let i = 0; i < N_FAIXAS; i++) total += contagens[i];
  const r: Record<string, [number, number]> = {};
  for (let i = 0; i < N_FAIXAS; i++) {
    r[ROTULOS_HIST[i]] = [contagens[i], total ? arred((100 * contagens[i]) / total, 1) : 0];
  }
  return r;
}

/** Soma das fases de uma janela de troca (preparo ou pós-troca). */
export class AcumuladorJanela {
  readonly soma = new Float64Array(N_FASES + N_ETAPAS);
  /** Fases e etapas do quadro de maior trabalho da janela. */
  readonly lento = new Float64Array(N_FASES + N_ETAPAS);
  quadros = 0;
  lentoMs = 0;
  /** Intervalo real até o quadro mais lento (ms). */
  lentoIntervalo = 0;
  envios = 0;
  bytes = 0;
  programas = 0;

  zerar(): void {
    this.soma.fill(0);
    this.lento.fill(0);
    this.quadros = 0;
    this.lentoMs = 0;
    this.lentoIntervalo = 0;
    this.envios = 0;
    this.bytes = 0;
    this.programas = 0;
  }

  /** Soma o quadro `q` (uma linha do anel: fases, etapas e extras). */
  somar(q: Float64Array, off: number): void {
    const n = N_FASES + N_ETAPAS;
    for (let i = 0; i < n; i++) this.soma[i] += q[off + i];
    this.quadros++;
    this.envios += q[off + X.envios];
    this.bytes += q[off + X.bytes];
    this.programas += q[off + X.programas];
    const ms = q[off + X.trabalho];
    if (ms > this.lentoMs) {
      this.lentoMs = ms;
      this.lentoIntervalo = q[off + X.intervalo];
      for (let i = 0; i < n; i++) this.lento[i] = q[off + i];
    }
  }

  /** O resumo para o relatório (aloca: só na troca e no fim da janela). */
  resumo(): Record<string, unknown> {
    return {
      quadros: this.quadros,
      soma: fasesNaoNulas(this.soma, 0, 0.1),
      lento: {
        trabalho_ms: arred(this.lentoMs),
        intervalo_ms: arred(this.lentoIntervalo),
        fases: fasesNaoNulas(this.lento, 0, 0.1),
      },
      gpu_envios: this.envios,
      gpu_kb: arred(this.bytes / 1024, 0),
      programas: this.programas,
    };
  }
}

/** `{ nome: ms }` das fases e etapas de `v` a partir de `off` com valor ≥ `min`. */
export function fasesNaoNulas(v: ArrayLike<number>, off: number, min: number): Record<string, number> {
  const r: Record<string, number> = {};
  for (let i = 0; i < N_FASES; i++) {
    const ms = v[off + i];
    if (ms >= min) r[FASES[i]] = arred(ms);
  }
  for (let i = 0; i < N_ETAPAS; i++) {
    const ms = v[off + N_FASES + i];
    if (ms >= min) r[ETAPAS[i]] = arred(ms);
  }
  return r;
}

/** Uma vaga pré-alocada de quadro lento. */
export interface VagaLenta {
  /** Instante (ms) do quadro que fechou o intervalo longo. */
  t: number;
  ms: number;
  pref: string | null;
  pendente: [number, number] | null;
  desenhando: boolean;
  /** Linha do quadro anterior (o trabalho antes do intervalo). */
  readonly q: Float64Array;
  /** Heap (MB) na leitura anterior ao intervalo e no quadro que o fechou. */
  heapAntes: number;
  heapDepois: number;
  /** Idade (ms) da leitura `heapAntes` quando o quadro lento foi aberto. */
  heapAntesIdade: number;
  /**
   * ms de long task sobrepostos ao intervalo: soma as que já estavam no anel
   * ao abrir a vaga e as que o observer entrega depois (cada uma uma vez só).
   */
  longtask: number;
  /** ms desde a última troca de janela (−1: nenhuma ainda). */
  desdeTroca: number;
  /** Mensagem do Worker desserializada dentro do intervalo (ms). */
  msgWorker: number;
  /** Coletas grandes (canário) dentro do intervalo. */
  gc: number;
}

/** Copia uma vaga de quadro lento noutra (sem alocar). */
export function copiarVaga(de: VagaLenta, para: VagaLenta): void {
  para.t = de.t;
  para.ms = de.ms;
  para.pref = de.pref;
  para.pendente = de.pendente;
  para.desenhando = de.desenhando;
  para.q.set(de.q);
  para.heapAntes = de.heapAntes;
  para.heapDepois = de.heapDepois;
  para.heapAntesIdade = de.heapAntesIdade;
  para.longtask = de.longtask;
  para.desdeTroca = de.desdeTroca;
  para.msgWorker = de.msgWorker;
  para.gc = de.gc;
}

function novoGuardado(): QuadroGuardado {
  return { t: 0, valor: 0, q: new Float64Array(COLUNAS), desdeTroca: -1, gcDepois: 0 };
}

function novoLoaf(): ResumoLoaf {
  return { t: 0, ms: 0, bloqueio_ms: 0, render_em: -1, estilo_em: -1, script: null, scripts_ms: 0 };
}

export function novaVaga(): VagaLenta {
  return {
    t: 0, ms: 0, pref: null, pendente: null, desenhando: false,
    q: new Float64Array(COLUNAS), heapAntes: Number.NaN, heapDepois: Number.NaN, heapAntesIdade: 0,
    longtask: 0, desdeTroca: -1, msgWorker: 0, gc: 0,
  };
}

/** Um quadro guardado pelo próprio trabalho (a linha dele, não a do anterior). */
export interface QuadroGuardado {
  t: number;
  /** O valor pelo qual entrou (trabalho ou fase preparo, ms). */
  valor: number;
  readonly q: Float64Array;
  desdeTroca: number;
  /** Coletas grandes vistas no início do quadro SEGUINTE (o canário roda depois da coleta). */
  gcDepois: number;
}

/**
 * Os `cap` maiores da sessão por um valor, em vagas fixas: a menor sai quando
 * entra uma maior. O teste de entrada é uma comparação com o menor guardado
 * (o caminho comum não faz mais nada).
 */
export class Piores<T extends { t: number }> {
  readonly vagas: T[] = [];
  readonly valores: Float64Array;
  n = 0;
  /** Menor valor guardado (cheio) ou −∞ (com vaga livre). */
  private minimo = Number.NEGATIVE_INFINITY;
  private iMin = 0;
  constructor(readonly cap: number, criar: () => T) {
    this.valores = new Float64Array(cap);
    for (let i = 0; i < cap; i++) this.vagas.push(criar());
  }

  /** A vaga para `valor` (já marcada com ele) ou `null` se não entra. */
  oferecer(valor: number): T | null {
    if (!(valor > this.minimo)) return null;
    let i: number;
    if (this.n < this.cap) i = this.n++;
    else i = this.iMin;
    this.valores[i] = valor;
    if (this.n === this.cap) {
      let m = Number.POSITIVE_INFINITY, im = 0;
      for (let k = 0; k < this.cap; k++) if (this.valores[k] < m) { m = this.valores[k]; im = k; }
      this.minimo = m;
      this.iMin = im;
    }
    return this.vagas[i];
  }

  /** As vagas ocupadas do maior para o menor valor (aloca: só no relatório). */
  ordenadas(): T[] {
    const idx: number[] = [];
    for (let i = 0; i < this.n; i++) idx.push(i);
    idx.sort((a, b) => this.valores[b] - this.valores[a]);
    return idx.map((i) => this.vagas[i]);
  }
}

/** Resumo de um long animation frame (o `PerformanceLongAnimationFrameTiming` do Chrome). */
export interface ResumoLoaf {
  t: number;
  ms: number;
  bloqueio_ms: number;
  /** ms do início até o início da renderização e do estilo/layout (−1: não houve). */
  render_em: number;
  estilo_em: number;
  /** O script mais longo do quadro: quem o chamou, o tipo e ms (null: nenhum). */
  script: { invocador: string; tipo: string; ms: number; funcao: string } | null;
  /** Soma dos scripts (ms): o resto do quadro foi do navegador (estilo, pintura, envio). */
  scripts_ms: number;
}

/** O pico de job de um quadro, para o relatório (`null` sem job). */
export function picoDoQuadro(q: ArrayLike<number>): Record<string, unknown> | null {
  const j = q[X.picoJob];
  if (!j) return null;
  return {
    job: NOMES_JOBS[j - 1] ?? String(j - 1),
    ms: arred(q[X.picoMs]),
    chunk: [q[X.picoCx], q[X.picoCz]],
    dados_worker: q[X.picoDados] === 1,
    etapa: ETAPAS[q[X.picoEtapa] - N_FASES] ?? null,
    jobs_no_quadro: q[X.jobs],
  };
}

/** Anel de valores por coluna (a série de 10 s): sem alocar ao gravar. */
export class AnelSerie {
  private readonly dados: Float64Array;
  private inicio = 0;
  private n = 0;
  constructor(readonly campos: readonly string[], readonly capacidade: number) {
    this.dados = new Float64Array(campos.length * capacidade);
  }

  get quantidade(): number {
    return this.n;
  }

  /** Abre uma linha nova (a mais antiga sai se o anel estiver cheio) e devolve o deslocamento. */
  nova(): number {
    if (this.n === this.capacidade) {
      this.inicio = (this.inicio + 1) % this.capacidade;
      this.n--;
    }
    const linha = (this.inicio + this.n) % this.capacidade;
    this.n++;
    const off = linha * this.campos.length;
    this.dados.fill(0, off, off + this.campos.length);
    return off;
  }

  gravar(off: number, campo: number, v: number): void {
    this.dados[off + campo] = v;
  }

  /** Linhas da mais antiga à mais nova (aloca: só no relatório). */
  linhas(casas: readonly number[] = []): number[][] {
    const r: number[][] = [];
    const c = this.campos.length;
    for (let i = 0; i < this.n; i++) {
      const off = ((this.inicio + i) % this.capacidade) * c;
      const l: number[] = [];
      for (let k = 0; k < c; k++) l.push(arred(this.dados[off + k], casas[k] ?? 0));
      r.push(l);
    }
    return r;
  }
}

/** Campos da série de 10 s (nesta ordem). */
export const CAMPOS_SERIE = [
  't_s', 'fps', 'p95_ms', 'heap_mb', 'geometrias', 'texturas', 'programas',
  'chunks', 'triangulos_k', 'chamadas', 'trocas', 'distancia_u',
  // Médias desde a linha anterior: o trabalho (CPU), a fase `render`, o que passou fora do laço e a
  // GPU (amostrada com o PAINEL DEBUG aberto e no MAPA DE TESTES); o potencial só da CPU e o do pior
  // dos dois lados. Sem amostra da GPU, ela e o último são -1.
  'cpu_ms', 'render_ms', 'fora_ms', 'gpu_ms', 'potencial_cpu_fps', 'potencial_fps',
  // Onde ela está: metros do mundo, índice em `lugares` e o zoom.
  'x', 'z', 'lugar', 'zoom',
] as const;
const CASAS_SERIE = [0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1];
/** O `lugar` de cada linha: o bioma sob ela, ou a MONTANHA (`montanha` é o bioma da serra; `oceano`, a água fixa). */
export const LUGARES_SERIE = ['?', ...BIOMAS_TERRA, 'oceano', 'MONTANHA'] as const;
/** Série a cada 10 s, 30 min. */
export const CADENCIA_SERIE_MS = 10_000;
export const CAP_SERIE = 180;

/** O que o quadro passa ao fechar (os contadores lidos de fora). */
export interface ContadoresQuadro {
  envios: number;
  bytes: number;
  programas: number;
  buffers: number;
  texturas: number;
}

/** Instantâneo para a série (lido pelo `main` a cada 10 s). */
export interface AmostraSerie {
  fps: number;
  p95: number;
  heapMb: number;
  geometrias: number;
  texturas: number;
  programas: number;
  chunks: number;
  triangulos: number;
  chamadas: number;
  x: number;
  z: number;
  /** Índice em `LUGARES_SERIE`. */
  lugar: number;
  zoom: number;
}

export class RegistroDesempenho {
  /** O do LIMITE DE QUADROS em uso. */
  ritmoDoLimite: Ritmo = RITMOS[60];
  private readonly agora: () => number;
  /** Fases e etapas do quadro em andamento. */
  private readonly atual = new Float64Array(COLUNAS);
  private cursor = 0;
  private inicioQuadro = 0;
  private emQuadro = false;
  /** Anel dos quadros fechados. */
  private readonly anel = new Float64Array(CAP_QUADROS * COLUNAS);
  private readonly tempos = new Float64Array(CAP_QUADROS);
  private inicioAnel = 0;
  private nAnel = 0;
  /** Máximo da sessão por fase/etapa e do trabalho. */
  readonly maxSessao = new Float64Array(N_FASES + N_ETAPAS + 1);
  private readonly rascunho = new Float64Array(CAP_QUADROS);
  /** GPU por passe (ns → ms) por quadro completo: anel próprio (chega atrasado). */
  private readonly gpu = new Float64Array(CAP_QUADROS * 4);
  private readonly temposGpu = new Float64Array(CAP_QUADROS);
  private inicioGpu = 0;
  private nGpu = 0;
  readonly maxGpuSessao = new Float64Array(4);
  readonly histograma = new HistogramaQuadros();
  private ignorar = false;
  /** Mensagem do Worker entre quadros (ms), vai para o próximo quadro. */
  private msgPendente = 0;
  /** Coletas grandes desde o início do quadro anterior (vão para o próximo). */
  private gcPendente = 0;
  /** Coletas grandes na sessão. */
  totalGc = 0;
  /** O canário de coleta está ligado (`ligarCanario`). */
  gcSuportado = false;
  /** Guardado aqui de propósito: solto, o registro some na primeira coleta e não avisa nenhuma. */
  private canario: FinalizationRegistry<'novo' | 'velho'> | null = null;
  /** Coletas de memória na sessão, pequenas e grandes. */
  totalColetas = 0;
  /**
   * A página é `crossOriginIsolated` (o Chrome dá então o heap preciso).
   * O GitHub Pages não manda COOP/COEP: no jogo publicado é `false`.
   */
  heapIsolado = false;
  /** Mudanças de valor entre leituras do heap (ver `MIN_MUDANCAS_HEAP`). */
  mudancasHeap = 0;
  /** Última leitura do heap (MB; NaN sem `performance.memory`) e quando. */
  private heapUltimo = Number.NaN;
  private heapUltimoT = Number.NEGATIVE_INFINITY;
  /** Vagas pré-alocadas de quadros lentos. */
  private readonly vagas: VagaLenta[] = [];
  private inicioLentos = 0;
  private nLentos = 0;
  /** Long tasks observadas (início, duração), anel de `CAP_LONGTASKS`. */
  private readonly longas = new Float64Array(CAP_LONGTASKS * 2);
  private nLongas = 0;
  /** Janelas de troca. */
  readonly preparo = new AcumuladorJanela();
  readonly pos = new AcumuladorJanela();
  private posRegistro: Record<string, unknown> | null = null;
  private trocaNoQuadro: Record<string, unknown> | null = null;
  private ultimaTroca = -1;
  /** Série a cada 10 s. */
  readonly serie = new AnelSerie(CAMPOS_SERIE, CAP_SERIE);
  private proximaSerie = CADENCIA_SERIE_MS;
  /** Somas desde a última linha da série. */
  private gpuEmRajada = false;
  private readonly desdeALinha = { quadros: 0, cpu: 0, render: 0, fora: 0, nFora: 0, gpu: 0, nGpu: 0 };
  /** O trabalho do quadro anterior, para o que passou fora do laço. */
  private trabalhoAntes = 0;
  trocas = 0;
  /** RV1: trocas que esperaram na borda (`espera`), o pior tempo e as que ainda caíram no síncrono. */
  esperasBorda = 0;
  esperaMaxMs = 0;
  sincAposEspera = 0;
  distanciaU = 0;
  /** ms em segundo plano e o início da ocultação corrente (−1: visível). */
  segundoPlanoMs = 0;
  private ocultoDesde = -1;
  /** Instante do primeiro quadro do jogo (−1 antes dele). */
  inicioJogo = -1;

  constructor(agora: () => number) {
    this.agora = agora;
    for (let i = 0; i < MAX_LENTOS; i++) this.vagas.push(novaVaga());
  }

  // --- Lote 8: os piores da sessão, a abertura e os long animation frames ---

  /** Os maiores intervalos da sessão (as fases do quadro ANTERIOR, como os lentos). */
  readonly pioresIntervalo = new Piores<VagaLenta>(MAX_PIORES, novaVaga);
  /** Os quadros de maior trabalho da sessão e os de maior fase `preparo` (a linha do próprio quadro). */
  readonly pioresTrabalho = new Piores<QuadroGuardado>(MAX_PIORES, novoGuardado);
  readonly pioresPreparo = new Piores<QuadroGuardado>(MAX_PIORES, novoGuardado);
  /** Vagas que entraram no quadro que acabou de fechar (o canário de coleta chega depois). */
  private gcTrabalho: QuadroGuardado | null = null;
  private gcPreparo: QuadroGuardado | null = null;
  /**
   * Abertura: o jogo ainda atrás da tela de carregamento. Os intervalos não
   * entram no histograma nem nos lentos e os quadros não entram nos máximos
   * nem nos piores; os primeiros `MAX_ABERTURA` ficam em `abertura`.
   */
  emAbertura = false;
  private readonly abertura: Array<QuadroGuardado & { intervaloDepois: number }> = [];
  /** Instantes da abertura (ms; −1: não houve), preenchidos pelo `main`. */
  readonly marcosAbertura = { telaSaiu: -1, desvanecerComecou: -1, esperaGpuMs: -1, quadroDaTela: -1, atrasoRafQ1: -1 };
  /** As primeiras long tasks da sessão (não saem do anel): a abertura as lê. */
  private readonly longasIniciais = new Float64Array(32);
  private nLongasIniciais = 0;
  /** Os piores long animation frames da sessão e os primeiros (a abertura). */
  readonly pioresLoaf = new Piores<ResumoLoaf>(MAX_LOAF, novoLoaf);
  private readonly loafIniciais: ResumoLoaf[] = [];

  /**
   * O job mais lento da montagem de chunk dentro de uma etapa (`prep_passo`
   * ou `prep_ultimo`) deste quadro; fica o maior do quadro.
   */
  picoPreparo(etapa: number, job: number, ms: number, cx: number, cz: number, dados: boolean, jobs: number): void {
    if (!this.emQuadro) return;
    const a = this.atual;
    a[X.jobs] += jobs;
    if (job < 0 || ms <= a[X.picoMs]) return;
    a[X.picoJob] = job + 1;
    a[X.picoMs] = ms;
    a[X.picoCx] = cx;
    a[X.picoCz] = cz;
    a[X.picoDados] = dados ? 1 : 0;
    a[X.picoEtapa] = etapa;
  }

  /** Um long animation frame (> 50 ms) que o navegador entregou. */
  loaf(r: ResumoLoaf): void {
    if (this.loafIniciais.length < MAX_ABERTURA) this.loafIniciais.push({ ...r });
    const v = this.pioresLoaf.oferecer(r.ms);
    if (v) Object.assign(v, r);
  }

  /** O próximo intervalo não entra no histograma nem nos lentos (volta do segundo plano). */
  ignorarProximo(): void {
    this.ignorar = true;
  }

  /** A aba sumiu/voltou: conta o tempo em segundo plano. */
  visibilidade(visivel: boolean, tMs: number): void {
    if (!visivel) {
      if (this.ocultoDesde < 0) this.ocultoDesde = tMs;
    } else if (this.ocultoDesde >= 0) {
      this.segundoPlanoMs += tMs - this.ocultoDesde;
      this.ocultoDesde = -1;
    }
  }

  /**
   * Início do quadro: zera o vetor do quadro e abre o cursor. `intervalo` é o
   * intervalo real até este quadro (ms). Devolve `true` se o intervalo entrou
   * (não foi ignorado).
   */
  iniciarQuadro(t0: number, intervalo: number): boolean {
    this.atual.fill(0);
    this.cursor = t0;
    this.inicioQuadro = t0;
    this.emQuadro = true;
    if (this.inicioJogo < 0) this.inicioJogo = t0;
    this.atual[X.intervalo] = intervalo;
    this.atual[E.msg_worker] = this.msgPendente;
    this.msgPendente = 0;
    this.atual[X.gc] = this.gcPendente;
    // A coleta que caiu dentro do quadro anterior só é vista agora.
    if (this.gcTrabalho) this.gcTrabalho.gcDepois = this.gcPendente;
    if (this.gcPreparo) this.gcPreparo.gcDepois = this.gcPendente;
    this.gcTrabalho = this.gcPreparo = null;
    this.gcPendente = 0;
    const ultAbertura = this.abertura[this.abertura.length - 1];
    if (ultAbertura && ultAbertura.intervaloDepois < 0) ultAbertura.intervaloDepois = intervalo;
    if (this.emAbertura) {
      this.ignorar = false;
      return false;
    }
    if (this.ignorar) {
      this.ignorar = false;
      return false;
    }
    if (!Number.isFinite(intervalo) || intervalo < 0) return false;
    this.histograma.registrar(intervalo, t0);
    this.desdeALinha.fora += Math.max(0, intervalo - this.trabalhoAntes);
    this.desdeALinha.nFora++;
    return true;
  }

  /** O tempo desde a última marca não é de fase nenhuma (a espera de uma amostra da GPU): fica fora do trabalho. */
  saltar(): void {
    this.cursor = this.agora();
  }

  /** Uma amostra do quadro na GPU (ms); `rajada`: o custo medido no MAPA DE TESTES, e não a latência. */
  amostraGpu(ms: number, rajada = false): void {
    if (this.emAbertura) return;
    this.gpuEmRajada = rajada;
    this.desdeALinha.gpu += ms;
    this.desdeALinha.nGpu++;
  }

  /** Fecha a fase `f`: soma o tempo desde a marca anterior. */
  marca(f: number): void {
    if (!this.emQuadro) return;
    const t = this.agora();
    this.atual[f] += t - this.cursor;
    this.cursor = t;
  }

  /** Soma `ms` a uma etapa (medida por quem a executou). */
  etapa(e: number, ms: number): void {
    if (this.emQuadro) this.atual[e] += ms;
  }

  /** A mensagem do Worker chegou fora do quadro. */
  mensagemWorker(ms: number): void {
    this.msgPendente += ms;
  }

  /** Já passou `CADENCIA_HEAP_MS` desde a última leitura do heap? */
  heapDevido(tMs: number): boolean {
    return tMs - this.heapUltimoT >= CADENCIA_HEAP_MS;
  }

  /** Uma leitura do heap (MB; NaN sem `performance.memory`). */
  leituraHeap(tMs: number, mb: number): void {
    this.heapUltimoT = tMs;
    if (!Number.isFinite(mb)) return;
    if (Number.isFinite(this.heapUltimo) && mb !== this.heapUltimo) this.mudancasHeap++;
    this.heapUltimo = mb;
  }

  /**
   * O heap serve para ver coleta (preciso)? Só isolado ou se mudou várias
   * vezes; quantizado (o celular), o relatório omite o par antes/depois.
   */
  get heapPreciso(): boolean {
    return this.heapIsolado || this.mudancasHeap >= MIN_MUDANCAS_HEAP;
  }

  /**
   * Canários de coleta: objetos vazios num `FinalizationRegistry`, que avisa
   * quando a coleta os recolhe (um ou dois objetos por coleta, nada por
   * quadro). O NOVO sai em qualquer coleta, também na pequena, do jovem. O
   * VELHO fica preso até passar por `COLETAS_ATE_VELHO` delas; aí já não é
   * jovem, e só a GRANDE o leva. O V8 mais antigo só avisa das grandes, os
   * dois: ali quem solta o velho é o prazo (`VELHO_MS`). No celular o
   * `performance.memory` é quantizado e quase parado, então é este o sinal de
   * coleta nos quadros lentos. O aviso é uma tarefa à parte: pode chegar
   * depois do quadro seguinte.
   */
  ligarCanario(): void {
    if (this.canario || typeof FinalizationRegistry === 'undefined') return;
    let crescendo: object | null = null, idade = 0, prazo: ReturnType<typeof setTimeout> | undefined;
    const criar = (): void => {
      const este = {};
      crescendo = este;
      idade = 0;
      canario.register(este, 'velho');
      prazo = setTimeout(() => { crescendo = null; }, VELHO_MS);
    };
    const canario = new FinalizationRegistry<'novo' | 'velho'>((qual) => {
      if (qual === 'velho') {
        this.coletaGc();
        clearTimeout(prazo);
        criar();
        return;
      }
      this.totalColetas++;
      if (crescendo && ++idade >= COLETAS_ATE_VELHO) crescendo = null;
      canario.register({}, 'novo');
    });
    canario.register({}, 'novo');
    criar();
    this.canario = canario;
    this.gcSuportado = true;
  }

  /** O canário de coleta foi recolhido: houve uma coleta grande (entre quadros). */
  coletaGc(): void {
    this.gcPendente++;
    this.totalGc++;
  }

  /** O trabalho (ms) do último quadro fechado e a parte dele que mais pesou: o job da montagem de chunk, se passou de metade, ou a fase. */
  maiorTrabalho(): { trabalho_ms: number; maior: string; maior_ms: number } {
    const q = this.atual, pico = picoDoQuadro(q);
    let f = 0;
    for (let i = 1; i < N_FASES; i++) if (q[i] > q[f]) f = i;
    const doJob = pico !== null && q[X.picoMs] * 2 >= q[f];
    return { trabalho_ms: q[X.trabalho], maior: doJob ? `montagem: ${String(pico.job)}` : FASES[f], maior_ms: arred(doJob ? q[X.picoMs] : q[f]) };
  }

  /** Antes do `iniciarQuadro`: as fases e etapas que pesaram no último quadro fechado (ms) e o que veio depois dele, a mensagem do Worker e as coletas grandes. */
  fasesDoQuadro(): Record<string, number> {
    const { msg_worker: _, ...fases } = fasesNaoNulas(this.atual, 0, 0.1);
    return { ...fases, ...(this.msgPendente >= 0.1 ? { msg_worker: arred(this.msgPendente) } : {}), ...(this.gcPendente ? { gc_grande: this.gcPendente } : {}) };
  }

  /** O tempo (ms) nas mensagens do Worker desde o começo do último quadro. */
  get mensagemMs(): number {
    return this.msgPendente;
  }

  /** O que o último quadro fechado mandou à GPU: programas ligados, envios, buffers e texturas novos. */
  enviosDoQuadro(): { programas: number; envios: number; kb: number; buffers: number; texturas: number } {
    const q = this.atual;
    return { programas: q[X.programas], envios: q[X.envios], kb: Math.round(q[X.bytes] / 1024), buffers: q[X.buffers], texturas: q[X.texturas] };
  }

  /** A fase `render` (ms) do último quadro fechado. */
  get renderMs(): number {
    return this.atual[F.render];
  }

  /** Houve uma troca efetiva neste quadro (o registro do shift recebe as janelas). */
  troca(registro: Record<string, unknown>, tMs: number): void {
    this.trocaNoQuadro = registro;
    this.ultimaTroca = tMs;
    this.trocas++;
    const espera = typeof registro.espera === 'number' ? registro.espera : 0;
    // DO1: a espera do salto (TELEPORTE) é atrás da tela, não na borda.
    if (espera > 0 && registro.salto !== true) {
      this.esperasBorda++;
      this.esperaMaxMs = Math.max(this.esperaMaxMs, espera);
    }
    if (registro.sincAposEspera === true) this.sincAposEspera++;
  }

  /** ms desde a última troca (−1 sem nenhuma). */
  desdeTroca(tMs: number): number {
    return this.ultimaTroca < 0 ? -1 : tMs - this.ultimaTroca;
  }

  /**
   * Fecha o quadro: a última fase (`resto`) leva o que sobrou; grava no anel,
   * soma nas janelas de troca. `preparando`: a janela seguinte estava em
   * preparo neste quadro (o mesmo critério do `MedidorStreaming`).
   */
  fecharQuadro(c: ContadoresQuadro, preparando: boolean): void {
    if (!this.emQuadro) return;
    this.marca(F.resto);
    this.emQuadro = false;
    const a = this.atual;
    let trabalho = 0;
    for (let i = 0; i < N_FASES; i++) trabalho += a[i];
    a[X.trabalho] = trabalho;
    this.trabalhoAntes = trabalho;
    if (!this.emAbertura) {
      this.desdeALinha.quadros++;
      this.desdeALinha.cpu += trabalho;
      this.desdeALinha.render += a[F.render];
    }
    a[X.envios] = c.envios;
    a[X.bytes] = c.bytes;
    a[X.programas] = c.programas;
    a[X.buffers] = c.buffers;
    a[X.texturas] = c.texturas;
    // Anel.
    if (this.nAnel === CAP_QUADROS) {
      this.inicioAnel = (this.inicioAnel + 1) % CAP_QUADROS;
      this.nAnel--;
    }
    const linha = (this.inicioAnel + this.nAnel) % CAP_QUADROS;
    this.nAnel++;
    const off = linha * COLUNAS;
    this.anel.set(a, off);
    this.tempos[linha] = this.inicioQuadro;
    if (this.emAbertura) {
      // Atrás da tela de carregamento: fica só na abertura.
      if (this.abertura.length < MAX_ABERTURA) {
        const g = { ...novoGuardado(), intervaloDepois: -1 };
        g.t = this.inicioQuadro;
        g.valor = trabalho;
        g.q.set(a);
        this.abertura.push(g);
      }
    } else {
      for (let i = 0; i < N_FASES + N_ETAPAS; i++) if (a[i] > this.maxSessao[i]) this.maxSessao[i] = a[i];
      if (trabalho > this.maxSessao[N_FASES + N_ETAPAS]) this.maxSessao[N_FASES + N_ETAPAS] = trabalho;
      const vt = trabalho > 0 ? this.pioresTrabalho.oferecer(trabalho) : null;
      if (vt) this.guardar(vt, a);
      this.gcTrabalho = vt;
      const vp = a[F.preparo] > 0 ? this.pioresPreparo.oferecer(a[F.preparo]) : null;
      if (vp) this.guardar(vp, a);
      this.gcPreparo = vp;
    }
    // Janelas de troca: o quadro da troca abre o pós-troca (é o 1º dos 30).
    const troca = this.trocaNoQuadro;
    if (troca) {
      this.trocaNoQuadro = null;
      if (this.posRegistro) this.posRegistro.fases_pos = this.pos.resumo();
      troca.fases_preparo = this.preparo.resumo();
      this.preparo.zerar();
      this.pos.zerar();
      this.posRegistro = troca;
    }
    if (this.posRegistro) {
      this.pos.somar(this.anel, off);
      if (this.pos.quadros >= QUADROS_POS_TROCA) {
        this.posRegistro.fases_pos = this.pos.resumo();
        this.posRegistro = null;
        this.pos.zerar();
      }
    }
    if (preparando) this.preparo.somar(this.anel, off);
  }

  private guardar(v: QuadroGuardado, a: Float64Array): void {
    v.t = this.inicioQuadro;
    v.q.set(a);
    v.desdeTroca = this.desdeTroca(this.inicioQuadro);
    v.gcDepois = 0;
  }

  /** Deslocamento da linha mais nova do anel (−1 vazio). */
  private ultimaLinha(): number {
    if (this.nAnel === 0) return -1;
    return ((this.inicioAnel + this.nAnel - 1) % CAP_QUADROS) * COLUNAS;
  }

  /**
   * Um intervalo longo (chamado no início do quadro que o fecha, depois do
   * `iniciarQuadro`): guarda numa vaga as fases do quadro anterior. `heapMb`
   * é o heap lido agora (NaN sem); o "antes" é a leitura anterior.
   */
  quadroLento(
    tMs: number, ms: number, pref: string | null, pendente: [number, number] | null, desenhando: boolean,
    heapMb = Number.NaN,
  ): void {
    if (this.nLentos === MAX_LENTOS) {
      this.inicioLentos = (this.inicioLentos + 1) % MAX_LENTOS;
      this.nLentos--;
    }
    const v = this.vagas[(this.inicioLentos + this.nLentos) % MAX_LENTOS];
    this.nLentos++;
    v.t = tMs;
    v.ms = ms;
    v.pref = pref;
    v.pendente = pendente;
    v.desenhando = desenhando;
    const off = this.ultimaLinha();
    if (off >= 0) v.q.set(this.anel.subarray(off, off + COLUNAS));
    else v.q.fill(0);
    v.heapAntes = this.heapUltimo;
    v.heapAntesIdade = tMs - this.heapUltimoT;
    this.leituraHeap(tMs, heapMb);
    v.heapDepois = heapMb;
    // As long tasks já entregues; as que chegarem depois somam em `longtask()`.
    v.longtask = this.longtaskEm(tMs - ms, tMs);
    v.desdeTroca = this.desdeTroca(tMs);
    v.msgWorker = this.atual[E.msg_worker];
    v.gc = this.atual[X.gc];
    const p = this.pioresIntervalo.oferecer(ms);
    if (p) copiarVaga(v, p);
  }

  /**
   * Uma long task observada (início e duração em ms). Entra no anel (para o
   * quadro lento que ainda vai ser aberto) e soma, na hora, a sobreposição
   * com cada vaga já aberta: o anel pode transbordar antes do relatório sem
   * que um quadro lento antigo perca as suas.
   */
  longtask(inicio: number, duracao: number): void {
    const i = this.nLongas % CAP_LONGTASKS;
    this.longas[i * 2] = inicio;
    this.longas[i * 2 + 1] = duracao;
    this.nLongas++;
    const fimTarefa = inicio + duracao;
    for (let k = 0; k < this.nLentos; k++) {
      const v = this.vagas[(this.inicioLentos + k) % MAX_LENTOS];
      const ini = Math.max(inicio, v.t - v.ms), fim = Math.min(fimTarefa, v.t);
      if (fim > ini) v.longtask += fim - ini;
    }
    const piores = this.pioresIntervalo;
    for (let k = 0; k < piores.n; k++) {
      const v = piores.vagas[k];
      const ini = Math.max(inicio, v.t - v.ms), fim = Math.min(fimTarefa, v.t);
      if (fim > ini) v.longtask += fim - ini;
    }
    if (this.nLongasIniciais < this.longasIniciais.length / 2) {
      this.longasIniciais[this.nLongasIniciais * 2] = inicio;
      this.longasIniciais[this.nLongasIniciais * 2 + 1] = duracao;
      this.nLongasIniciais++;
    }
  }

  /** ms de long task que se sobrepõem a [t0, t1] (das `CAP_LONGTASKS` últimas no anel). */
  longtaskEm(t0: number, t1: number): number {
    let soma = 0;
    const n = Math.min(this.nLongas, CAP_LONGTASKS);
    for (let i = 0; i < n; i++) {
      const a = this.longas[i * 2], d = this.longas[i * 2 + 1];
      const ini = Math.max(a, t0), fim = Math.min(a + d, t1);
      // Só a parte dentro do intervalo (a duração inteira passava do próprio intervalo).
      if (fim > ini) soma += fim - ini;
    }
    return soma;
  }

  /** Um quadro de GPU completo (ms por passe: sombra, cena, meio, final). */
  quadroGpu(tMs: number, sombra: number, cena: number, meio: number, final: number): void {
    if (this.nGpu === CAP_QUADROS) {
      this.inicioGpu = (this.inicioGpu + 1) % CAP_QUADROS;
      this.nGpu--;
    }
    const l = (this.inicioGpu + this.nGpu) % CAP_QUADROS;
    this.nGpu++;
    this.temposGpu[l] = tMs;
    const g = this.gpu;
    g[l * 4] = sombra;
    g[l * 4 + 1] = cena;
    g[l * 4 + 2] = meio;
    g[l * 4 + 3] = final;
    for (let k = 0; k < 4; k++) if (g[l * 4 + k] > this.maxGpuSessao[k]) this.maxGpuSessao[k] = g[l * 4 + k];
  }

  /** Média de uma coluna nos últimos 10 s (sem alocar: serve ao painel). */
  media(col: number, tMs: number): number {
    let soma = 0, n = 0;
    for (let i = 0; i < this.nAnel; i++) {
      const l = (this.inicioAnel + i) % CAP_QUADROS;
      if (this.tempos[l] < tMs - JANELA_FASES_MS) continue;
      soma += this.anel[l * COLUNAS + col];
      n++;
    }
    return n ? soma / n : 0;
  }

  /** As `n` fases mais caras (média dos últimos 10 s), para o painel. */
  maisCaras(tMs: number, n: number): Array<[NomeFase, number]> {
    const r: Array<[NomeFase, number]> = [];
    for (let i = 0; i < N_FASES; i++) r.push([FASES[i], this.media(i, tMs)]);
    r.sort((a, b) => b[1] - a[1]);
    return r.slice(0, n);
  }

  /** [média, p95, máximo] de uma coluna nos últimos 10 s. */
  estatistica(col: number, tMs: number): [number, number, number] {
    let n = 0, soma = 0, max = 0;
    for (let i = 0; i < this.nAnel; i++) {
      const l = (this.inicioAnel + i) % CAP_QUADROS;
      if (this.tempos[l] < tMs - JANELA_FASES_MS) continue;
      const v = this.anel[l * COLUNAS + col];
      this.rascunho[n++] = v;
      soma += v;
      if (v > max) max = v;
    }
    if (!n) return [0, 0, 0];
    return [soma / n, percentilNoLugar(this.rascunho, n, 95), max];
  }

  /** Quadros no anel dentro dos últimos 10 s. */
  quadrosNaJanela(tMs: number): number {
    let n = 0;
    for (let i = 0; i < this.nAnel; i++) if (this.tempos[(this.inicioAnel + i) % CAP_QUADROS] >= tMs - JANELA_FASES_MS) n++;
    return n;
  }

  /**
   * Lote 12: o ritmo dos quadros do jogo numa janela curta (`janelaMs`, padrão
   * 3 s): média, percentis e quantos intervalos (ms entre carimbos do rAF). Mostra
   * o tremor do compositor; os que o LIMITE DE QUADROS pula não entram.
   */
  ritmo(tMs: number, janelaMs = 3000): Record<string, number> {
    let n = 0, soma = 0;
    for (let i = 0; i < this.nAnel; i++) {
      const l = (this.inicioAnel + i) % CAP_QUADROS;
      if (this.tempos[l] < tMs - janelaMs) continue;
      const v = this.anel[l * COLUNAS + X.intervalo];
      this.rascunho[n++] = v;
      soma += v;
    }
    if (!n) return { janela_ms: janelaMs, n: 0 };
    const ordenados = this.rascunho.subarray(0, n).sort();
    return {
      janela_ms: janelaMs,
      n,
      media: arred(soma / n, 2),
      p5: arred(percentilOrdenado(ordenados, 5), 2),
      p50: arred(percentilOrdenado(ordenados, 50), 2),
      p95: arred(percentilOrdenado(ordenados, 95), 2),
      p99: arred(percentilOrdenado(ordenados, 99), 2),
      max: arred(this.rascunho[n - 1], 2),
    };
  }

  /** Mediana e p5 dos intervalos no anel (o vsync estimado). */
  intervalos(tMs: number): { mediana: number; p5: number } {
    let n = 0;
    for (let i = 0; i < this.nAnel; i++) {
      const l = (this.inicioAnel + i) % CAP_QUADROS;
      if (this.tempos[l] < tMs - JANELA_FASES_MS) continue;
      this.rascunho[n++] = this.anel[l * COLUNAS + X.intervalo];
    }
    if (!n) return { mediana: 0, p5: 0 };
    const p5 = percentilNoLugar(this.rascunho, n, 5);
    // `percentilNoLugar` já deixou ordenado.
    return { mediana: this.rascunho[Math.floor((n - 1) / 2)], p5 };
  }

  /** Fases: `{nome: [média, p95, máx 10 s, máx sessão]}` (relatório). */
  resumoFases(tMs: number): Record<string, unknown> {
    const fases: Record<string, number[]> = {};
    const etapas: Record<string, number[]> = {};
    const linha = (col: number): number[] => {
      const [m, p, x] = this.estatistica(col, tMs);
      return [arred(m, 2), arred(p, 1), arred(x, 1), arred(this.maxSessao[col], 1)];
    };
    for (let i = 0; i < N_FASES; i++) fases[FASES[i]] = linha(i);
    for (let i = 0; i < N_ETAPAS; i++) {
      const col = N_FASES + i;
      if (this.maxSessao[col] > 0) etapas[ETAPAS[i]] = linha(col);
    }
    const [tm, tp, tx] = this.estatistica(X.trabalho, tMs);
    return {
      colunas: ['media', 'p95', 'max_10s', 'max_sessao'],
      quadros: this.quadrosNaJanela(tMs),
      trabalho: [arred(tm, 2), arred(tp, 1), arred(tx, 1), arred(this.maxSessao[N_FASES + N_ETAPAS], 1)],
      fases,
      etapas_streaming: etapas,
    };
  }

  /** GPU por passe: `{passe: [média, p95, máx 10 s, máx sessão]}` ou null sem medidas. */
  resumoGpu(tMs: number): Record<string, unknown> | null {
    if (!this.nGpu) return null;
    const r: Record<string, number[]> = {};
    const nomes = ['sombra', 'cena', 'meio', 'final'];
    let quadros = 0;
    for (let k = 0; k < 4; k++) {
      let n = 0, soma = 0, max = 0;
      for (let i = 0; i < this.nGpu; i++) {
        const l = (this.inicioGpu + i) % CAP_QUADROS;
        if (this.temposGpu[l] < tMs - JANELA_FASES_MS) continue;
        const v = this.gpu[l * 4 + k];
        this.rascunho[n++] = v;
        soma += v;
        if (v > max) max = v;
      }
      quadros = n;
      r[nomes[k]] = n
        ? [arred(soma / n, 2), arred(percentilNoLugar(this.rascunho, n, 95), 1), arred(max, 1), arred(this.maxGpuSessao[k], 1)]
        : [0, 0, 0, arred(this.maxGpuSessao[k], 1)];
    }
    return { colunas: ['media', 'p95', 'max_10s', 'max_sessao'], quadros, ...r };
  }

  /** Quadros lentos do mais antigo ao mais novo (relatório). */
  lentos(longtaskSuportada: boolean): Array<Record<string, unknown>> {
    const r: Array<Record<string, unknown>> = [];
    for (let i = 0; i < this.nLentos; i++) r.push(this.entradaLenta(this.vagas[(this.inicioLentos + i) % MAX_LENTOS], longtaskSuportada));
    return r;
  }

  /** Um quadro lento no formato do relatório (aloca: só no relatório). */
  private entradaLenta(v: VagaLenta, longtaskSuportada: boolean): Record<string, unknown> {
    const q = v.q;
    const trabalho = q[X.trabalho];
    // Heap quantizado (celular): o par seria sempre igual e enganaria.
    const heapOk = this.heapPreciso && Number.isFinite(v.heapAntes) && Number.isFinite(v.heapDepois);
    const pico = picoDoQuadro(q);
    return {
      t: Math.round(v.t),
      ms: arred(v.ms),
      pref: v.pref,
      pendente: v.pendente,
      desenhando: v.desenhando,
      // O trabalho do quadro anterior (o que precede o intervalo) e o resto
      // do intervalo fora do laço (GPU, compositor, coleta, outras tarefas).
      trabalho_ms: arred(trabalho),
      fora_ms: arred(Math.max(0, v.ms - trabalho)),
      fases: fasesNaoNulas(q, 0, 0.1),
      ...(pico ? { pico_job: pico } : {}),
      ...(v.msgWorker > 0 ? { msg_worker_ms: arred(v.msgWorker) } : {}),
      gpu_envios: q[X.envios],
      gpu_kb: arred(q[X.bytes] / 1024, 0),
      programas: q[X.programas],
      buffers_novos: q[X.buffers],
      texturas_novas: q[X.texturas],
      heap_mb: heapOk ? [arred(v.heapAntes), arred(v.heapDepois)] : null,
      ...(heapOk ? { heap_antes_ms: Math.round(v.heapAntesIdade) } : {}),
      gc_grande: this.gcSuportado ? v.gc : null,
      longtask_ms: longtaskSuportada ? arred(v.longtask) : null,
      desde_troca_ms: v.desdeTroca < 0 ? null : Math.round(v.desdeTroca),
    };
  }

  /** Um quadro guardado pelo próprio trabalho, no formato do relatório. */
  private entradaGuardada(g: QuadroGuardado): Record<string, unknown> {
    const q = g.q;
    const pico = picoDoQuadro(q);
    return {
      t: Math.round(g.t),
      trabalho_ms: arred(q[X.trabalho]),
      intervalo_ms: arred(q[X.intervalo]),
      fases: fasesNaoNulas(q, 0, 0.1),
      ...(pico ? { pico_job: pico } : {}),
      gpu_envios: q[X.envios],
      buffers_novos: q[X.buffers],
      // Coleta grande vista antes deste quadro e logo depois dele (o canário roda depois da coleta).
      gc_grande: this.gcSuportado ? [q[X.gc], g.gcDepois] : null,
      desde_troca_ms: g.desdeTroca < 0 ? null : Math.round(g.desdeTroca),
    };
  }

  /**
   * Lote 8: os piores da sessão — por intervalo (como os lentos: as fases do
   * quadro anterior), por trabalho e pela fase `preparo` (a linha do próprio
   * quadro, com o job da montagem que mais pesou).
   */
  piores(longtaskSuportada: boolean): Record<string, unknown> {
    return {
      por_intervalo: this.pioresIntervalo.ordenadas().map((v) => this.entradaLenta(v, longtaskSuportada)),
      por_trabalho: this.pioresTrabalho.ordenadas().map((g) => this.entradaGuardada(g)),
      por_preparo: this.pioresPreparo.ordenadas().map((g) => this.entradaGuardada(g)),
      long_animation_frames: this.pioresLoaf.ordenadas().map((l) => ({ ...l, t: Math.round(l.t), ms: arred(l.ms) })),
    };
  }

  /**
   * Lote 8: os quadros atrás da tela de carregamento (o intervalo de cada um,
   * o trabalho, as long tasks sobrepostas) e os marcos: quando a tela saiu,
   * quando o desvanecer começou de fato e a espera da GPU pelo 1º quadro.
   */
  resumoAbertura(): Record<string, unknown> {
    const m = this.marcosAbertura;
    const quadros = this.abertura.map((g, i) => {
      const q = g.q;
      // O intervalo DEPOIS do quadro (até o seguinte começar): é nele que a
      // trava da abertura aparecia (o trabalho do 1º quadro e ~1 s fora do laço).
      const depois = g.intervaloDepois;
      const fimIntervalo = g.t + Math.max(0, depois);
      let longa = 0;
      for (let k = 0; k < this.nLongasIniciais; k++) {
        const a = this.longasIniciais[k * 2], d = this.longasIniciais[k * 2 + 1];
        const fim = Math.min(a + d, fimIntervalo), comeco = Math.max(a, g.t);
        if (fim > comeco) longa += fim - comeco;
      }
      return {
        quadro: i + 1,
        t: Math.round(g.t),
        trabalho_ms: arred(q[X.trabalho]),
        intervalo_depois_ms: depois < 0 ? null : arred(depois),
        fora_ms: depois < 0 ? null : arred(Math.max(0, depois - q[X.trabalho])),
        fases: fasesNaoNulas(q, 0, 0.5),
        longtask_no_intervalo_ms: arred(longa),
        buffers_novos: q[X.buffers],
        texturas_novas: q[X.texturas],
        programas: q[X.programas],
      };
    });
    return {
      tela_saiu_no_quadro: m.quadroDaTela < 0 ? null : m.quadroDaTela,
      tela_saiu_t: m.telaSaiu < 0 ? null : Math.round(m.telaSaiu),
      desvanecer_comecou_t: m.desvanecerComecou < 0 ? null : Math.round(m.desvanecerComecou),
      espera_gpu_q1_ms: m.esperaGpuMs < 0 ? null : arred(m.esperaGpuMs),
      // O carimbo do rAF do 1º quadro é o do quadro agendado DURANTE a última
      // tarefa do boot: o intervalo seguinte (now₂ − now₁) soma esse atraso, que
      // é o fim do boot (desenho de aquecimento e leitura de pixel), não trava.
      atraso_raf_q1_ms: m.atrasoRafQ1 < 0 ? null : arred(m.atrasoRafQ1),
      quadros,
      long_animation_frames: this.loafIniciais.map((l) => ({ ...l, t: Math.round(l.t), ms: arred(l.ms) })),
    };
  }

  /** Já é hora da próxima linha da série? (quem chama só lê os números então). */
  serieDevida(tMs: number): boolean {
    return tMs >= this.proximaSerie;
  }

  /** Grava uma linha da série se passou a cadência. Devolve `true` se gravou. */
  amostrarSerie(tMs: number, a: AmostraSerie): boolean {
    if (tMs < this.proximaSerie) return false;
    this.proximaSerie = tMs + CADENCIA_SERIE_MS;
    const s = this.serie;
    const off = s.nova();
    s.gravar(off, 0, tMs / 1000);
    s.gravar(off, 1, a.fps);
    s.gravar(off, 2, a.p95);
    s.gravar(off, 3, a.heapMb);
    this.leituraHeap(tMs, a.heapMb);
    s.gravar(off, 4, a.geometrias);
    s.gravar(off, 5, a.texturas);
    s.gravar(off, 6, a.programas);
    s.gravar(off, 7, a.chunks);
    s.gravar(off, 8, a.triangulos / 1000);
    s.gravar(off, 9, a.chamadas);
    s.gravar(off, 10, this.trocas);
    s.gravar(off, 11, this.distanciaU);
    const m = this.desdeALinha, n = Math.max(1, m.quadros), cpu = m.cpu / n, gpu = m.nGpu ? m.gpu / m.nGpu : -1;
    s.gravar(off, 12, cpu);
    s.gravar(off, 13, m.render / n);
    s.gravar(off, 14, m.fora / Math.max(1, m.nFora));
    s.gravar(off, 15, gpu);
    s.gravar(off, 16, m.quadros ? 1000 / Math.max(cpu, 1e-3) : 0);
    // Fora do MAPA DE TESTES a GPU é latência: o potencial nunca contradiz o FPS da linha. Na rajada, é ela que derruba o FPS.
    s.gravar(off, 17, m.quadros && m.nGpu ? deAcordoComATela(1000 / Math.max(cpu, gpu, 1e-3), a.fps > 0 && !this.gpuEmRajada ? { media_ms: 1000 / a.fps, p95_ms: a.p95 } : null, this.ritmoDoLimite).fps : -1);
    s.gravar(off, 18, a.x);
    s.gravar(off, 19, a.z);
    s.gravar(off, 20, a.lugar);
    s.gravar(off, 21, a.zoom);
    m.quadros = m.cpu = m.render = m.fora = m.nFora = m.gpu = m.nGpu = 0;
    return true;
  }

  /** A série para o relatório. */
  resumoSerie(): { campos: readonly string[]; lugares: readonly string[]; linhas: number[][] } {
    return { campos: CAMPOS_SERIE, lugares: LUGARES_SERIE, linhas: this.serie.linhas(CASAS_SERIE) };
  }

  /** A sessão (segundos, segundo plano, distância, trocas). */
  resumoSessao(tMs: number): Record<string, unknown> {
    const oculto = this.segundoPlanoMs + (this.ocultoDesde >= 0 ? tMs - this.ocultoDesde : 0);
    const jogo = this.inicioJogo < 0 ? 0 : tMs - this.inicioJogo;
    const ativoMin = Math.max(1e-6, (jogo - oculto) / 60_000);
    return {
      segundos: Math.round(tMs / 1000),
      jogo_s: Math.round(jogo / 1000),
      segundo_plano_s: Math.round(oculto / 1000),
      distancia_u: arred(this.distanciaU, 0),
      trocas: this.trocas,
      trocas_por_min: jogo > 0 ? arred(this.trocas / ativoMin, 1) : 0,
      esperas_borda: this.esperasBorda,
      espera_max_ms: this.esperaMaxMs,
      sinc_apos_espera: this.sincAposEspera,
      coletas_grandes: this.gcSuportado ? this.totalGc : null,
    };
  }
}

/**
 * JSON com 2 espaços, mas listas e objetos SEM aninhamento numa linha só
 * (as fases, a série, o histograma): o registro fica legível e cabe em
 * ~150 KB. Só junta espaços entre linhas — nunca dentro de texto (JSON não
 * tem quebra de linha crua dentro de string), então o resultado é o mesmo
 * valor.
 */
export function jsonCompacto(valor: unknown): string {
  return JSON.stringify(valor, null, 2)
    .replace(/\[\s*\n\s*([^\[\]{}]*?)\s*\n\s*\]/g, (_m, dentro: string) => `[${dentro.replace(/,\s*\n\s*/g, ', ')}]`)
    .replace(/\{\s*\n\s*([^\[\]{}]*?)\s*\n\s*\}/g, (_m, dentro: string) => `{ ${dentro.replace(/,\s*\n\s*/g, ', ')} }`);
}

/*
 * CAPACIDADES (lote 12). Colhidas uma vez por sessão, fora do laço do quadro,
 * para o GRAVAR DADOS / COPIAR REGISTRO: o que a GPU e o navegador do
 * aparelho oferecem. Nada aqui pede permissão ao usuário nem cria contexto:
 * o WebGL é o do jogo e o WebGPU só pede o adaptador (sem `requestDevice`).
 */

/** Os limites do WebGL2 que pesam nas decisões de desenho (nome → enum). */
export const LIMITES_WEBGL = [
  'MAX_TEXTURE_SIZE', 'MAX_RENDERBUFFER_SIZE', 'MAX_SAMPLES', 'MAX_VIEWPORT_DIMS', 'MAX_DRAW_BUFFERS',
  'MAX_COLOR_ATTACHMENTS', 'MAX_3D_TEXTURE_SIZE', 'MAX_ARRAY_TEXTURE_LAYERS', 'MAX_TEXTURE_IMAGE_UNITS',
  'MAX_VERTEX_TEXTURE_IMAGE_UNITS', 'MAX_COMBINED_TEXTURE_IMAGE_UNITS', 'MAX_VERTEX_ATTRIBS',
  'MAX_VERTEX_UNIFORM_VECTORS', 'MAX_FRAGMENT_UNIFORM_VECTORS', 'MAX_VARYING_VECTORS', 'MAX_UNIFORM_BLOCK_SIZE',
  'MAX_UNIFORM_BUFFER_BINDINGS', 'MAX_ELEMENT_INDEX', 'MAX_TEXTURE_LOD_BIAS', 'ALIASED_POINT_SIZE_RANGE',
] as const;

/** Os limites do adaptador WebGPU guardados (os de compute, textura e buffer). */
export const LIMITES_WEBGPU = [
  'maxTextureDimension2D', 'maxBufferSize', 'maxStorageBufferBindingSize', 'maxStorageBuffersPerShaderStage',
  'maxComputeInvocationsPerWorkgroup', 'maxComputeWorkgroupStorageSize', 'maxColorAttachments',
  'maxSampledTexturesPerShaderStage', 'maxVertexBuffers', 'maxBindGroups',
] as const;

/** Um valor do `getParameter` em JSON (listas tipadas viram listas). */
function valorGl(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<number>);
  return v;
}

/** A precisão do float no fragmento e no vértice (`[rangeMin, rangeMax, precision]`). */
function precisao(gl: WebGL2RenderingContext, sombreador: number, tipo: number): number[] | null {
  const f = gl.getShaderPrecisionFormat(sombreador, tipo);
  return f ? [f.rangeMin, f.rangeMax, f.precision] : null;
}

/**
 * A parte WebGL das capacidades: renderer e fabricante sem máscara (se a
 * extensão de depuração existir), extensões, limites, precisões, atributos do
 * contexto e os formatos comprimidos.
 */
export function capacidadesWebgl(gl: WebGL2RenderingContext): Record<string, unknown> {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number; UNMASKED_VENDOR_WEBGL: number } | null;
  const limites: Record<string, unknown> = {};
  const g = gl as unknown as Record<string, number>;
  for (const nome of LIMITES_WEBGL) if (typeof g[nome] === 'number') limites[nome] = valorGl(gl.getParameter(g[nome]));
  const comprimidos = gl.getParameter(gl.COMPRESSED_TEXTURE_FORMATS) as ArrayLike<number> | null;
  return {
    renderer: String(gl.getParameter(gl.RENDERER) ?? ''),
    vendor: String(gl.getParameter(gl.VENDOR) ?? ''),
    renderer_sem_mascara: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : null,
    vendor_sem_mascara: dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) ?? '') : null,
    versao: String(gl.getParameter(gl.VERSION) ?? ''),
    glsl: String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) ?? ''),
    extensoes: gl.getSupportedExtensions() ?? [],
    limites,
    precisao: {
      frag_highp: precisao(gl, gl.FRAGMENT_SHADER, gl.HIGH_FLOAT),
      frag_mediump: precisao(gl, gl.FRAGMENT_SHADER, gl.MEDIUM_FLOAT),
      vert_highp: precisao(gl, gl.VERTEX_SHADER, gl.HIGH_FLOAT),
    },
    atributos: gl.getContextAttributes(),
    formatos_comprimidos: comprimidos ? comprimidos.length : 0,
  };
}

/** O adaptador WebGPU, se existir: info, recursos e limites (sem criar device). `null`: sem `navigator.gpu` ou sem adaptador. */
export async function capacidadesWebgpu(nav: { gpu?: unknown } = navigator as unknown as { gpu?: unknown }): Promise<Record<string, unknown> | null> {
  const gpu = nav.gpu as { requestAdapter?: () => Promise<unknown> } | undefined;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return null;
  try {
    const ad = (await gpu.requestAdapter()) as {
      info?: Record<string, unknown>;
      features?: Iterable<string>;
      limits?: Record<string, number>;
      isFallbackAdapter?: boolean;
    } | null;
    if (!ad) return { adaptador: null };
    const info = ad.info ?? {};
    const limites: Record<string, number> = {};
    for (const k of LIMITES_WEBGPU) if (ad.limits && typeof ad.limits[k] === 'number') limites[k] = ad.limits[k];
    return {
      adaptador: {
        vendor: info.vendor ?? null,
        architecture: info.architecture ?? null,
        device: info.device ?? null,
        description: info.description ?? null,
        fallback: ad.isFallbackAdapter ?? (info as { isFallbackAdapter?: boolean }).isFallbackAdapter ?? null,
      },
      recursos: ad.features ? [...ad.features].sort() : [],
      limites,
    };
  } catch (e) {
    return { erro: String((e as Error)?.message ?? e).slice(0, 120) };
  }
}
