/**
 * Os dois testes do ensaio (⚙ › MEDIÇÃO E TESTES): o roteiro (puro) e as contas do resultado.
 *
 * O mundo de ensaio, as estações e os tempos vêm de `dados/mapa_testes.json`. As estações são os piores lugares do
 * mundo para o desenho, achados por medida (`bench/piores_lugares.mjs`), cada uma com a sua cena (clima, mês, hora,
 * zoom, fogo, poça), e um lugar leve de referência. O TESTE GERAL joga normal em cada uma e corre pela montanha; o
 * TESTE DE LIMITES mede os piores casos sem esperar a tela. Quem executa é `mapa_testes_view.ts`.
 */
import { percentilOrdenado } from './estatistica';
import { RITMOS, type Ritmo } from './ritmo_quadros';
import { duracaoDoPlano } from './vazao';
import type { CaudaFirme, PlanoVazao } from './vazao';

/** Um momento do mundo: o clima, o relógio, o zoom e a água no chão. */
export interface MomentoCena {
  /** Opção do botão CLIMA (`forcar` do `clima.json`), que já traz estação e hora. */
  clima: string;
  /** Mês do ano (0 primavera … 3 inverno), dia dele (14 = lua cheia, 0 = nova) e hora, se não os do clima. */
  mes?: number;
  dia?: number;
  hora?: number;
  /** Altura da vista (m); sem ela, a de partida. */
  zoom?: number;
  /** Há uma poça de chuva junto dela: sem nenhuma, chove na hora. */
  poca?: boolean;
  /** Rios e lagos na cheia. */
  cheia?: boolean;
}

/** O momento de uma estação, com fogo em volta dela ou um enxame de vagalumes. */
export interface CenaEnsaio extends MomentoCena {
  fogo?: boolean;
  vagalumes?: boolean;
}

/** O que o quadro desenha, contado no jogo: chamadas e triângulos do pior quadro, sombra incluída. */
export interface CustoCena { chamadas: number; triangulos: number }

export interface LugarEnsaio {
  id: string;
  rotulo: string;
  /** Metros do mundo. */
  x: number;
  z: number;
  /** Yaw da câmera (radianos). */
  yaw: number;
  cena: CenaEnsaio;
  por_que: string;
}

export interface EstacaoEnsaio extends LugarEnsaio {
  /** Abaixo disto a cena não é a pesada que se quer medir (na `leve`, acima): o resultado avisa. */
  esperado: CustoCena;
  /** O lugar de referência: leve de propósito. */
  leve?: boolean;
}

