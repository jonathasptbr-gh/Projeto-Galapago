/**
 * AC21 — MAPA DE TESTES: o roteiro (puro) e as contas do resultado.
 *
 * O mundo de ensaio (semente, estação e dia próprios) e as estações vêm de
 * `dados/mapa_testes.json`. O roteiro é a lista fixa de passos: cada estação
 * em cada clima (parado, câmera fixa), o percurso (andando, trotando e
 * correndo com pulos, de dia limpo) e as etapas do TESTE DE GPU uma vez, na
 * estação `etapas_em`. Quem executa é `mapa_testes_view.ts`; aqui só a ordem,
 * a validação dos dados e os números (média, p50, p95, p99 e pior quadro).
 */

export interface ClimaEnsaio {
  id: string;
  rotulo: string;
  /** Estado do `clima.json` forçado (`Clima.forcar`). */
  estado: string;
  hora: number;
  /** Deixa poças e chão molhado: medido em todas as estações depois do resto (não contamina o seco). */
  molha?: boolean;
}

export interface EstacaoEnsaio {
  id: string;
  rotulo: string;
  /** Metros do mundo. */
  x: number;
  z: number;
  /** Yaw da câmera (radianos). */
  yaw: number;
  por_que: string;
}

export type ModoTrecho = 'andando' | 'trotando' | 'correndo';

export interface TrechoPercurso {
  modo: ModoTrecho;
  /** Pontos do trecho (metros do mundo); o trecho acaba no último. */
  ate: [number, number][];
  /** Correndo: um pulo a cada `pulo_s` segundos. */
  pulo_s?: number;
  max_s: number;
  max_quadros: number;
}

export interface TemposEnsaio {
  aquecer_s: number;
  aquecer_quadros: number;
  aquecer_max_s: number;
  medir_s: number;
  medir_quadros: number;
}

export interface ConfigMapaTestes {
  formato: number;
  semente: number;
  estacao: number;
  dia: number;
  /** SUB-BOSQUE fixo no ensaio (1–3; o chão da mata, FL1). */
  sub_bosque: number;
  climas: ClimaEnsaio[];
  estacoes: EstacaoEnsaio[];
  etapas_em: string;
  percurso: { clima: string; de: string; trechos: TrechoPercurso[] };
  tempos: TemposEnsaio;
  curto: {
    estacoes: string[];
    climas: string[];
    tempos: TemposEnsaio;
    percurso_max_quadros: number;
    /** Ids das etapas do TESTE DE GPU no roteiro curto. */
    etapas: string[];
  };
}

/** Um passo do roteiro. */
export type PassoMapa =
  | { tipo: 'estacao'; estacao: EstacaoEnsaio; clima: ClimaEnsaio; tempos: TemposEnsaio }
  | { tipo: 'percurso'; de: EstacaoEnsaio; clima: ClimaEnsaio; trechos: TrechoPercurso[] }
  | { tipo: 'etapas'; estacao: EstacaoEnsaio; clima: ClimaEnsaio; tempos: TemposEnsaio; soEtapas: string[] | null };

/** Confere os dados (erro com o motivo: o botão não abre um roteiro quebrado). */
export function validarConfig(cfg: ConfigMapaTestes): string[] {
  const erros: string[] = [];
  const estacoes = new Set(cfg.estacoes.map((e) => e.id));
  const climas = new Set(cfg.climas.map((c) => c.id));
  if (!Number.isInteger(cfg.semente)) erros.push('semente');
  if (![1, 2, 3].includes(cfg.sub_bosque)) erros.push('sub_bosque');
  if (!cfg.estacoes.length) erros.push('sem estações');
  if (!cfg.climas.length) erros.push('sem climas');
  if (estacoes.size !== cfg.estacoes.length) erros.push('estação repetida');
  if (climas.size !== cfg.climas.length) erros.push('clima repetido');
  for (const e of cfg.estacoes) if (![e.x, e.z, e.yaw].every(Number.isFinite)) erros.push(`estação ${e.id}`);
  if (!estacoes.has(cfg.etapas_em)) erros.push(`etapas_em ${cfg.etapas_em}`);
  if (!estacoes.has(cfg.percurso.de)) erros.push(`percurso.de ${cfg.percurso.de}`);
  if (!climas.has(cfg.percurso.clima)) erros.push(`percurso.clima ${cfg.percurso.clima}`);
  for (const t of cfg.percurso.trechos) if (!t.ate.length) erros.push(`trecho ${t.modo} sem pontos`);
  for (const id of cfg.curto.estacoes) if (!estacoes.has(id)) erros.push(`curto.estacoes ${id}`);
  for (const id of cfg.curto.climas) if (!climas.has(id)) erros.push(`curto.climas ${id}`);
  return erros;
}

/**
 * Os passos, na ordem: cada estação em todos os climas, o percurso e as
 * etapas do TESTE DE GPU. `curto`: as estações e os climas do roteiro da
 * prova no navegador, com tempos de poucos quadros e percurso de poucos
 * quadros (a ordem e as posições são as mesmas do completo).
 */
