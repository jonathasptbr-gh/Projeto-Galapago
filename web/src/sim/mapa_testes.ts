/**
 * MAPA DE TESTES: o roteiro (puro) e as contas do resultado.
 *
 * O mundo de ensaio, as estações e os tempos vêm de `dados/mapa_testes.json`. As estações
 * são os piores lugares do mundo para o desenho, achados por medida
 * (`bench/piores_lugares.mjs`), cada uma com a sua cena (clima, mês, hora, zoom, fogo, poça),
 * e um lugar leve de referência. O roteiro: cada estação parada, a corrida que troca de
 * janela, o TESTE DE GPU nas piores e, no fim, a primeira estação de novo (o que ela perdeu é
 * o calor do aparelho). Quem executa é `mapa_testes_view.ts`.
 */
import { percentilOrdenado } from './estatistica';
import { estaCheio, noRelogioPleno, relogioDe, type NoRelogioPleno, type Potencial } from './potencial';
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
  /** Até quanto a GPU leva para chegar ao relógio cheio antes de cada amostra dela e de cada TESTE DE GPU (s). */
  aquecer_gpu_s: number;
}

/** O TESTE DE GPU numa estação: as etapas, na ordem, até `teto_s` (sem ele, o `gpu_teto_s` da versão), em `blocos` ABBA, esperando até `pronto_s` por um programa novo (sem eles, os do teste). */
export interface GpuEnsaio { estacao: string; etapas: string[]; teto_s?: number; blocos?: number; pronto_s?: number }

/**
 * FPS REAL SEM LIMITE: quanto roda em cada lugar (`medir_s`); `depois`: o possível se mede de novo no fim, já quente.
 * `rodadas`: o roteiro inteiro se repete tantas vezes, cada uma numa ordem (`ordemDaRodada`): é o MAPA DE ESTRESSE.
 * `quente`: as rodadas se medem com o aparelho já quente (`QuenteEnsaio`).
 */
export interface VazaoEnsaio { acalmar_s: number; trecho_s: number; trecho_quadros: number; rodadas?: number; quente?: QuenteEnsaio; estacoes: { estacao: string; medir_s: number; depois?: boolean }[] }

/** Quando a medida firma, como no `CaudaFirme` do plano, em segundos e %; sem `fps_pct`, o FPS não importa. */
export interface FirmeEnsaio { trechos: number; fps_pct?: number; carga_pct: number; max_s: number }
/**
 * Medir quente: uma rodada fria primeiro (parada e `fria_s` sem limite, sem margem), depois `aquecer` (o jogo sem limite numa estação,
 * no mínimo `min_s`, até a carga fixa da GPU parar), e então as rodadas, só sem limite, cada visita até `firme`.
 */
export interface QuenteEnsaio { fria_s: number; aquecer: FirmeEnsaio & { estacao: string; trecho_s: number; min_s: number }; firme: FirmeEnsaio }

/** Uma estação do MAPA DE ESTRESSE: um lugar que já é estação (`lugar`), com outra cena, a pior daquele tipo de peso. */
export interface EstacaoDeEstresse extends Pick<EstacaoEnsaio, 'id' | 'rotulo' | 'cena' | 'por_que' | 'esperado'> { lugar: string }

/** `agua` é o teste da água, do chão e das copas, só com o TESTE DE GPU; `real` é o FPS REAL SEM LIMITE, com roteiro próprio; `estresse` é o MAPA DE ESTRESSE, o FPS real em rodadas; `curto`, `realCurto` e `estresseCurto` são os da prova no navegador. */
export type Versao = 'completo' | 'rapido' | 'agua' | 'curto' | 'real' | 'realCurto' | 'estresse' | 'estresseCurto';

/** O que muda de uma versão do roteiro para a outra. */
export interface VersaoEnsaio {
  /** Onde se mede o jogo normal; sem nenhuma, o roteiro é só o TESTE DE GPU. */
  estacoes: string[];
  corrida: boolean;
  gpu: GpuEnsaio[];
  gpu_teto_s: number;
  /** Quanto a primeira estação espera a mais antes de medir (s): o aparelho acabou de abrir o mundo. */
  descanso_s?: number;
  tempos: TemposEnsaio;
  max_quadros_corrida?: number;
  vazao?: VazaoEnsaio;
}

