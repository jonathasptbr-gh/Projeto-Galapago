/**
 * TESTE DE GPU (2026-12-15) — a lógica pura: sequência, fases, restauração e
 * cálculo. Sem DOM, `three` nem GL: quem desenha é `teste_gpu_jogo.ts`.
 *
 * O teste desliga uma etapa do desenho por vez e mede quanto o quadro fica mais
 * barato. Como a vsync quantiza o fps (60/30), o número medido é o do ESPERAR
 * GPU: do início do `pipeline.render` até a leitura de 1 pixel voltar, com a
 * GPU vazia antes (o quadro anterior também terminou numa leitura), dividido
 * pelos desenhos seguidos do quadro (`rajada`). Isso é o envio (CPU) mais o
 * desenho inteiro na GPU, sem o teto da tela; o valor absoluto ainda traz a
 * espera fixa, que na diferença entre referência e etapa se cancela.
 *
 * Sequência: referência, metade das etapas, referência, a outra metade,
 * referência. A diferença de cada etapa é contra a referência interpolada
 * entre as duas que a cercam (aquecimento ou estrangulamento térmico no meio do
 * teste não vira custo de etapa); a deriva entre a primeira e a última sai no
 * resultado. Cada item aquece (descarta) e depois mede; a mediana vale.
 *
 * AC17: o aquecimento só fecha com os programas da etapa PRONTOS — o jogo diz
 * em `registrar`, depois de cada quadro, se todo programa da cena terminou de
 * compilar (KHR_parallel_shader_compile; sem a extensão a compilação para o
 * próprio quadro e ele já sai pronto). Os quadros de aquecimento contam só
 * depois disso; um programa que não fica pronto em `prontoMaxMs` segue para a
 * medição com o aviso nos erros. No 1º TESTE DE GPU da 0.1.169 quatro etapas
 * da água mediram a água inteira (o programa variante ainda compilava).
 *
 * Restauração: `aplicar()` de cada etapa devolve o seu desfazer, guardado até a
 * etapa sair. `interromper` (app em segundo plano, painel fechado, erro,
 * contexto perdido, botão) e o fim normal passam pelo mesmo `restaurar`, que
 * desfaz o que estiver aplicado e roda o `aoRestaurar` geral, cada um num
 * try/catch: um desfazer que falha não impede os outros.
 */

import { percentilOrdenado } from './sim/estatistica';
import { naoConclui } from './sim/mapa_testes';

/** Uma etapa do desenho que dá para desligar ou reduzir por alguns segundos. */
export interface EtapaGpu {
  id: string;
  /** Nome curto na tabela ("sombra do sol"). */
  rotulo: string;
  /** Liga a mudança; devolve como desfazê-la (exatamente o estado de antes). */
  aplicar(): () => void;
  /** Chamado a cada quadro medido desta etapa, antes do desenho (uniforms refeitos pelo quadro). */
  porQuadro?(): void;
  /**
   * A sombra fica GUARDADA (P1) nesta etapa. Nas outras o mapa é redesenhado
   * todo quadro, como explorando (o caso que pesa no aparelho).
   */
  sombraGuardada?: boolean;
  /**
   * AC2: nos quadros desta etapa E das referências dela, a câmera e a sombra
   * andam um passo fixo (ida e volta), sem o redesenho forçado: mede o caso
   * andando, que o mapa guardado parado não cobre.
   */
  andando?: boolean;
  /** Um desenho custa mais que o seguinte: os quadros desta etapa, e nos blocos os das referências dela, desenham um número par de vezes. */
  alternada?: boolean;
  /** A etapa é uma troca de resolução (custo por pixel), não um corte. */
  resolucao?: boolean;
}

export type EstadoTeste = 'parado' | 'esperando' | 'medindo' | 'fim' | 'interrompido';