export function montarRoteiro(cfg: ConfigMapaTestes, curto = false): PassoMapa[] {
  const porId = <T extends { id: string }>(l: T[], id: string): T => {
    const v = l.find((x) => x.id === id);
    if (!v) throw new Error(`mapa de testes: ${id} não existe`);
    return v;
  };
  const estacoes = curto ? cfg.estacoes.filter((e) => cfg.curto.estacoes.includes(e.id)) : cfg.estacoes;
  const climas = curto ? cfg.climas.filter((c) => cfg.curto.climas.includes(c.id)) : cfg.climas;
  const tempos = curto ? cfg.curto.tempos : cfg.tempos;
  const passos: PassoMapa[] = [];
  // Os climas secos em cada estação, o percurso e as etapas; os que molham (a
  // tempestade) depois de tudo, para a água no chão não pesar em nenhuma medida seca.
  const secos = climas.filter((c) => !c.molha);
  const molham = climas.filter((c) => c.molha);
  for (const estacao of estacoes) for (const clima of secos) passos.push({ tipo: 'estacao', estacao, clima, tempos });
  const trechos = curto
    ? cfg.percurso.trechos.map((t) => ({ ...t, max_quadros: Math.min(t.max_quadros, cfg.curto.percurso_max_quadros) }))
    : cfg.percurso.trechos;
  passos.push({ tipo: 'percurso', de: porId(cfg.estacoes, cfg.percurso.de), clima: porId(cfg.climas, cfg.percurso.clima), trechos });
  passos.push({
    tipo: 'etapas',
    estacao: porId(cfg.estacoes, cfg.etapas_em),
    clima: porId(cfg.climas, cfg.percurso.clima),
    tempos,
    soEtapas: curto ? cfg.curto.etapas : null,
  });
  for (const estacao of estacoes) for (const clima of molham) passos.push({ tipo: 'estacao', estacao, clima, tempos });
  return passos;
}

/** Duração prevista no aparelho (s), sem as esperas de carga nem as etapas. */
export function duracaoPrevistaS(cfg: ConfigMapaTestes): number {
  const t = cfg.tempos;
  const estacoes = cfg.estacoes.length * cfg.climas.length * (t.aquecer_s + t.medir_s);
  const percurso = cfg.percurso.trechos.reduce((s, tr) => s + tr.max_s, 0);
  return estacoes + percurso;
}

export interface ResumoQuadros {
  quadros: number;
  media_ms: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  pior_ms: number;
  /** Quadros acima de 17 / 34 ms (fração). */
  acima_17: number;
  acima_34: number;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Percentil por ordem (o valor da posição ⌈p·n⌉, sem interpolar). */
export function percentil(ordenados: readonly number[], p: number): number {
  if (!ordenados.length) return Number.NaN;
  const i = Math.min(ordenados.length - 1, Math.max(0, Math.ceil(p * ordenados.length) - 1));
  return ordenados[i];
}

/** Média, p50, p95, p99 e o pior de uma série de tempos (ms); `null` sem quadros. */
export function resumirQuadros(ms: readonly number[]): ResumoQuadros | null {
  const v = ms.filter(Number.isFinite);
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const soma = o.reduce((s, x) => s + x, 0);
  return {
    quadros: o.length,
    media_ms: r1(soma / o.length),
    p50_ms: r1(percentil(o, 0.5)),
    p95_ms: r1(percentil(o, 0.95)),
    p99_ms: r1(percentil(o, 0.99)),
    pior_ms: r1(o[o.length - 1]),
    acima_17: r3(o.filter((x) => x > 17).length / o.length),
    acima_34: r3(o.filter((x) => x > 34).length / o.length),
  };
}

/** A medição mais pesada (maior p50 do quadro inteiro) entre as das estações. */
export function maisPesada<T extends { estacao: string; clima: string; quadro: ResumoQuadros | null }>(
  medidas: readonly T[],
): { estacao: string; clima: string; p50_ms: number } | null {
  let m: { estacao: string; clima: string; p50_ms: number } | null = null;
  for (const x of medidas) {
    if (x.quadro && (!m || x.quadro.p50_ms > m.p50_ms)) m = { estacao: x.estacao, clima: x.clima, p50_ms: x.quadro.p50_ms };
  }
  return m;
}

/**
 * Fases de um passo parado: `aquecer` até os mínimos (s E quadros) com a
 * janela pronta e os programas compilados (ou `aquecer_max_s`), depois
 * `medir` até os mínimos de medição. Pura: quem chama dá o tempo e os sinais.
 */
export class FaseParada {
  fase: 'aquecer' | 'medir' | 'fim' = 'aquecer';
  private inicio = Number.NaN;
  private quadros = 0;
  descartados = 0;
  /** O aquecimento acabou por tempo, sem a cena pronta. */
  semPronto = false;
  aquecerS = 0;

  constructor(private readonly t: TemposEnsaio) {}

  /** Um quadro em `agora` (ms); devolve a fase em que ESTE quadro conta. */
  quadro(agora: number, pronto: boolean): 'aquecer' | 'medir' | 'fim' {
    if (Number.isNaN(this.inicio)) this.inicio = agora;
    const decorrido = (agora - this.inicio) / 1000;
    if (this.fase === 'aquecer') {
      const minimo = decorrido >= this.t.aquecer_s && this.quadros >= this.t.aquecer_quadros;
      const estourou = decorrido >= this.t.aquecer_max_s;
      if ((minimo && pronto) || estourou) {
        this.semPronto = !pronto;
        this.aquecerS = r1(decorrido);
        this.fase = 'medir';
        this.inicio = agora;
        this.quadros = 0;
      } else {
        this.quadros++;
        this.descartados++;
        return 'aquecer';
      }
    }
    if (this.fase === 'medir') {
      const fim = (agora - this.inicio) / 1000 >= this.t.medir_s && this.quadros >= this.t.medir_quadros;
      if (fim) {
        this.fase = 'fim';
        return 'fim';
      }
      this.quadros++;
      return 'medir';
    }
    return 'fim';
  }
}