export interface ConfigMapaTestes {
  formato: number;
  semente: number;
  /** SUB-BOSQUE fixo no ensaio (1–3; o chão da mata, FL1). */
  sub_bosque: number;
  /** `param` das opções de TESTES DA VERSÃO ligadas no ensaio (as outras ficam no padrão do código). */
  opcoes: string[];
  estacoes: EstacaoEnsaio[];
  /** As estações só do MAPA DE ESTRESSE. */
  estresse: EstacaoDeEstresse[];
  corrida: CorridaEnsaio;
  versoes: Record<Versao, VersaoEnsaio>;
}

/** Um passo do roteiro. */
export type PassoMapa =
  | { tipo: 'estacao'; estacao: EstacaoEnsaio; tempos: TemposEnsaio; repete?: boolean }
  | { tipo: 'corrida'; corrida: CorridaEnsaio; tempos: TemposEnsaio }
  | { tipo: 'gpu'; estacao: EstacaoEnsaio; tempos: TemposEnsaio; etapas: string[]; teto_s: number; blocos?: number | undefined; pronto_s?: number | undefined }
  | { tipo: 'vazao'; estacao: EstacaoEnsaio; tempos: TemposEnsaio; plano: PlanoVazao; rodada?: number; papel?: PapelDaVazao };
/**
 * Na medida que espera firmar, o sol não sai do lugar da cena: o relógio do jogo anda 1 h em 16 s, e uma visita de 20 s
 * acabaria com outra sombra. Passando disto (h) da hora da cena, a hora volta a ela.
 */
export const HORA_SEGURA = 0.125;
export const saiuDaHora = (agora: number, daCena: number): boolean => (((agora - daCena) % 24) + 24) % 24 >= HORA_SEGURA;
/** No roteiro que mede quente: a visita da rodada fria e o aquecimento; sem papel, a visita vale no resultado. */
export type PapelDaVazao = 'fria' | 'aquecer';

/** Todas as estações: as dos piores lugares e as do MAPA DE ESTRESSE, cada uma no lugar da estação que ela cita. */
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
  if (![1, 2, 3].includes(cfg.sub_bosque)) erros.push('sub_bosque');
  if (ids.size !== cfg.estacoes.length + cfg.estresse.length) erros.push('estação repetida ou sem lugar');
  for (const e of [...todas, cfg.corrida]) if (![e.x, e.z, e.yaw].every(Number.isFinite) || !e.cena?.clima) erros.push(`estação ${e.id}`);
  for (const e of todas) if (!(e.esperado?.chamadas > 0 && e.esperado.triangulos > 0)) erros.push(`esperado de ${e.id}`);
  if (!cfg.corrida.ate.length) erros.push('corrida sem pontos');
  for (const [nome, v] of Object.entries(cfg.versoes)) {
    if (!v.estacoes.length && !v.gpu.length) erros.push(`${nome} sem estações`);
    for (const id of [...v.estacoes, ...v.gpu.map((g) => g.estacao)]) if (!ids.has(id)) erros.push(`${nome}: ${id}`);
    for (const g of v.gpu) if (!g.etapas.length || new Set(g.etapas).size !== g.etapas.length) erros.push(`${nome}: etapas de ${g.estacao}`);
    const reais = v.vazao?.estacoes.map((e) => e.estacao);
    if (reais && (reais.join() !== v.estacoes.join() || v.vazao!.estacoes.some((e) => !(e.medir_s >= 0)))) erros.push(`${nome}: vazão`);
    // Nas rodadas não há "de novo": a rodada seguinte já é a mesma estação mais quente.
    const rodadas = v.vazao?.rodadas;
    if (rodadas !== undefined && (!Number.isInteger(rodadas) || rodadas < 2 || rodadas % 2 || v.vazao!.estacoes.some((e) => e.depois))) erros.push(`${nome}: rodadas`);
    const q = v.vazao?.quente, firme = (f: FirmeEnsaio, min_s: number): boolean => Number.isInteger(f.trechos) && f.trechos >= 2 && f.carga_pct > 0 && (f.fps_pct ?? 1) > 0 && f.max_s >= min_s;
    // As rodadas só se medem quentes: frias, o calor de uma rodada para a outra tira mais que a diferença que se procura.
    if (!q !== (rodadas === undefined) || q && !(q.fria_s >= 0 && ids.has(q.aquecer.estacao) && q.aquecer.trecho_s >= 0 && q.aquecer.min_s >= 0 && firme(q.aquecer, q.aquecer.min_s)
      && firme(q.firme, Math.max(...v.vazao!.estacoes.map((e) => e.medir_s))))) erros.push(`${nome}: quente`);
    // ABBA inteiro: com a sobra, a referência e a etapa ficariam em lados diferentes da deriva.
    for (const g of v.gpu) if (g.blocos !== undefined && (g.blocos < 4 || g.blocos % 4)) erros.push(`${nome}: blocos de ${g.estacao}`);
  }
  return erros;
}