export interface OpcoesTesteGpu {
  /** Aquecimento de cada item: os dois mínimos valem (tempo E quadros). */
  aquecerMs: number;
  aquecerQuadros: number;
  /** Medição de cada item: os dois mínimos valem. */
  medirMs: number;
  medirQuadros: number;
  /** Espera máxima pela cena parada (streaming, lobo) antes de começar mesmo assim. */
  esperaMaxMs: number;
  /** AC17: espera máxima, por item, pelos programas prontos (depois mede mesmo assim, com aviso). */
  prontoMaxMs?: number;
  /** Tempo da medida inteira (sem a espera): passado ele, nenhuma etapa nova começa (as que sobram saem em `nao_medidas`). */
  tetoMs?: number;
  /**
   * Lote 6: blocos curtos intercalados (`null`: a sequência de antes). Cada
   * etapa vira `blocos` blocos em ABBA (referência, etapa, etapa,
   * referência…), cada um com `descartar` quadros de aquecimento (no mínimo 1)
   * e `quadros` medidos; a etapa é comparada só com as referências dos blocos
   * dela, vizinhas no tempo: a deriva (aquecimento, clock da GPU que o
   * regulador baixa ou sobe com a carga) cai igual nos dois lados.
   */
  intercalado?: { blocos: number; quadros: number; descartar: number } | null;
  /** Desenhos seguidos por quadro do teste, com uma leitura só no fim; vale o tempo por desenho (1 sem dizer). */
  rajada?: number;
  /** Amostras da carga fixa (`carga_gpu`) no começo e no fim do teste; 0 não mede. */
  cargas?: number;
}

/** Os blocos do modo intercalado no aparelho: 16 blocos (ABBA ×4) de 1 + 2 quadros. Bloco a mais tira mais ruído que quadro a mais. */
export const INTERCALADO_PADRAO = { blocos: 16, quadros: 2, descartar: 1 };
/** Desenhos por quadro no aparelho: a GPU fica ocupada, o relógio não cai e a espera fixa se dilui. */
export const RAJADA_PADRAO = 2;

/** Desenhos num quadro do teste: um número par na etapa alternada e nas referências dela, para a medida ser a média do desenho caro e do barato. */
export const desenhosPorQuadro = (rajada: number | undefined, alternada: boolean): number => {
  const n = Math.max(1, rajada ?? 1);
  return alternada ? 2 * Math.ceil(n / 2) : n;
};

/** ~1 min no aparelho: 20 itens × (0,8 s + 2,2 s) mais a espera. */
export const OPCOES_PADRAO: OpcoesTesteGpu = {
  aquecerMs: 800,
  aquecerQuadros: 8,
  medirMs: 2200,
  medirQuadros: 24,
  esperaMaxMs: 8000,
  prontoMaxMs: 6000,
};

/** AC17: espera pelos programas quando as opções não dizem. */
export const PRONTO_MAX_MS = 6000;

/** Um item da sequência: `etapa` null é a referência (tudo como o jogo está). */
export interface ItemTeste {
  etapa: EtapaGpu | null;
  /** Modo intercalado: o id da etapa deste bloco (também nos blocos de referência dela). */
  par?: string;
}

/**
 * Modo intercalado: uma referência longa no começo (aquecimento e o quadro de
 * referência do texto) e, para cada etapa, `blocos` blocos em ABBA.
 */
export function montarSequenciaIntercalada(etapas: readonly EtapaGpu[], blocos: number): ItemTeste[] {
  const seq: ItemTeste[] = [{ etapa: null }];
  const ABBA = [true, false, false, true];
  for (const e of etapas) {
    for (let b = 0; b < Math.max(2, blocos); b++) seq.push({ etapa: ABBA[b % 4] ? null : e, par: e.id });
  }
  return seq;
}

/** Referência, metade, referência, metade, referência. */
export function montarSequencia(etapas: readonly EtapaGpu[]): ItemTeste[] {
  const meio = Math.ceil(etapas.length / 2);
  const seq: ItemTeste[] = [{ etapa: null }];
  for (let i = 0; i < etapas.length; i++) {
    if (i === meio) seq.push({ etapa: null });
    seq.push({ etapa: etapas[i] });
  }
  seq.push({ etapa: null });
  return seq;
}