export interface CorridaEnsaio extends LugarEnsaio {
  /** Pontos da corrida (metros do mundo). */
  ate: [number, number][];
  /** Um pulo a cada tantos segundos. */
  pulo_s: number;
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

/**
 * Quando a medida firma, como no `CaudaFirme` do plano, em segundos e %; sem `fps_pct`, o FPS não importa.
 * `degrau_pct`: a carga fixa da GPU a até tanto da do fim do aquecimento.
 */
export interface FirmeEnsaio { trechos: number; fps_pct?: number; carga_pct: number; degrau_pct?: number; max_s: number }
/**
 * TESTE DE LIMITES: o jogo sem esperar a tela. Primeiro `aquecer` (numa estação, no mínimo `min_s`, até a carga fixa da GPU
 * parar); depois `rodadas` por todas as estações, cada uma numa ordem (`ordemDaRodada`), cada visita até `firme`; e, nas
 * `piores` que elas acharem, as etapas da GPU.
 */
export interface LimitesEnsaio {
  rodadas: number;
  acalmar_s: number;
  trecho_s: number;
  trecho_quadros: number;
  medir_s: number;
  aquecer: FirmeEnsaio & { estacao: string; trecho_s: number; min_s: number };
  firme: FirmeEnsaio;
  gpu: { piores: number; teto_s: number; aquecer_s: number; etapas: Record<string, string[]> };
}

/** Uma estação do TESTE DE LIMITES: um lugar que já é estação (`lugar`), com outra cena, a pior daquele tipo de peso. */
export interface EstacaoDeEstresse extends Pick<EstacaoEnsaio, 'id' | 'rotulo' | 'cena' | 'por_que' | 'esperado'> { lugar: string }

/** O TESTE GERAL, o TESTE DE LIMITES e a prova de cada um no navegador. */
export type Versao = 'geral' | 'limites' | 'geralCurto' | 'limitesCurto';

/** O que muda de uma versão do roteiro para a outra. */
export interface VersaoEnsaio {
  estacoes: string[];
  corrida: boolean;
  /** Quanto a primeira estação espera a mais antes de medir (s): o aparelho acabou de abrir o mundo. */
  descanso_s?: number;
  tempos: TemposEnsaio;
  max_quadros_corrida?: number;
  limites?: LimitesEnsaio;
}

export interface ConfigMapaTestes {
  formato: number;
  semente: number;
  estacoes: EstacaoEnsaio[];
  /** As estações só do TESTE DE LIMITES. */
  estresse: EstacaoDeEstresse[];
  corrida: CorridaEnsaio;
  versoes: Record<Versao, VersaoEnsaio>;
}

/** Um passo do roteiro. */
export type PassoMapa =
  | { tipo: 'estacao'; estacao: EstacaoEnsaio; tempos: TemposEnsaio }
  | { tipo: 'corrida'; corrida: CorridaEnsaio; tempos: TemposEnsaio }
  /** O jogo sem esperar a tela, até a medida firmar; `rodada` nula: só para esquentar, fora do resultado. */
  | { tipo: 'vazao'; estacao: EstacaoEnsaio; tempos: TemposEnsaio; plano: PlanoVazao; rodada: number | null }
  /** As etapas da GPU, na ordem, até `teto_s`, depois de até `aquecer_s` levando a GPU ao relógio que ela segura. */
  | { tipo: 'gpu'; estacao: EstacaoEnsaio; tempos: TemposEnsaio; etapas: string[]; teto_s: number; aquecer_s: number };
/**
 * Na medida sem limite, o sol não sai do lugar da cena: o relógio do jogo anda 1 h em 16 s, e uma visita de 20 s
 * acabaria com outra sombra. Passando disto (h) da hora da cena, a hora volta a ela.
 */
export const HORA_SEGURA = 0.125;
export const saiuDaHora = (agora: number, daCena: number): boolean => (((agora - daCena) % 24) + 24) % 24 >= HORA_SEGURA;

/** Todas as estações: as dos piores lugares e as do TESTE DE LIMITES, cada uma no lugar da estação que ela cita. */
export function todasAsEstacoes(cfg: ConfigMapaTestes): EstacaoEnsaio[] {
  return [...cfg.estacoes, ...cfg.estresse.flatMap(({ lugar, ...e }): EstacaoEnsaio[] => {
    const l = cfg.estacoes.find((x) => x.id === lugar);
    return l ? [{ ...e, x: l.x, z: l.z, yaw: l.yaw }] : [];
  })];
}

/**
 * A ordem das estações na rodada `r` (índices de 0 a `n` − 1): ida, volta, salteada e a salteada de volta. Cada par
 * de rodadas põe toda estação, na média, no meio do roteiro: o que o aparelho esquenta do começo ao fim de uma
 * rodada não favorece nenhuma, desde que as rodadas sejam em número par. Com 7 estações a salteada troca os vizinhos,
 * para a cena de antes não ser sempre a mesma.
 */
export function ordemDaRodada(n: number, r: number): number[] {
  const mdc = (a: number, b: number): number => (b ? mdc(b, a % b) : a);
  // O menor salto que passa por todas; sem nenhum (até 2 estações), a salteada é a ida.
  let salto = 2;
  while (salto < n && mdc(salto, n) !== 1) salto++;
  const passo = (r >> 1) % 2 && salto < n ? salto : 1, ida = Array.from({ length: n }, (_, i) => (i * passo) % n);
  return r % 2 ? ida.reverse() : ida;
}

/** Confere os dados (erro com o motivo: o botão não abre um roteiro quebrado). */
export function validarConfig(cfg: ConfigMapaTestes): string[] {
  const erros: string[] = [];
  const todas = todasAsEstacoes(cfg), ids = new Set(todas.map((e) => e.id));
  if (!Number.isInteger(cfg.semente)) erros.push('semente');
  if (ids.size !== cfg.estacoes.length + cfg.estresse.length) erros.push('estação repetida ou sem lugar');
  for (const e of [...todas, cfg.corrida]) if (![e.x, e.z, e.yaw].every(Number.isFinite) || !e.cena?.clima) erros.push(`estação ${e.id}`);
  for (const e of todas) if (!(e.esperado?.chamadas > 0 && e.esperado.triangulos > 0)) erros.push(`esperado de ${e.id}`);
  if (!cfg.corrida.ate.length) erros.push('corrida sem pontos');
  for (const [nome, v] of Object.entries(cfg.versoes)) {
    if (!v.estacoes.length) erros.push(`${nome} sem estações`);
    for (const id of v.estacoes) if (!ids.has(id)) erros.push(`${nome}: ${id}`);
    const l = v.limites;
    if (!l) continue;
    const firme = (f: FirmeEnsaio, min_s: number): boolean => Number.isInteger(f.trechos) && f.trechos >= 2 && f.carga_pct > 0 && (f.fps_pct ?? 1) > 0 && (f.degrau_pct ?? 1) > 0 && f.max_s >= min_s;
    // Em número par, a ida e a volta põem toda estação, na média, no meio do roteiro.
    if (!Number.isInteger(l.rodadas) || l.rodadas < 2 || l.rodadas % 2) erros.push(`${nome}: rodadas`);
    if (!(ids.has(l.aquecer.estacao) && l.aquecer.trecho_s >= 0 && l.aquecer.min_s >= 0 && firme(l.aquecer, l.aquecer.min_s) && firme(l.firme, l.medir_s))) erros.push(`${nome}: firme`);
    if (!(l.gpu.piores >= 1 && l.gpu.piores <= v.estacoes.length)) erros.push(`${nome}: piores`);
    // Qualquer estação pode sair entre as piores.
    for (const id of v.estacoes) { const e = l.gpu.etapas[id] ?? []; if (!e.length || new Set(e).size !== e.length) erros.push(`${nome}: etapas de ${id}`); }
  }
  return erros;
}

/**
 * Os passos, na ordem. TESTE GERAL: cada estação no jogo normal e a corrida. TESTE DE LIMITES: esquentar, as rodadas e as
 * etapas da GPU nas piores; antes de as rodadas dizerem quais são (`trocarPiores`), as primeiras do roteiro fazem o lugar delas.
 */
export function montarRoteiro(cfg: ConfigMapaTestes, versao: Versao): PassoMapa[] {
  const v = cfg.versoes[versao], { tempos, limites: l } = v;
  if (l) {
    const cauda = (f: FirmeEnsaio): CaudaFirme => ({ trechos: f.trechos, fps: f.fps_pct === undefined ? null : f.fps_pct / 100, carga: f.carga_pct / 100, max_ms: f.max_s * 1000 });
    const plano = { acalmar_ms: l.acalmar_s * 1000, trecho_ms: l.trecho_s * 1000, trecho_quadros: l.trecho_quadros };
    return [
      { tipo: 'vazao', estacao: estacaoDe(cfg, l.aquecer.estacao), tempos, rodada: null, plano: { ...plano, trecho_ms: l.aquecer.trecho_s * 1000, total_ms: l.aquecer.min_s * 1000, firme: cauda(l.aquecer) } },
      ...Array.from({ length: l.rodadas }, (_, rodada) => ordemDaRodada(v.estacoes.length, rodada).map((k): PassoMapa => (
        { tipo: 'vazao', estacao: estacaoDe(cfg, v.estacoes[k]), tempos, rodada, plano: { ...plano, total_ms: l.medir_s * 1000, firme: cauda(l.firme) } }))).flat(),
      ...passosDaGpu(cfg, versao, v.estacoes),
    ];
  }
  const corrida = { ...cfg.corrida, max_quadros: Math.min(cfg.corrida.max_quadros, v.max_quadros_corrida ?? Infinity) };
  return [
    // A primeira espera mais: o aparelho acabou de abrir o mundo.
    ...v.estacoes.map((id, i): PassoMapa => ({ tipo: 'estacao', estacao: estacaoDe(cfg, id), tempos: i ? tempos : { ...tempos, aquecer_s: tempos.aquecer_s + (v.descanso_s ?? 0) } })),
    ...(v.corrida ? [{ tipo: 'corrida', corrida, tempos } as const] : []),
  ];
}

const estacaoDe = (cfg: ConfigMapaTestes, id: string): EstacaoEnsaio => {
  const e = todasAsEstacoes(cfg).find((x) => x.id === id);
  if (!e) throw new Error(`mapa_testes.json: ${id} não existe`);
  return e;
};

/** Os passos da GPU nas primeiras `piores` de `ids`. As com fogo por último: o lugar queimado não serve a outra cena dele. */
function passosDaGpu(cfg: ConfigMapaTestes, versao: Versao, ids: readonly string[]): PassoMapa[] {
  const { tempos, limites: l } = cfg.versoes[versao];
  if (!l) return [];
  return ids.slice(0, l.gpu.piores).map((id) => estacaoDe(cfg, id)).sort((a, b) => Number(!!a.cena.fogo) - Number(!!b.cena.fogo))
    .map((estacao): PassoMapa => ({ tipo: 'gpu', estacao, tempos, etapas: l.gpu.etapas[estacao.id] ?? [], teto_s: l.gpu.teto_s, aquecer_s: l.gpu.aquecer_s }));
}

/** O mesmo roteiro com os passos da GPU nas estações que as rodadas acharam piores (`ids`, da pior para a melhor). */
export const trocarPiores = (roteiro: readonly PassoMapa[], cfg: ConfigMapaTestes, versao: Versao, ids: readonly string[]): PassoMapa[] =>
  [...roteiro.filter((p) => p.tipo !== 'gpu'), ...passosDaGpu(cfg, versao, ids)];

/** Quanto o roteiro leva no aparelho (s): o que se mede, o teto das etapas e `CHEGADA_S` por teleporte. `desde`: só do passo de índice tal em diante. */
export function duracaoPrevista(cfg: ConfigMapaTestes, versao: Versao, desde = 0): number {
  return montarRoteiro(cfg, versao).slice(desde).reduce((s, p) => s + CHEGADA_S + p.tempos.aquecer_s + (
    p.tipo === 'vazao' ? duracaoDoPlano(p.plano) / 1000 : p.tipo === 'gpu' ? Math.min(AQUECER_GPU_S, p.aquecer_s) + p.teto_s : p.tipo === 'corrida' ? p.corrida.max_s : p.tempos.medir_s), 0);
}
/** O que o aquecimento da GPU costuma levar (s, estimado); o teto é `aquecer_s` do passo. */
const AQUECER_GPU_S = 1.5;
/** Teleporte (a janela chega lá em trocas), chunks e programas da cena, por passo (s, do S24 Ultra). */
const CHEGADA_S = 6;

export interface ResumoMapa {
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

export const r1 = (v: number): number => Math.round(v * 10) / 10;
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Média, p50, p95, p99 e o pior de uma série de tempos (ms); `null` sem quadros. */
export function resumirMapa(ms: readonly number[]): ResumoMapa | null {
  const v = ms.filter(Number.isFinite);
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const soma = o.reduce((s, x) => s + x, 0);
  return {
    quadros: o.length,
    media_ms: r1(soma / o.length),
    p50_ms: r1(percentilOrdenado(o, 50)),
    p95_ms: r1(percentilOrdenado(o, 95)),
    p99_ms: r1(percentilOrdenado(o, 99)),
    pior_ms: r1(o[o.length - 1]),
    acima_17: r3(o.filter((x) => x > 17).length / o.length),
    acima_34: r3(o.filter((x) => x > 34).length / o.length),
  };
}

/** O FPS médio e o do 1 % pior de uma medida. */
export function fpsDe(q: Pick<ResumoMapa, 'media_ms' | 'p99_ms'>): { fps: number; fps_1pc: number } {
  return { fps: r1(1000 / Math.max(1e-3, q.media_ms)), fps_1pc: r1(1000 / Math.max(1e-3, q.p99_ms)) };
}

/** Por que a cena não é a que se queria medir (`null`: é). `longe` em metros. */
export function cenaErrada(e: EstacaoEnsaio, custo: CustoCena, longe: number, semPronto: boolean, tem: Readonly<Record<string, unknown>>): string | null {
  if (semPronto) return 'a cena não terminou de carregar';
  if (longe > LONGE_M) return `ela ficou a ${Math.round(longe)} m do lugar`;
  for (const [pede, leitura, nome] of MOTIVOS_DA_CENA) if (e.cena[pede] && !tem[leitura]) return `a cena está sem ${nome}`;
  const fora = (v: number, quer: number): boolean => (e.leve ? v > quer : v < quer);
  const k = (n: number): string => `${Math.round(n / 1000)} mil`;
  if (fora(custo.triangulos, e.esperado.triangulos)) return `${k(custo.triangulos)} triângulos (esperado: ${e.leve ? 'até' : 'ao menos'} ${k(e.esperado.triangulos)})`;
  if (fora(custo.chamadas, e.esperado.chamadas)) return `${custo.chamadas} chamadas (esperado: ${e.leve ? 'até' : 'ao menos'} ${e.esperado.chamadas})`;
  return null;
}
/** O que a cena pede, onde a leitura dela aparece e o nome no aviso. */
const MOTIVOS_DA_CENA = [['fogo', 'queimando', 'fogo'], ['vagalumes', 'vagalumes', 'vagalumes'], ['poca', 'poca', 'poça'], ['cheia', 'cheia_m', 'a cheia']] as const;
/** Mais longe que isto (m) ela não está na estação. */
const LONGE_M = 2;

/** O que a tela mostrou num lugar: o ritmo firme, quase nele, ou abaixo. */
export type Segurou = 'sim' | 'quase' | 'não';
/** Firme: 95% dos quadros no ritmo. Sem isso, com a média ainda nele, é quase. */
export const seguraORitmo = (q: Pick<ResumoMapa, 'media_ms' | 'p95_ms'>, ritmo: Ritmo = RITMOS[60]): Segurou =>
  (q.p95_ms <= ritmo.seguraMs ? 'sim' : 1000 / Math.max(1e-3, q.media_ms) >= ritmo.caiuFps ? 'quase' : 'não');

/** Do lugar que mais perde quadros (a parte deles) para o que menos perde; no empate, o mais lento antes. As medidas sem quadro ficam de fora. */
export function doPiorAoMelhor<T extends { quadro: ResumoMapa | null; perdidos: Pick<PerdidosDaEstacao, 'perdidos'> | null }>(medidas: readonly T[]): (T & { quadro: ResumoMapa })[] {
  const perde = (m: T & { quadro: ResumoMapa }): number => (m.perdidos?.perdidos ?? 0) / m.quadro.quadros;
  return medidas.filter((m): m is T & { quadro: ResumoMapa } => m.quadro !== null).sort((a, b) => perde(b) - perde(a) || b.quadro.media_ms - a.quadro.media_ms);
}

export interface EtapaMedida { id: string; rotulo: string; dif_ms: number; pct: number; faixa_ms?: [number, number] }
/** Quanto uma parte do desenho pesa num quadro do jogo; `pct` é desse quadro, não do quadro do teste. */
export interface Peso { id: string; rotulo: string; ms: number; pct: number;
  /** Na sombra e nas copas: o custo de um redesenho; `ms` é a média por quadro. */
  por_redesenho_ms?: number;
  /** Só nas copas: `ms` repartido entre a tela e a sombra; `null`: a parte não foi medida, ou não se sabe se custa, e fica fora do `ms`. */
  tela_ms?: number | null;
  sombra_ms?: number | null }

/** Diferença menor que isto (ms) é etapa sem custo, não medida ruim. */
const SEM_CUSTO_MS = 0.5;
/** A faixa cruza o zero e é larga: o teste não sabe se a etapa custa ou poupa. */
export const naoConclui = (e: Pick<EtapaMedida, 'faixa_ms'>): boolean =>
  !!e.faixa_ms && e.faixa_ms[0] <= 0 && e.faixa_ms[1] >= 0 && Math.max(-e.faixa_ms[0], e.faixa_ms[1]) > SEM_CUSTO_MS;

/** A etapa custa mesmo: a que cruza o zero de um bloco a outro é ruído. */
const custa = (e: Pick<EtapaMedida, 'dif_ms' | 'faixa_ms'>): boolean => e.dif_ms > 0 && !(e.faixa_ms && e.faixa_ms[0] <= 0);

/** O que só se paga quando a sombra se refaz; o remendo do lobo é de todo quadro. */
const DO_REDESENHO: ReadonlySet<string> = new Set(['sombra', 'sombra-objetos', 'sombra-copas']);

/** As duas etapas das copas, cada uma com o seu desconto: juntas são uma parte só do quadro. */
const DAS_COPAS = { tela: 'copas-tela', sombra: 'sombra-copas' };

/**
 * As `n` partes que mais pesam num lugar, pela `pct`; a que cruza o zero de um bloco a outro é ruído. O teste refaz a sombra em
 * todo quadro: a dela vale pela fração em que o jogo a refaz (`sombra_refeita`), também na parte das copas e no quadro
 * de que `pct` é a parte. Ela sai das `pct` das etapas, nunca dos ms: cada uma se compara com a referência dela, e o
 * relógio da GPU anda de uma para outra. Sem a etapa `sombra` medida, `pct` é um mínimo.
 * As copas medidas aparecem sempre, mesmo abaixo das `n`: sem a linha, não há antes e depois.
 */
export function oQuePesa(etapas: readonly EtapaMedida[], sombra_refeita: number | null = null, n = 4): Peso[] {
  const pesam = etapas.filter(custa), refeita = sombra_refeita ?? 1;
  // O quadro do jogo, em % do quadro do teste: sem os redesenhos da sombra que só o teste faz.
  const redesenho = Math.max(0, ...pesam.filter((e) => DO_REDESENHO.has(e.id)).map((e) => e.pct)), quadro = (100 - redesenho * (1 - refeita)) / 100;
  const pesos = pesam.map((e): Peso => {
    const refaz = DO_REDESENHO.has(e.id) && sombra_refeita !== null, vezes = refaz ? refeita : 1;
    return { id: e.id, rotulo: e.rotulo, ms: e.dif_ms * vezes, pct: (e.pct * vezes) / quadro, ...(refaz ? { por_redesenho_ms: r1(e.dif_ms) } : {}) };
  });
  const de = (id: string): Peso | undefined => pesos.find((p) => p.id === id), pTela = de(DAS_COPAS.tela), pSombra = de(DAS_COPAS.sombra);
  /** `null`: não medida ou sem conclusão; 0: medida, e não custa. */
  const parte = (id: string): number | null => {
    const e = etapas.find((x) => x.id === id);
    return de(id)?.ms ?? (e === undefined || naoConclui(e) ? null : 0);
  };
  const tela = parte(DAS_COPAS.tela), sombra = parte(DAS_COPAS.sombra);
  const copas: Peso[] = tela === null && sombra === null ? [] : [{
    ...pSombra, id: 'copas', rotulo: 'copas (folhas das árvores)', ms: (tela ?? 0) + (sombra ?? 0), pct: (pTela?.pct ?? 0) + (pSombra?.pct ?? 0),
    tela_ms: tela === null ? null : r1(tela), sombra_ms: sombra === null ? null : r1(sombra),
  }];
  const ordem = [...pesos.filter((p) => p.ms > 0 && p !== pTela && p !== pSombra), ...copas].sort((a, b) => b.pct - a.pct);
  return ordem.filter((p, i) => i < n || p.id === 'copas').map((p) => ({ ...p, ms: r1(p.ms), pct: r1(p.pct) }));
}

/** Um quadro da corrida: o intervalo até o seguinte e o trabalho que mais pesou nele. */
export interface QuadroCorrida { ms: number; trabalho_ms: number; maior: string; maior_ms: number }
/** Coletas de memória: todas (também as pequenas, do que acabou de nascer) e só as grandes, da memória inteira. */
export interface Coletas { todas: number; grandes: number }
/**
 * Entre um quadro e o seguinte: a parada ali começa com o seguinte já marcado, então atrasa a chegada dele e alarga
 * o intervalo dele, não o do quadro que veio antes.
 */
export interface AntesDoQuadro {
  /** Da hora marcada do quadro até ele começar de fato. */
  atraso_ms: number;
  /** Da última chamada GL do quadro anterior até este. */
  depois_gl_ms: number;
  msg_worker: number;
  coletas: Coletas;
}
/** O que se sabe de um quadro perdido na corrida, para achar a causa: o trabalho dele, o que mandou à GPU e o GL. */
export interface DetalheDoEngasgo {
  fases: Record<string, number>;
  programas: number;
  envios: number;
  kb: number;
  buffers: number;
  texturas: number;
  /** O tempo em todas as chamadas GL, as de mais de 0,5 ms, o trecho mais longo sem nenhuma e o que vai da última ao quadro seguinte. */
  gl_ms: number;
  longas: { nome: string; ms: number; programa?: string }[];
  vao: { ms: number; de: string | null; ate: string; programa?: string } | null;
  depois_gl_ms: number;
  /** As etapas da fase `render` (ms); a água dos chunks que entraram na corrida conta em `cena`. */
  desenho: Record<string, number>;
  /** Coletas de memória avisadas até o quadro seguinte e, à parte, as do quadro seguinte: o aviso é uma tarefa, que pode atrasar. */
  coletas: Coletas;
  coletas_depois?: Coletas;
  antes: AntesDoQuadro;
  faltam_chunks: number;
  preparo: string | null;
}
/** As coletas de memória quadro a quadro, e em quantos quadros da corrida houve alguma: sem essa conta, a do engasgo pode ser acaso. */
export class ColetasPorQuadro {
  private readonly soma = { todas: 0, grandes: 0, quadros_com: 0 };