/** Os passos, na ordem: as estações, a corrida, o TESTE DE GPU e a primeira estação, se houver, de novo. */
export function montarRoteiro(cfg: ConfigMapaTestes, versao: Versao): PassoMapa[] {
  const v = cfg.versoes[versao], tempos = v.tempos;
  const todas = todasAsEstacoes(cfg);
  const estacao = (id: string): EstacaoEnsaio => {
    const e = todas.find((x) => x.id === id);
    if (!e) throw new Error(`mapa de testes: ${id} não existe`);
    return e;
  };
  const primeira = (i: number): TemposEnsaio => (i ? tempos : { ...tempos, aquecer_s: tempos.aquecer_s + (v.descanso_s ?? 0) });
  if (v.vazao) {
    const { acalmar_s, trecho_s, trecho_quadros, estacoes, rodadas } = v.vazao;
    // O possível, o real e, onde o calor conta, o possível de novo: tudo no mesmo lugar.
    const visita = (e: (typeof estacoes)[number], i: number): PassoMapa[] => [
      { tipo: 'estacao', estacao: estacao(e.estacao), tempos: primeira(i) },
      { tipo: 'vazao', estacao: estacao(e.estacao), tempos, plano: { acalmar_ms: acalmar_s * 1000, trecho_ms: trecho_s * 1000, trecho_quadros, total_ms: e.medir_s * 1000 } },
      ...(e.depois ? [{ tipo: 'estacao', estacao: estacao(e.estacao), tempos, repete: true } as const] : []),
    ];
    const { quente } = v.vazao;
    if (!rodadas || !quente) return estacoes.flatMap(visita);
    const cauda = (f: FirmeEnsaio): CaudaFirme => ({ trechos: f.trechos, fps: f.fps_pct === undefined ? null : f.fps_pct / 100, carga: f.carga_pct / 100, max_ms: f.max_s * 1000 });
    const { aquecer } = quente, plano = { acalmar_ms: acalmar_s * 1000, trecho_ms: trecho_s * 1000, trecho_quadros };
    return [
      // Fria: o possível e o real de cada uma, uma vez, antes de esquentar.
      ...estacoes.flatMap((e, i) => visita({ estacao: e.estacao, medir_s: quente.fria_s }, i).map((p): PassoMapa => (p.tipo === 'vazao' ? { ...p, papel: 'fria' } : p))),
      { tipo: 'vazao', estacao: estacao(aquecer.estacao), tempos, papel: 'aquecer', plano: { ...plano, trecho_ms: aquecer.trecho_s * 1000, total_ms: aquecer.min_s * 1000, firme: cauda(aquecer) } },
      // Quente: só o jogo sem limite, para o aparelho não esfriar entre uma visita e a outra.
      ...Array.from({ length: rodadas }, (_, rodada) => ordemDaRodada(estacoes.length, rodada).map((k): PassoMapa => (
        { tipo: 'vazao', estacao: estacao(estacoes[k].estacao), tempos, rodada, plano: { ...plano, total_ms: estacoes[k].medir_s * 1000, firme: cauda(quente.firme) } }))).flat(),
    ];
  }
  const corrida = { ...cfg.corrida, max_quadros: Math.min(cfg.corrida.max_quadros, v.max_quadros_corrida ?? Infinity) };
  return [
    ...v.estacoes.map((id, i): PassoMapa => ({ tipo: 'estacao', estacao: estacao(id), tempos: primeira(i) })),
    ...(v.corrida ? [{ tipo: 'corrida', corrida, tempos } as const] : []),
    ...v.gpu.map((g, i): PassoMapa => ({ tipo: 'gpu', estacao: estacao(g.estacao), tempos: v.estacoes.length ? tempos : primeira(i), etapas: g.etapas, teto_s: g.teto_s ?? v.gpu_teto_s, blocos: g.blocos, pronto_s: g.pronto_s })),
    ...v.estacoes.slice(0, 1).map((id): PassoMapa => ({ tipo: 'estacao', estacao: estacao(id), tempos, repete: true })),
  ];
}