/** Mediana (cópia ordenada); NaN sem amostras. */
export function mediana(v: readonly number[]): number {
  if (v.length === 0) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Percentil por posto mais próximo; NaN sem amostras. */
export function percentil(v: readonly number[], p: number): number {
  return percentilOrdenado([...v].sort((a, b) => a - b), p, NaN);
}

/** As amostras de um item já medido. */
export interface MedidaItem {
  /** Índice na sequência. */
  indice: number;
  id: string;
  rotulo: string;
  /** ms do envio (CPU, dentro do `render`). */
  cpu: number[];
  /** ms do envio + GPU (até a leitura de 1 pixel voltar). */
  total: number[];
  resolucao?: boolean;
  /** Modo intercalado: a etapa do bloco (nas referências, a etapa com que se comparam). */
  par?: string;
  /** AC17: quadros descartados no aquecimento (os de espera pelos programas inclusos). */
  aquecer?: number;
}

export interface LinhaResultado {
  id: string;
  rotulo: string;
  /** Mediana do desenho (envio + GPU) com a etapa desligada. */
  ms: number;
  /** Mediana só do envio (CPU). */
  cpu_ms: number;
  /** Referência interpolada contra a qual a etapa foi comparada. */
  ref_ms: number;
  /** Quanto a etapa custa: referência − medida (positivo = mais barato sem ela); no intercalado, a mediana das diferenças bloco a bloco. */
  dif_ms: number;
  /** `dif_ms` em % do quadro de referência. */
  pct: number;
  quadros: number;
  /**
   * Modo intercalado: a faixa das diferenças entre pares vizinhos de blocos
   * (referência − etapa), sem as piores de cada ponta (`aparaDaFaixa`). Cruzando
   * o zero = não conclusivo.
   */
  faixa_ms?: [number, number];
}

export interface ResultadoCalculado {
  /** Média das referências (o "quadro" do texto). */
  ref_ms: number;
  ref_cpu_ms: number;
  /** As referências em ordem (início, meio, fim): ms e p90. */
  referencias: { ms: number; p90_ms: number; cpu_ms: number; quadros: number }[];
  /** Fim − início, em % do início (positivo = ficou mais lento: aquecimento). */
  deriva_pct: number;
  etapas: LinhaResultado[];
}

const r1 = (v: number) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : NaN);
const r2 = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN);

/**
 * Referência de um item: interpolação linear, pelo índice na sequência, entre
 * a referência medida antes e a medida depois dele (só uma: ela mesma).
 */
export function referenciaEm(indice: number, refs: readonly { indice: number; ms: number }[]): number {
  if (refs.length === 0) return NaN;
  let antes: { indice: number; ms: number } | null = null;
  let depois: { indice: number; ms: number } | null = null;
  for (const r of refs) {
    if (r.indice <= indice && (!antes || r.indice > antes.indice)) antes = r;
    if (r.indice >= indice && (!depois || r.indice < depois.indice)) depois = r;
  }
  if (antes && depois) {
    if (depois.indice === antes.indice) return antes.ms;
    const t = (indice - antes.indice) / (depois.indice - antes.indice);
    return antes.ms + (depois.ms - antes.ms) * t;
  }
  return (antes ?? depois)!.ms;
}

/** A confiança mínima da faixa na mediana das diferenças. */
const CONFIANCA = 0.92;
/**
 * Quantas diferenças saem de cada ponta da faixa com `n` pares: as mais que deixam a confiança em
 * `CONFIANCA` (nenhuma com menos de 8, 1 com 8, 4 com 16). Tirar sempre uma só alargaria a faixa a cada bloco a mais.
 */
export function aparaDaFaixa(n: number): number {
  let fora = 0, termo = 2 * 0.5 ** n, k = 0;
  for (; k < n >> 1; k++) {
    fora += termo;
    if (1 - fora < CONFIANCA) break;
    termo *= (n - k) / (k + 1);
  }
  return Math.max(0, k - 1);
}
/**
 * Modo intercalado: cada etapa contra as referências dos blocos dela; a faixa
 * vem das diferenças de cada bloco da etapa para a referência vizinha mais
 * próxima. `referencias`: a longa do começo e os blocos de referência da
 * etapa do meio e da última (início, meio, fim).
 */