  constructor(private antes: Coletas) {}

  /** No começo de um quadro, com o total até ali: as avisadas desde o começo do anterior. */
  quadro(total: Coletas): Coletas {
    const n = { todas: total.todas - this.antes.todas, grandes: total.grandes - this.antes.grandes };
    this.antes = total;
    this.soma.todas += n.todas;
    this.soma.grandes += n.grandes;
    if (n.todas || n.grandes) this.soma.quadros_com++;
    return n;
  }

  /** O total da corrida. */
  resumo(): Coletas & { quadros_com: number } {
    return { ...this.soma };
  }
}

/** Fora do código do jogo: a espera pela GPU e o navegador; e a coleta de memória, quando houve uma grande no intervalo. */
export const FORA_DO_JOGO = 'desenho na GPU e navegador';
export const COLETA = 'coleta de memória';

/** O que houve na parada antes do quadro, que alarga o intervalo dele. */
type ParadaAntes = Pick<AntesDoQuadro, 'msg_worker' | 'coletas'>;
/**
 * A causa de um quadro perdido: a fase que mais trabalhou ou, se quase tudo passou fora dela, o que apareceu no intervalo
 * (`gc_grande`: quantas coletas, não ms) e na parada antes dele.
 */
function culpadoDe(q: QuadroCorrida, { msg_worker = 0, gc_grande = 0 }: Readonly<Record<string, number>> = {}, antes: ParadaAntes | null = null): string {
  const fora = q.ms - q.trabalho_ms;
  if (fora <= q.trabalho_ms) return q.maior;
  return (msg_worker + (antes?.msg_worker ?? 0)) * 2 >= fora ? 'msg_worker' : gc_grande || antes?.coletas.grandes ? COLETA : FORA_DO_JOGO;
}

/** Travada: o jogo parou por três quadros do ritmo ou mais. Os 2,75 ficam entre dois quadros de qualquer tela: 2,5 são cinco dela a 60 ou 120 Hz, e o tremor decidiria. */
export const travadaMs = (ritmo: Pick<Ritmo, 'fps'>): number => 2750 / ritmo.fps;
/** Pelo ms que se guarda: o total e a lista contam os mesmos. */
const ehTravada = (ms: number, ritmo: Ritmo): boolean => r1(ms) > travadaMs(ritmo);

/** Um quadro perdido de uma estação: quando, o trabalho dele e o do anterior, e o que ainda se montava. */
export interface QuadroPerdido extends QuadroCorrida {
  /** Desde o começo da medição (ms). */
  t_ms: number;
  culpado: string;
  trabalho_antes_ms: number;
  fases: Record<string, number>;
  antes: ParadaAntes;
  /** Chunks por montar e a janela seguinte em preparo naquele instante. */
  faltam_chunks: number;
  preparo: string | null;
}
export interface PerdidosDaEstacao { perdidos: number; travadas: number; culpado: string | null; quadros: QuadroPerdido[] }
/** Quadros perdidos guardados por estação; os outros só contam. */
const PERDIDOS_MAX = 60;

/**
 * Os quadros perdidos do jogo normal de uma estação: os que passam de `perdidoMs` do ritmo, também onde todos passam.
 * `detalhe` só é chamado neles.
 */
export class Perdidos {
  private readonly quadros: QuadroPerdido[] = [];
  private readonly vezes = new Map<string, number>();
  private n = 0;
  private travadas = 0;
  private t = 0;
  private antes = 0;