/** Quanto o roteiro leva no aparelho (s): o que se mede, o teto das etapas e `CHEGADA_S` por teleporte. `desde`: só do passo de índice tal em diante. */
export function duracaoPrevista(cfg: ConfigMapaTestes, versao: Versao, desde = 0): number {
  const passos = montarRoteiro(cfg, versao);
  // No FPS REAL os passos do mesmo lugar são seguidos: só o primeiro espera a janela.
  const onde = (p: PassoMapa | undefined): string | undefined => (p && p.tipo !== 'corrida' ? p.estacao.id : undefined);
  const chega = (i: number): boolean => !cfg.versoes[versao].vazao || onde(passos[i - 1]) !== onde(passos[i]);
  return passos.reduce((s, p, i) => (i < desde ? s : s + (chega(i) ? CHEGADA_S : 0) + p.tempos.aquecer_s + (p.tipo === 'vazao' ? duracaoDoPlano(p.plano) / 1000 : (p.tipo === 'corrida' ? 0 : Math.min(AQUECER_GPU_S, p.tempos.aquecer_gpu_s))
    + (p.tipo === 'estacao' ? p.tempos.medir_s + AMOSTRA_GPU_S + (cfg.versoes[versao].vazao ? 0 : MEDIDA_CPU_S) : p.tipo === 'corrida' ? p.corrida.max_s : p.teto_s))), 0);
}
/** A amostra da GPU no fim de cada estação: tantas rajadas (9 desenhos cada, os 7 da carga fixa e os que seguram o relógio) e o que levam (s, estimado). */
export const RAJADAS_GPU = 16;
const AMOSTRA_GPU_S = 3.4;
/** Até quantas, se o relógio cair no meio: as que saíram com ele baixo se refazem. */
export const RAJADAS_GPU_MAX = 28;
/** O que o aquecimento da GPU costuma levar (s, estimado); o teto é `aquecer_gpu_s`. */
const AQUECER_GPU_S = 1.5;
/** A CPU do desenho no fim de cada estação (`QUADROS_DA_CPU`): ~50 quadros da tela e 42 desenhos sem pausa (s, estimado). */
const MEDIDA_CPU_S = 1.5;
/** Teleporte (a janela chega lá em trocas), chunks e programas da cena, por passo (s; acertado pelos 432 s do completo no S24 Ultra). */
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

/** Da menor folga para a maior (FPS potencial; no empate da trava, o FPS da tela); as medidas sem quadro ficam de fora. */
export function doPiorAoMelhor<T extends { quadro: ResumoMapa | null; potencial: Potencial | null }>(medidas: readonly T[]): (T & { quadro: ResumoMapa; potencial: Potencial })[] {
  return medidas.filter((m): m is T & { quadro: ResumoMapa; potencial: Potencial } => m.quadro !== null && m.potencial !== null).sort((a, b) => a.potencial.fps - b.potencial.fps || b.quadro.media_ms - a.quadro.media_ms);
}