function calcularIntercalado(medidas: readonly MedidaItem[]): ResultadoCalculado {
  const ids: string[] = [];
  for (const m of medidas) if (m.par !== undefined && !ids.includes(m.par)) ids.push(m.par);
  const refsDe = (id: string) => medidas.filter((m) => m.id === 'referencia' && m.par === id && m.total.length > 0);
  const etapas: LinhaResultado[] = [];
  const todasRefs: number[] = [];
  const todasCpu: number[] = [];
  for (const id of ids) {
    const refs = refsDe(id);
    const blocos = medidas.filter((m) => m.id === id && m.par === id && m.total.length > 0);
    if (refs.length === 0 || blocos.length === 0) continue;
    const refT = refs.flatMap((m) => m.total);
    todasRefs.push(...refT);
    todasCpu.push(...refs.flatMap((m) => m.cpu));
    const ref = mediana(refT);
    const ms = mediana(blocos.flatMap((m) => m.total));
    const difs = blocos.map((b) => {
      let viz = refs[0];
      for (const r of refs) if (Math.abs(r.indice - b.indice) < Math.abs(viz.indice - b.indice)) viz = r;
      return mediana(viz.total) - mediana(b.total);
    });
    difs.sort((a, b) => a - b);
    // A mediana das mesmas diferenças da faixa: o valor nunca sai dela, nem quando o relógio da GPU salta no meio.
    const apara = aparaDaFaixa(difs.length), dif = mediana(difs);
    etapas.push({
      id,
      rotulo: blocos[0].rotulo,
      ms: r2(ms),
      cpu_ms: r2(mediana(blocos.flatMap((m) => m.cpu))),
      ref_ms: r2(ref),
      dif_ms: r2(dif),
      pct: r1(ref > 0 ? (100 * dif) / ref : NaN),
      quadros: blocos.reduce((s, m) => s + m.total.length, 0),
      faixa_ms: [r2(difs[apara]), r2(difs[difs.length - 1 - apara])],
    });
  }
  const longa = medidas.find((m) => m.id === 'referencia' && m.par === undefined && m.total.length > 0);
  const grupos: { total: number[]; cpu: number[] }[] = [];
  if (longa) grupos.push(longa);
  for (const id of [ids[Math.floor((ids.length - 1) / 2)], ids[ids.length - 1]]) {
    const rs = id === undefined ? [] : refsDe(id);
    if (rs.length) grupos.push({ total: rs.flatMap((m) => m.total), cpu: rs.flatMap((m) => m.cpu) });
  }
  const primeira = grupos.length ? mediana(grupos[0].total) : NaN;
  const ultima = grupos.length ? mediana(grupos[grupos.length - 1].total) : NaN;
  return {
    ref_ms: r2(longa ? mediana(longa.total) : mediana(todasRefs)),
    ref_cpu_ms: r2(longa ? mediana(longa.cpu) : mediana(todasCpu)),
    referencias: grupos.map((g) => ({ ms: r2(mediana(g.total)), p90_ms: r2(percentil(g.total, 90)), cpu_ms: r2(mediana(g.cpu)), quadros: g.total.length })),
    deriva_pct: r1(grupos.length >= 2 && primeira > 0 ? (100 * (ultima - primeira)) / primeira : 0),
    etapas,
  };
}