  constructor(private readonly ritmo: Ritmo = RITMOS[60]) {}

  quadro(q: QuadroCorrida, detalhe: () => Pick<QuadroPerdido, 'fases' | 'antes' | 'faltam_chunks' | 'preparo'>): void {
    this.t += q.ms;
    if (ehTravada(q.ms, this.ritmo)) this.travadas++;
    if (q.ms > this.ritmo.perdidoMs && ++this.n <= PERDIDOS_MAX) {
      const d = detalhe(), culpado = culpadoDe(q, d.fases, d.antes);
      this.vezes.set(culpado, (this.vezes.get(culpado) ?? 0) + 1);
      this.quadros.push({ t_ms: Math.round(this.t), culpado, ...q, ms: r1(q.ms), trabalho_ms: r1(q.trabalho_ms), trabalho_antes_ms: r1(this.antes), ...d });
    }
    this.antes = q.trabalho_ms;
  }

  resultado(): PerdidosDaEstacao {
    return { perdidos: this.n, travadas: this.travadas, culpado: [...this.vezes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, quadros: this.quadros };
  }
}

/** Um engasgo da corrida, com o que se sabe dele. */
export interface Engasgo extends QuadroCorrida, DetalheDoEngasgo {
  /** Desde o começo da corrida e desde a última troca de janela (ms; `null`: antes da primeira). */
  t_ms: number;
  desde_troca_ms: number | null;
  /** O índice, em `por_troca`, da troca a que ele se atribui. */
  troca: number | null;
  culpado: string;
  trabalho_antes_ms: number;
}

export interface EngasgosCorrida {
  limiar_ms: number;
  trocas: number;
  engasgos: number;
  /** Os quadros fora do ritmo, como nas estações: onde a corrida inteira é lenta, todos se perdem e só os piores são engasgo. */
  perdidos: number;
  /** Os que passam de `travadaMs`. */
  travadas: number;
  /** Engasgos de cada troca: do preparo dela até a metade do caminho para a seguinte. */
  por_troca: number[];
  pior_ms: number;
  /** O que mais pesou nos quadros engasgados, do mais comum ao mais raro. */
  trabalhos: { nome: string; engasgos: number; pior_ms: number }[];
  /** Os `PERDIDOS_MAX` primeiros engasgos, um a um. */
  quadros: Engasgo[];
}

/** Os engasgos da corrida por troca de janela; `trocas`: os índices dos quadros em que a janela trocou; `detalhes`: por índice, dos quadros perdidos. */
export function engasgosDaCorrida(quadros: readonly QuadroCorrida[], trocas: readonly number[], detalhes: ReadonlyMap<number, DetalheDoEngasgo> = new Map(), ritmo: Ritmo = RITMOS[60]): EngasgosCorrida {
  const ordem = quadros.map((q) => q.ms).sort((a, b) => a - b), limiar = Math.max(ritmo.perdidoMs, ritmo.foraDoRitmo * (percentilOrdenado(ordem, 50) || 0));
  const por = trocas.map(() => 0), nomes = new Map<string, { nome: string; engasgos: number; pior_ms: number }>();
  const lista: Engasgo[] = [];
  let engasgos = 0, t = 0, daTroca: number | null = null, k = 0;
  quadros.forEach((q, i) => {
    const comeco = t;
    t += q.ms;
    while (k < trocas.length && trocas[k] <= i) { daTroca = comeco; k++; }
    if (q.ms <= limiar) return;
    engasgos++;
    const perto = trocas.length ? trocas.reduce((m, x, j) => (Math.abs(x - i) < Math.abs(trocas[m] - i) ? j : m), 0) : null;
    if (perto !== null) por[perto]++;
    const d = detalhes.get(i), nome = culpadoDe(q, d?.fases, d?.antes);
    if (d && lista.length < PERDIDOS_MAX) {
      lista.push({
        t_ms: Math.round(comeco), desde_troca_ms: daTroca === null ? null : Math.round(comeco - daTroca), troca: perto, culpado: nome,
        ...q, ms: r1(q.ms), trabalho_ms: r1(q.trabalho_ms), trabalho_antes_ms: r1(quadros[i - 1]?.trabalho_ms ?? 0),
        ...d, gl_ms: r1(d.gl_ms), longas: d.longas.map((l) => ({ ...l, ms: r1(l.ms) })), vao: d.vao && { ...d.vao, ms: r1(d.vao.ms) }, depois_gl_ms: r1(d.depois_gl_ms),
        antes: { ...d.antes, atraso_ms: r1(d.antes.atraso_ms), depois_gl_ms: r1(d.antes.depois_gl_ms), msg_worker: r1(d.antes.msg_worker) },
      });
    }
    const n = nomes.get(nome) ?? { nome, engasgos: 0, pior_ms: 0 };
    nomes.set(nome, { nome, engasgos: n.engasgos + 1, pior_ms: Math.max(n.pior_ms, r1(q.ms)) });
  });
  return {
    limiar_ms: r1(limiar), trocas: trocas.length, engasgos, perdidos: quadros.filter((q) => q.ms > ritmo.perdidoMs).length, travadas: quadros.filter((q) => ehTravada(q.ms, ritmo)).length, por_troca: por, pior_ms: r1(ordem[ordem.length - 1] ?? 0),
    trabalhos: [...nomes.values()].sort((a, b) => b.engasgos - a.engasgos || b.pior_ms - a.pior_ms),
    quadros: lista,
  };
}

/** Uma travada do TESTE GERAL: onde (`null`: na corrida), quando, quanto e por quê. */
export interface Travada { estacao: string | null; t_ms: number; ms: number; culpado: string; desde_troca_ms: number | null }
/** As travadas guardadas da rodada, da maior para a menor; `total`: também as que passaram do que cada lugar guarda. */
export function travadasDe(lugares: readonly { estacao: string; perdidos: PerdidosDaEstacao | null }[], corrida: Pick<EngasgosCorrida, 'travadas' | 'quadros'> | null, ritmo: Ritmo = RITMOS[60]): { total: number; quais: Travada[] } {
  const quais = [
    ...lugares.flatMap(({ estacao, perdidos }) => (perdidos?.quadros ?? []).map((q): Travada => ({ estacao, t_ms: q.t_ms, ms: q.ms, culpado: q.culpado, desde_troca_ms: null }))),
    ...(corrida?.quadros ?? []).map((q): Travada => ({ estacao: null, t_ms: q.t_ms, ms: q.ms, culpado: q.culpado, desde_troca_ms: q.desde_troca_ms })),
  ].filter((t) => ehTravada(t.ms, ritmo)).sort((a, b) => b.ms - a.ms);
  return { total: lugares.reduce((s, l) => s + (l.perdidos?.travadas ?? 0), corrida?.travadas ?? 0), quais };
}

/** A carga fixa no começo e no fim das etapas da GPU num lugar (ms); `null`: não mediu. */
export interface CargaDoTeste { inicio: number | null; fim: number | null }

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