/** Etapas que são pedaço de outra: fora da lista do que mais custa quando a outra foi medida na mesma estação. */
export const PARTE_DE: Readonly<Record<string, string>> = {
  'agua-luz': 'agua', 'agua-enxuta': 'agua', 'agua-lastro': 'agua', 'agua-1-3': 'agua', 'agua-1-4': 'agua', 'agua-troca': 'agua', 'copa-sem-furo': 'copas', 'agua-sem-pocas': 'agua', 'agua-reflexo-ceu': 'agua', 'agua-contato': 'agua', 'agua-movimento': 'agua',
  'agua-sem-refracao': 'agua', 'agua-copia': 'agua', 'agua-espelho': 'agua', 'chao-sem-musgo': 'chao', 'chao-sem-neve': 'chao', 'chao-sem-lama': 'chao', 'chao-sem-folhas': 'chao', 'chao-sem-pedra': 'chao', 'chao-sem-beira': 'chao',
  relevo: 'chao', 'sombra-objetos': 'sombra', 'sombra-copas': 'sombra-objetos', 'sombra-lobo': 'sombra', fxaa: 'passe-final', nitidez: 'passe-final', nevoa: 'passe-final',
  formacoes: 'rochas', 'sub-bosque-fl1': 'plantas',
};
/** Etapas que não tiram um pedaço da cena (trocam a câmera, ou a tiram inteira): fora da mesma lista. */
export const SO_COMPARA: ReadonlySet<string> = new Set(['zoom-perto', 'camera-proxima', 'quadro-vazio']);

export interface EtapaMedida { id: string; rotulo: string; dif_ms: number; pct: number; faixa_ms?: [number, number] }
export interface CustoMedido { id: string; rotulo: string; ms: number; pct: number; estacao: string;
  /** Como medido, quando `ms` está no relógio pleno da GPU. */
  cru_ms?: number;
  /** Só na sombra: o custo de um redesenho; `ms` é a média por quadro. */
  por_redesenho_ms?: number }

/** Diferença menor que isto (ms) é etapa sem custo, não medida ruim. */
const SEM_CUSTO_MS = 0.5;
/** A faixa cruza o zero e é larga: o teste não sabe se a etapa custa ou poupa. */
export const naoConclui = (e: Pick<EtapaMedida, 'faixa_ms'>): boolean =>
  !!e.faixa_ms && e.faixa_ms[0] <= 0 && e.faixa_ms[1] >= 0 && Math.max(-e.faixa_ms[0], e.faixa_ms[1]) > SEM_CUSTO_MS;

/** O que só se paga quando a sombra se refaz; o remendo do lobo é de todo quadro. */
const DO_REDESENHO: ReadonlySet<string> = new Set(['sombra', 'sombra-objetos', 'sombra-copas']);

/**
 * As `n` etapas que mais custam, cada uma na estação em que pesou mais; a que cruza o zero de um bloco a outro é ruído.
 * O teste refaz a sombra em todo quadro: a etapa dela vale pela fração em que o jogo a refaz (`sombra_refeita`).
 * Com `ref_plena_ms` (o quadro no relógio pleno) em todas, as estações se comparam nele: a parte em % não depende do relógio.
 */