/** Tabela a partir das medidas (referências com `id` 'referencia'). */
export function calcularResultado(medidas: readonly MedidaItem[]): ResultadoCalculado {
  if (medidas.some((m) => m.par !== undefined)) return calcularIntercalado(medidas);
  const refsMed = medidas.filter((m) => m.id === 'referencia' && m.total.length > 0);
  const refs = refsMed.map((m) => ({ indice: m.indice, ms: mediana(m.total) }));
  const refMs = refs.length ? refs.reduce((s, r) => s + r.ms, 0) / refs.length : NaN;
  const refCpu = refsMed.length ? refsMed.reduce((s, m) => s + mediana(m.cpu), 0) / refsMed.length : NaN;
  const etapas: LinhaResultado[] = [];
  for (const m of medidas) {
    if (m.id === 'referencia' || m.total.length === 0) continue;
    const ms = mediana(m.total);
    const ref = referenciaEm(m.indice, refs);
    const dif = ref - ms;
    etapas.push({
      id: m.id,
      rotulo: m.rotulo,
      ms: r2(ms),
      cpu_ms: r2(mediana(m.cpu)),
      ref_ms: r2(ref),
      dif_ms: r2(dif),
      pct: r1(ref > 0 ? (100 * dif) / ref : NaN),
      quadros: m.total.length,
    });
  }
  const primeira = refs[0]?.ms ?? NaN;
  const ultima = refs[refs.length - 1]?.ms ?? NaN;
  return {
    ref_ms: r2(refMs),
    ref_cpu_ms: r2(refCpu),
    referencias: refsMed.map((m) => ({
      ms: r2(mediana(m.total)),
      p90_ms: r2(percentil(m.total, 90)),
      cpu_ms: r2(mediana(m.cpu)),
      quadros: m.total.length,
    })),
    deriva_pct: r1(refs.length >= 2 && primeira > 0 ? (100 * (ultima - primeira)) / primeira : 0),
    etapas,
  };
}

export const fmt = (v: number, casas = 1) => (Number.isFinite(v) ? v.toFixed(casas).replace('.', ',') : '—');

/**
 * Leitura para o operador: o quadro de referência e cada etapa como "custa X ms
 * de Y", da mais cara para a mais barata; resolução à parte (custo por pixel).
 */
export function textoResultado(r: ResultadoCalculado): string[] {
  const linhas: string[] = [];
  if (!Number.isFinite(r.ref_ms)) return ['sem medida de referência'];
  linhas.push(
    `Quadro parado (referência): ${fmt(r.ref_ms)} ms de desenho (${fmt(r.ref_cpu_ms)} ms de envio na CPU, o resto é GPU).`,
  );
  const duvida = (e: LinhaResultado): string => (naoConclui(e) ? ', não conclusivo' : '');
  const cortes = r.etapas.filter((e) => !e.id.startsWith('dpr') && !e.id.startsWith('sombra-p'));
  const ordem = [...cortes].sort((a, b) => b.dif_ms - a.dif_ms);
  for (const e of ordem) {
    if (!(e.dif_ms > 0.05)) continue;
    const faixa = e.faixa_ms ? ` [${fmt(e.faixa_ms[0])} a ${fmt(e.faixa_ms[1])}]` : '';
    linhas.push(`${e.rotulo}: custa ${fmt(e.dif_ms)} ms de ${fmt(e.ref_ms)} (${fmt(e.pct, 0)}%)${faixa}${duvida(e)}.`);
  }
  // Diferença negativa: aplicar a etapa custa mais (o que ela tira ou troca economiza). Da pior para a menor.
  for (const e of [...ordem].reverse()) {
    if (!(e.dif_ms < -0.05)) continue;
    const faixa = e.faixa_ms ? ` [${fmt(-e.faixa_ms[1])} a ${fmt(-e.faixa_ms[0])}]` : '';
    linhas.push(`${e.rotulo}: a etapa deixa o quadro ${fmt(-e.dif_ms)} ms mais lento que os ${fmt(e.ref_ms)} (${fmt(-e.pct, 0)}%)${faixa}${duvida(e)}.`);
  }
  const nada = ordem.filter((e) => !(Math.abs(e.dif_ms) > 0.05)).map((e) => e.rotulo);
  if (nada.length) linhas.push(`Sem custo medível: ${nada.join(', ')}.`);
  for (const e of r.etapas) {
    if (cortes.includes(e)) continue;
    const verbo = e.dif_ms >= 0 ? 'economiza' : 'custa a mais';
    const faixa = e.faixa_ms ? ` [${fmt(e.faixa_ms[0])} a ${fmt(e.faixa_ms[1])}]` : '';
    linhas.push(`${e.rotulo}: ${verbo} ${fmt(Math.abs(e.dif_ms))} ms (${fmt(e.pct, 0)}%)${faixa}${duvida(e)}.`);
  }
  if (Math.abs(r.deriva_pct) >= 5) {
    linhas.push(
      `Atenção: a referência ${r.deriva_pct > 0 ? 'piorou' : 'melhorou'} ${fmt(Math.abs(r.deriva_pct), 0)}% do início ao fim (aquecimento?); as diferenças usam a referência interpolada.`,
    );
  }
  return linhas;
}

/** O que o teste guarda no COPIAR REGISTRO (`teste_gpu`). */
export interface RegistroTesteGpu {
  estado: EstadoTeste;
  motivo: string | null;
  /** A cena estava parada quando o teste começou (sem streaming nem lobo andando). */
  estavel: boolean | null;
  duracao_s: number;
  metodo: string;
  resultado: ResultadoCalculado | null;
  texto: string[];
  erros: string[];
  [extra: string]: unknown;
}

/** Fase do item atual. */
type Fase = 'aquecer' | 'medir';

/**
 * A máquina do teste. O jogo chama `quadro(agora, estavel)` no começo de cada
 * quadro: `null` = quadro normal do jogo; senão o quadro é do teste (jogo
 * parado) e o retorno diz se as amostras deste quadro valem (`medir`). Depois
 * do desenho, `registrar(cpu, total)`.
 */
export class TesteGpu {
  estado: EstadoTeste = 'parado';
  motivo: string | null = null;
  estavel: boolean | null = null;
  readonly erros: string[] = [];
  private seq: ItemTeste[] = [];
  private i = 0;
  private fase: Fase = 'aquecer';
  private inicioItem = 0;
  private quadrosItem = 0;
  /** AC17: quadros seguidos do item atual desenhados com todos os programas prontos. */
  private prontosSeguidos = 0;
  /** AC17: o item esgotou `prontoMaxMs` e mede como estiver (sem voltar ao aquecimento). */
  private semEsperar = false;
  private inicioTeste = 0;
  private inicioMedida = 0;
  private fimTeste = 0;
  private desfazer: (() => void) | null = null;
  private medidas: MedidaItem[] = [];
  private medindoQuadro = false;
  /** As etapas que o `tetoMs` deixou de fora. */
  private naoMedidas: string[] = [];
  private _resultado: ResultadoCalculado | null = null;
  /** Restauração geral (sombra, métricas, base guardada), depois do desfazer da etapa. */
  aoRestaurar: (() => void) | null = null;
  /** Avisado a cada mudança de item ou estado (progresso na tela). */
  aoMudar: (() => void) | null = null;

  readonly opcoes: OpcoesTesteGpu;

  constructor(opcoes: OpcoesTesteGpu = OPCOES_PADRAO) {
    this.opcoes = { ...opcoes };
  }

  get ativo(): boolean {
    return this.estado === 'esperando' || this.estado === 'medindo';
  }

  /** O item em curso (null fora da medição). */
  get itemAtual(): ItemTeste | null {
    return this.estado === 'medindo' ? (this.seq[this.i] ?? null) : null;
  }

  /** "7/20 grama" para o progresso. */
  get progresso(): { feito: number; total: number; rotulo: string } {
    const item = this.seq[this.i];
    return {
      feito: Math.min(this.i, this.seq.length),
      total: this.seq.length,
      rotulo: this.estado === 'esperando' ? 'esperando a cena parar' : item ? (item.etapa?.rotulo ?? 'referência') : '',
    };
  }

  get resultado(): ResultadoCalculado | null {
    return this._resultado;
  }

  iniciar(etapas: readonly EtapaGpu[], agora: number): void {
    if (this.ativo) return;
    const inter = this.opcoes.intercalado;
    this.seq = inter ? montarSequenciaIntercalada(etapas, inter.blocos) : montarSequencia(etapas);
    this.i = 0;
    this.medidas = [];
    this.erros.length = 0;
    this.motivo = null;
    this.estavel = null;
    this._resultado = null;
    this.naoMedidas = [];
    this.desfazer = null;
    this.inicioTeste = agora;
    this.estado = 'esperando';
    this.aoMudar?.();
  }