export function maisCaras(gpu: readonly { estacao: string; sombra_refeita?: number | null | undefined; ref_plena_ms?: number | null; etapas: readonly EtapaMedida[] }[], n = 5): CustoMedido[] {
  const melhor = new Map<string, CustoMedido>(), noPleno = gpu.every((g) => !g.etapas.length || g.ref_plena_ms);
  for (const g of gpu) {
    const plena = noPleno ? g.ref_plena_ms : null;
    const tem = new Set(g.etapas.map((e) => e.id));
    for (const e of g.etapas) {
      if (SO_COMPARA.has(e.id) || tem.has(PARTE_DE[e.id]) || !(e.dif_ms > 0) || (e.faixa_ms && e.faixa_ms[0] <= 0)) continue;
      const refaz = DO_REDESENHO.has(e.id) && g.sombra_refeita !== undefined, vezes = refaz ? (g.sombra_refeita ?? 0) : 1, dif = plena ? (plena * e.pct) / 100 : e.dif_ms, ms = dif * vezes;
      if (ms > (melhor.get(e.id)?.ms ?? 0)) melhor.set(e.id, { id: e.id, rotulo: e.rotulo, ms: r1(ms), pct: r1(e.pct * vezes), estacao: g.estacao, ...(plena ? { cru_ms: r1(e.dif_ms * vezes) } : {}), ...(refaz ? { por_redesenho_ms: r1(dif) } : {}) });
    }
  }
  return [...melhor.values()].sort((a, b) => b.ms - a.ms).slice(0, n);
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
  /** `null`: o primeiro quadro da corrida. */
  antes: AntesDoQuadro | null;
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

/** Fora do código do jogo: a espera pela GPU, o navegador e a coleta de memória. */
export const FORA_DO_JOGO = 'desenho na GPU e navegador';

const culpadoDe = (q: QuadroCorrida): string => (q.ms - q.trabalho_ms > q.trabalho_ms ? FORA_DO_JOGO : q.maior);

/** Um quadro perdido de uma estação: quando, o trabalho dele e o do anterior, e o que ainda se montava. */
export interface QuadroPerdido extends QuadroCorrida {
  /** Desde o começo da medição (ms). */
  t_ms: number;
  trabalho_antes_ms: number;
  fases: Record<string, number>;
  /** Chunks por montar e a janela seguinte em preparo naquele instante. */
  faltam_chunks: number;
  preparo: string | null;
}
export interface PerdidosDaEstacao { perdidos: number; culpado: string | null; quadros: QuadroPerdido[] }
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
  private t = 0;
  private antes = 0;

  constructor(private readonly ritmo: Ritmo = RITMOS[60]) {}

  quadro(q: QuadroCorrida, detalhe: () => Pick<QuadroPerdido, 'fases' | 'faltam_chunks' | 'preparo'>): void {
    this.t += q.ms;
    if (q.ms > this.ritmo.perdidoMs && ++this.n <= PERDIDOS_MAX) {
      const d = detalhe(), msg = d.fases.msg_worker ?? 0, nome = culpadoDe(q), culpado = nome === FORA_DO_JOGO && msg * 2 >= q.ms - q.trabalho_ms ? 'msg_worker' : nome;
      this.vezes.set(culpado, (this.vezes.get(culpado) ?? 0) + 1);
      this.quadros.push({ t_ms: Math.round(this.t), ...q, ms: r1(q.ms), trabalho_ms: r1(q.trabalho_ms), trabalho_antes_ms: r1(this.antes), ...d });
    }
    this.antes = q.trabalho_ms;
  }

  resultado(): PerdidosDaEstacao {
    return { perdidos: this.n, culpado: [...this.vezes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, quadros: this.quadros };
  }
}

/** Um engasgo da corrida, com o que se sabe dele. */
export interface Engasgo extends QuadroCorrida, DetalheDoEngasgo {
  /** Desde o começo da corrida e desde a última troca de janela (ms; `null`: antes da primeira). */
  t_ms: number;
  desde_troca_ms: number | null;
  /** O índice, em `por_troca`, da troca a que ele se atribui. */
  troca: number | null;
  trabalho_antes_ms: number;
}

export interface EngasgosCorrida {
  limiar_ms: number;
  trocas: number;
  engasgos: number;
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
    const d = detalhes.get(i);
    if (d && lista.length < PERDIDOS_MAX) {
      lista.push({
        t_ms: Math.round(comeco), desde_troca_ms: daTroca === null ? null : Math.round(comeco - daTroca), troca: perto,
        ...q, ms: r1(q.ms), trabalho_ms: r1(q.trabalho_ms), trabalho_antes_ms: r1(quadros[i - 1]?.trabalho_ms ?? 0),
        ...d, gl_ms: r1(d.gl_ms), longas: d.longas.map((l) => ({ ...l, ms: r1(l.ms) })), vao: d.vao && { ...d.vao, ms: r1(d.vao.ms) }, depois_gl_ms: r1(d.depois_gl_ms),
        antes: d.antes && { ...d.antes, atraso_ms: r1(d.antes.atraso_ms), depois_gl_ms: r1(d.antes.depois_gl_ms), msg_worker: r1(d.antes.msg_worker) },
      });
    }
    const nome = culpadoDe(q), n = nomes.get(nome) ?? { nome, engasgos: 0, pior_ms: 0 };
    nomes.set(nome, { nome, engasgos: n.engasgos + 1, pior_ms: Math.max(n.pior_ms, r1(q.ms)) });
  });
  return {
    limiar_ms: r1(limiar), trocas: trocas.length, engasgos, por_troca: por, pior_ms: r1(ordem[ordem.length - 1] ?? 0),
    trabalhos: [...nomes.values()].sort((a, b) => b.engasgos - a.engasgos || b.pior_ms - a.pior_ms),
    quadros: lista,
  };
}