  /** Começo de cada quadro. `null`: o jogo segue normal neste quadro. */
  quadro(agora: number, estavel: boolean): ItemTeste | null {
    this.medindoQuadro = false;
    if (this.estado === 'esperando') {
      const esgotou = agora - this.inicioTeste >= this.opcoes.esperaMaxMs;
      if (!estavel && !esgotou) return null;
      this.estavel = estavel;
      this.estado = 'medindo';
      this.inicioMedida = agora;
      if (!this.entrarNoItem(agora)) return null;
    }
    if (this.estado !== 'medindo') return null;
    const o = this.opcoes;
    // Bloco do modo intercalado: só quadros (o aquecimento conta pelo menos o
    // quadro em que o bloco entrou).
    const bloco = this.seq[this.i]?.par !== undefined && o.intercalado ? o.intercalado : null;
    const aqMs = bloco ? 0 : o.aquecerMs, aqQ = bloco ? bloco.descartar : o.aquecerQuadros;
    const meMs = bloco ? 0 : o.medirMs, meQ = bloco ? bloco.quadros : o.medirQuadros;
    // Fecha as fases que já cumpriram os dois mínimos (tempo e quadros). AC17:
    // os quadros do aquecimento contam só com os programas prontos.
    const esgotouPronto = agora - this.inicioItem >= (o.prontoMaxMs ?? PRONTO_MAX_MS);
    if (this.fase === 'aquecer' && agora - this.inicioItem >= aqMs && (this.prontosSeguidos >= aqQ || esgotouPronto)) {
      if (this.prontosSeguidos < aqQ) {
        this.semEsperar = true;
        const m = this.medidas[this.medidas.length - 1];
        this.erros.push(`${m?.rotulo ?? 'item'}: programa não ficou pronto em ${Math.round(agora - this.inicioItem)} ms (medido assim mesmo)`);
      }
      this.fase = 'medir';
      this.inicioItem = agora;
      this.quadrosItem = 0;
    }
    if (this.fase === 'medir' && agora - this.inicioItem >= meMs && this.quadrosItem >= meQ) {
      this.sairDoItem();
      const par = this.seq[this.i++].par, prox = this.seq[this.i];
      const passou = prox?.par !== undefined && prox.par !== par && agora - this.inicioMedida >= (o.tetoMs ?? Infinity);
      if (passou) this.naoMedidas = [...new Set(this.seq.slice(this.i).map((s) => s.par ?? ''))];
      if (!prox || passou) {
        this.terminar('fim', null, agora);
        return null;
      }
      if (!this.entrarNoItem(agora)) return null;
    }
    this.quadrosItem++;
    this.medindoQuadro = this.fase === 'medir';
    return this.seq[this.i];
  }

  /**
   * ms do envio (CPU) e do desenho inteiro (envio + GPU) deste quadro. AC17:
   * `pronto` = todos os programas da cena terminaram de compilar depois deste
   * quadro (conta no aquecimento do item).
   */
  registrar(cpuMs: number, totalMs: number, pronto = true): void {
    if (this.estado === 'medindo' && this.fase === 'aquecer') {
      this.prontosSeguidos = pronto ? this.prontosSeguidos + 1 : 0;
      const m = this.medidas[this.medidas.length - 1];
      if (m && m.indice === this.i) m.aquecer = (m.aquecer ?? 0) + 1;
    }
    if (!this.medindoQuadro || this.estado !== 'medindo') return;
    const m = this.medidas[this.medidas.length - 1];
    if (!m || m.indice !== this.i) return;
    if (!pronto && !this.semEsperar) {
      // Um programa ainda compilava neste quadro (o bloco sem descarte, ou um
      // programa novo no meio): a amostra sai e o item volta a aquecer.
      this.fase = 'aquecer';
      this.quadrosItem = 0;
      this.prontosSeguidos = 0;
      m.aquecer = (m.aquecer ?? 0) + 1;
      return;
    }
    if (Number.isFinite(cpuMs) && Number.isFinite(totalMs)) {
      m.cpu.push(cpuMs);
      m.total.push(totalMs);
    }
  }

  /** Para no meio e restaura (resultado parcial com o que já foi medido). */
  interromper(motivo: string, agora: number): void {
    if (!this.ativo) return;
    this.terminar('interrompido', motivo, agora);
  }

  /** Uma falha dentro do teste: guarda, para e restaura. */
  falhou(e: unknown, agora: number): void {
    this.erros.push(e instanceof Error ? e.message : String(e));
    this.interromper('erro', agora);
  }

  paraRegistro(): RegistroTesteGpu {
    const fim = this.ativo ? this.inicioTeste : this.fimTeste;
    return {
      estado: this.estado,
      motivo: this.motivo,
      estavel: this.estavel,
      duracao_s: Math.round((Math.max(0, fim - this.inicioTeste) / 1000) * 10) / 10,
      metodo: this.opcoes.intercalado
        ? `intercalado: cada etapa em ${this.opcoes.intercalado.blocos} blocos ABBA com a referência (${this.opcoes.intercalado.descartar} + ${this.opcoes.intercalado.quadros} quadros por bloco, ${this.opcoes.rajada ?? 1} desenhos seguidos por quadro), mediana do tempo do pipeline.render até a leitura de 1 pixel voltar, por desenho; dif = mediana das diferenças bloco a bloco (referência vizinha − etapa); faixa = das diferenças bloco a bloco, sem as piores de cada ponta (${aparaDaFaixa(this.opcoes.intercalado.blocos >> 1)})`
        : 'mediana por item do tempo do pipeline.render até a leitura de 1 pixel voltar (envio + GPU, GPU vazia antes); jogo parado; sombra redesenhada todo quadro salvo na etapa "sombra guardada"; ref = interpolada entre as referências do início, meio e fim',
      resultado: this._resultado,
      texto: this._resultado ? textoResultado(this._resultado) : [],
      erros: [...this.erros],
      ...(this.naoMedidas.length ? { nao_medidas: [...this.naoMedidas] } : {}),
    };
  }

  private entrarNoItem(agora: number): boolean {
    const item = this.seq[this.i];
    this.fase = 'aquecer';
    this.inicioItem = agora;
    this.quadrosItem = 0;
    this.prontosSeguidos = 0;
    this.semEsperar = false;
    this.medidas.push({
      indice: this.i,
      id: item.etapa?.id ?? 'referencia',
      rotulo: item.etapa?.rotulo ?? 'referência',
      cpu: [],
      total: [],
      resolucao: item.etapa?.resolucao,
      ...(item.par !== undefined ? { par: item.par } : {}),
    });
    if (item.etapa) {
      try {
        this.desfazer = item.etapa.aplicar();
      } catch (e) {
        this.falhou(e, agora);
        return false;
      }
    }
    this.aoMudar?.();
    return true;
  }

  private sairDoItem(): void {
    const d = this.desfazer;
    this.desfazer = null;
    if (d) {
      try {
        d();
      } catch (e) {
        this.erros.push(e instanceof Error ? e.message : String(e));
      }
    }
  }

  /** O único caminho de saída: desfaz a etapa, roda o `aoRestaurar`, calcula. */
  private terminar(estado: EstadoTeste, motivo: string | null, agora: number): void {
    this.sairDoItem();
    try {
      this.aoRestaurar?.();
    } catch (e) {
      this.erros.push(e instanceof Error ? e.message : String(e));
    }
    this.estado = estado;
    this.motivo = motivo;
    this.fimTeste = agora;
    this.medindoQuadro = false;
    this._resultado = this.medidas.some((m) => m.id === 'referencia' && m.total.length > 0)
      ? calcularResultado(this.medidas)
      : null;
    this.aoMudar?.();
  }

  /** Tempo desde o começo da medição (para o progresso). */
  segundosMedindo(agora: number): number {
    return this.estado === 'medindo' ? (agora - this.inicioMedida) / 1000 : 0;
  }
}