/** A carga fixa no começo e no fim de um TESTE DE GPU (ms); `null`: não mediu. */
export interface CargaDoTeste { inicio: number | null; fim: number | null }
/**
 * O quadro de referência de um TESTE DE GPU no relógio pleno (ms): cada ponta pelo relógio dela, porque ele muda no
 * meio do teste. `refs`: as referências em ordem (a primeira e a última são as das pontas). O envio e a espera fixa da
 * leitura, que não são do relógio, vão juntos na conta: pesam pouco onde a GPU limita.
 */
export function referenciaPlena(refs: readonly { ms: number }[], carga: CargaDoTeste | null | undefined, plena: number | null): number | null {
  if (!refs.length || !carga) return null;
  const pontas = ([[refs[0].ms, carga.inicio], [refs[refs.length - 1].ms, carga.fim]] as const)
    .flatMap(([ms, c]) => { const r = relogioDe(c, plena); return r === null ? [] : [ms * r]; });
  return pontas.length ? r1(pontas.reduce((s, x) => s + x, 0) / pontas.length) : null;
}

/** O que o relógio da GPU diz de uma medida: em que fração do pleno ela foi feita e o potencial nele. */
export interface NoRelogio {
  relogio: number | null;
  corrigido: NoRelogioPleno | null;
  /** A medida saiu no relógio cheio? `null`: não se sabe. */
  relogio_cheio: boolean | null;
  /** A GPU em unidades da carga fixa: compara duas rodadas, mas só as medidas feitas em relógios parecidos. */
  gpu_em_cargas: number | null;
}
export function noRelogio(m: { potencial: Potencial | null; carga_ms: number | null }, plena: number | null): NoRelogio {
  const relogio = relogioDe(m.carga_ms, plena), gpu = m.potencial?.gpu_ms;
  return {
    relogio: relogio === null ? null : Number(relogio.toFixed(3)), relogio_cheio: relogio === null ? null : estaCheio(m.carga_ms, plena), corrigido: m.potencial && noRelogioPleno(m.potencial, relogio),
    gpu_em_cargas: gpu && m.carga_ms ? Number((gpu / m.carga_ms).toFixed(2)) : null,
  };
}

/**
 * O calor: quanto (%) o FPS potencial da primeira estação caiu na repetição do fim, com o aparelho quente. O calor
 * age baixando o relógio; se ele estava mais baixo no começo, a diferença não é calor (`relogio` diz).
 */
export function quedaPorCalor(a: MedidaDoCalor | null, d: MedidaDoCalor | null): { frio: number; quente: number; queda_pct: number; incerto: boolean; relogio: [number, number] | null; corrigido: [number, number] | null } | null {
  const antes = a?.potencial, depois = d?.potencial;
  if (!antes || !depois) return null;
  // Pelo medido: os dois lados com a mesma régua, sem a trava da tela.
  return { frio: antes.medido_fps, quente: depois.medido_fps, queda_pct: r1((100 * (antes.medido_fps - depois.medido_fps)) / antes.medido_fps),
    incerto: [antes, depois].some((p) => p.contradiz === 'segurou' || p.gpu_ms === null),
    relogio: a.relogio && d.relogio ? [a.relogio, d.relogio] : null, corrigido: a.corrigido && d.corrigido ? [a.corrigido.medido_fps, d.corrigido.medido_fps] : null };
}
type MedidaDoCalor = { potencial: Potencial | null } & Partial<Pick<NoRelogio, 'relogio' | 'corrigido'>>;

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
