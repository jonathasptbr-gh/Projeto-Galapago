/**
 * FPS POTENCIAL: quantos quadros caberiam por segundo sem o teto da tela, pelo lado que
 * demora mais: a CPU (o trabalho do quadro) ou a GPU. É a folga da META do contrato, no aparelho
 * já quente.
 *
 * A GPU se mede em RAJADA: o mesmo quadro desenhado `RAJADA` vezes seguidas contra uma vez só. Um
 * desenho sozinho até ler 1 pixel é latência: soma o envio na CPU, a sincronização e a GPU em
 * relógio baixo (quem segura 60 fps chega a marcar 51 ms). Na diferença a parte fixa se cancela,
 * e sobra quanto custa cada quadro a mais com ela ocupada.
 */
import { percentilOrdenado } from './estatistica';
import { clamp01 } from './rng';

/** O quadro de 60 fps (ms). */
const QUADRO_MS = 1000 / 60;
/** A meta (AGENTS.md, Meta de folga): no jogo comum e nos piores lugares; abaixo de `VERMELHO` nem os 60 têm folga. */
export const META_COMUM = 90;
export const META_PIOR = 75;
const VERMELHO = 66;

/** Desenhos seguidos na rajada longa. */
export const RAJADA = 5;
/** ms por quadro, do tempo de 1 desenho e do de `n` seguidos. */
export const custoDaRajada = (um: number, varios: number, n = RAJADA): number => Math.max(0, (varios - um) / (n - 1));

/** Passes de sombra do sol até um instante e quantos refizeram o mapa inteiro. */
export interface PassesDeSombra { passes: number; refeitas: number }
/** Em que fração dos passes entre os dois instantes o jogo refez a sombra inteira; `null`: nenhum passe (sem sombra do sol). */
export function fracaoRefeita(antes: PassesDeSombra, depois: PassesDeSombra): number | null {
  const passes = depois.passes - antes.passes;
  return passes > 0 ? clamp01((depois.refeitas - antes.refeitas) / passes) : null;
}

/** Uma rajada: os ms por desenho e se a sombra foi refeita em todos os desenhos a mais ou em nenhum. */
export interface AmostraRajada { ms: number; comSombra: boolean }
/**
 * A GPU na fração em que o jogo refaz a sombra: um redesenho é a diferença entre as rajadas com ele e
 * sem ele, e cada par de rajadas vai para a fração. Sortear quantas refazer arredondaria na mediana.
 */
export function gpuNaFracao(amostras: readonly AmostraRajada[], fracao: number | null): { serie: number[]; redesenho_ms: number | null } {
  const de = (comSombra: boolean): number[] => emPares(amostras.filter((a) => a.comSombra === comSombra).map((a) => a.ms));
  const mediana = (v: readonly number[]): number => percentilOrdenado([...v].sort((a, b) => a - b), 50);
  const sem = de(false), com = de(true);
  if (fracao === null || !sem.length || !com.length) return { serie: sem, redesenho_ms: null };
  const redesenho = Math.max(0, mediana(com) - mediana(sem));
  return { serie: [...sem.map((ms) => ms + fracao * redesenho), ...com.map((ms) => ms - (1 - fracao) * redesenho)], redesenho_ms: redesenho };
}

/** O que a tela mostrou no mesmo lugar (ms entre quadros). */
export interface NaTela { media_ms: number; p95_ms: number }
/** 95% dos quadros até aqui (ms): segurou os 60, e um engasgo solto não muda isso. Acima, e com a média abaixo de `CAIU` FPS: caiu. */
const SEGUROU_MS = 1.05 * QUADRO_MS, CAIU = 57;
/** Medida até 10% abaixo da tela ainda concorda com ela. */
const CONCORDA = 0.9;

/** Junta as amostras duas a duas (a rajada longa antes e a longa depois): o viés da ordem se cancela. */
export const emPares = (v: readonly number[]): number[] => (v.length < 2 ? [...v] : Array.from({ length: v.length >> 1 }, (_, i) => (v[2 * i] + v[2 * i + 1]) / 2));

export type Cor = 'verde' | 'amarelo' | 'vermelho' | 'incerto';
export interface Potencial {
  /** ms por quadro: a mediana e os 5% piores de cada lado; `null` sem medida da GPU. */
  cpu_ms: number;
  cpu_p95_ms: number;
  gpu_ms: number | null;
  gpu_p95_ms: number | null;
  gargalo: 'CPU' | 'GPU';
  /** FPS potencial mediano e o dos piores momentos (p95 dos quadros da CPU e das rajadas da GPU). */
  fps: number;
  fps_5pc: number;
  /** Quanto do quadro de 60 fps sobra (%); negativo, não cabe. */
  folga_pct: number;
  /** O FPS potencial como medido, antes de `fps` ser posto de acordo com a tela. */
  medido_fps: number;
  /** A medida contradisse a tela: ela segurou 60 (medida incerta), caiu de 60 com a medida acima, ou caiu menos do que a medida diz (`abaixo`); `null`: concordam. */
  contradiz: 'segurou' | 'caiu' | 'abaixo' | null;
}

/** A trava: o potencial nunca fica abaixo do que a tela mostrou, nem acima de 60 onde ela caiu. */
export function deAcordoComATela(medido: number, tela: NaTela | null): { fps: number; contradiz: Potencial['contradiz'] } {
  if (!tela) return { fps: medido, contradiz: null };
  const real = 1000 / Math.max(tela.media_ms, 1e-3), segurou = tela.p95_ms <= SEGUROU_MS;
  const piso = segurou ? Math.max(60, real) : real;
  if (medido < piso) return { fps: piso, contradiz: medido >= CONCORDA * piso ? null : segurou ? 'segurou' : 'abaixo' };
  return !segurou && real < CAIU && medido > 60 ? { fps: 60, contradiz: 'caiu' } : { fps: medido, contradiz: null };
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Das séries de ms por quadro (CPU de todos, GPU da amostra) e do que a tela mostrou; `null` sem nenhum quadro. */
export function potencialDe(cpu: readonly number[], gpu: readonly number[], tela: NaTela | null = null): Potencial | null {
  if (!cpu.length) return null;
  // A rajada que saiu mais curta que o desenho sozinho não mediu nada.
  if (gpu.length && percentilOrdenado([...gpu].sort((a, b) => a - b), 50) <= 0) gpu = [];
  const pc = (v: readonly number[], p: number): number | null => (v.length ? percentilOrdenado([...v].sort((a, b) => a - b), p) : null);
  const [c, c95, g, g95] = [pc(cpu, 50)!, pc(cpu, 95)!, pc(gpu, 50), pc(gpu, 95)], maior = Math.max(c, g ?? 0, 1e-3);
  const medido = 1000 / maior, { fps, contradiz } = deAcordoComATela(medido, tela), piores = 1000 / Math.max(c95, g95 ?? 0, 1e-3);
  return {
    cpu_ms: r1(c), cpu_p95_ms: r1(c95), gpu_ms: g === null ? null : r1(g), gpu_p95_ms: g95 === null ? null : r1(g95),
    gargalo: (g ?? 0) > c ? 'GPU' : 'CPU',
    fps: r1(fps), fps_5pc: r1(Math.min(fps, tela ? Math.max(piores, 1000 / Math.max(tela.p95_ms, 1e-3)) : piores)),
    folga_pct: r1(100 * (1 - 60 / fps)), medido_fps: r1(medido), contradiz,
  };
}

/** Verde na meta do lugar, vermelho abaixo de `VERMELHO`, amarelo no meio; sem cor quando a medida é incerta ou falta a da GPU. */
export function corDaMeta({ fps, contradiz, gpu_ms }: Pick<Potencial, 'fps' | 'contradiz' | 'gpu_ms'>, meta: number): Cor {
  if (contradiz === 'segurou' || gpu_ms === null) return 'incerto';
  // Pelo número inteiro, o que a tela mostra.
  const v = Math.round(fps);
  return v >= meta ? 'verde' : v < VERMELHO ? 'vermelho' : 'amarelo';
}

/*
 * O RELÓGIO DA GPU. O do celular varia quase duas vezes sozinho, então o mesmo quadro mede 22 ou 39 ms. A
 * carga fixa (`carga_gpu`), medida junto, leva sempre o mesmo trabalho: o tempo dela é a régua. O relógio
 * pleno sai das menores cargas da rodada. A CPU não se corrige. A parte do quadro que espera pela memória não segue
 * este relógio, mas a conta a encolhe junto: com ele baixo, o corrigido sai otimista.
 */

/** O tempo da carga (ms) numa série de amostras: aos pares, como a rajada, sem o par em que uma não mediu; `null` sem nenhum. */
export function cargaDe(amostras: readonly number[]): number | null {
  const v = emPares(amostras.map((x) => (x > 0 ? x : Number.NaN))).filter((x) => x > 0).sort((a, b) => a - b);
  return v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : null;
}
/** O relógio pleno: a segunda menor carga (com muitas, a dos 5% menores), para medida ruim não virar a régua de todas; com menos de três, a menor. */
export function cargaPlena(cargas: readonly (number | null | undefined)[]): number | null {
  const v = cargas.filter((x): x is number => !!x).sort((a, b) => a - b);
  return v.length ? v[v.length < 3 ? 0 : Math.max(1, Math.floor(v.length / 20))] : null;
}
/** O relógio de uma medida, em partes do pleno; passa de 1 na que pegou o relógio mais alto que ele, para todas ficarem na mesma régua. */
export const relogioDe = (carga: number | null | undefined, plena: number | null): number | null => (carga && plena ? plena / carga : null);

/** Desta fração do pleno para cima o relógio está cheio: só entre medidas assim a GPU se compara de uma rodada a outra. */
export const RELOGIO_CHEIO = 0.88;
export const estaCheio = (carga: number | null | undefined, plena: number | null): boolean => (relogioDe(carga, plena) ?? 0) >= RELOGIO_CHEIO;

/**
 * Leva a GPU ao relógio cheio antes de medir: quem chama desenha a carga fixa sem pausa, em blocos, e pergunta a
 * cada um se já dá. O pleno é o melhor que a rodada viu; sem nada visto, espera a carga parar de cair.
 */
export class AquecedorGpu {
  private readonly vistas: number[] = [];
  private inicio = 0;
  private minimoMs = 0;
  private cheios = 0;
  private parados = 0;
  /** A carga em que a contagem de parados começou: contra a do bloco anterior, a subida devagar pareceria parada. */
  private fundo = Infinity;
  private anterior = 0;
  ativo = false;

  constructor(private readonly tetoMs: number) {}

  comecar(agora: number): void {
    this.inicio = agora;
    this.minimoMs = this.vistas.length ? 0 : PRIMEIRA_MS;
    this.cheios = this.parados = this.anterior = 0;
    this.fundo = Infinity;
    this.ativo = true;
  }

  parar(): void {
    this.ativo = false;
  }

  /** Uma carga medida em qualquer ponto da rodada: a régua melhora com ela. */
  ver(carga: number | null): void {
    if (carga) this.vistas.push(carga);
  }

  /** O bloco que acabou em `agora`: `false` quando a GPU chegou lá, parou abaixo ou o teto passou. */
  bloco(agora: number, carga: number | null): boolean {
    this.ver(carga);
    // A carga que ainda cai é o relógio subindo: não é o cheio, mesmo que passe da régua.
    this.cheios = estaCheio(carga, this.plena) && carga! > this.anterior * PAROU ? this.cheios + 1 : 0;
    const desceu = (carga ?? Infinity) < this.fundo * PAROU;
    if (desceu) this.fundo = carga!;
    this.parados = desceu || this.cheios ? 0 : this.parados + 1;
    this.anterior = carga ?? 0;
    const s = agora - this.inicio;
    this.ativo = s < this.tetoMs && this.parados < BLOCOS_PARADOS && (this.cheios < BLOCOS_CHEIOS || s < this.minimoMs);
    return this.ativo;
  }

  get plena(): number | null {
    return cargaPlena(this.vistas);
  }

  get chegou(): boolean {
    return this.cheios >= BLOCOS_CHEIOS;
  }
}
/** Blocos seguidos no relógio cheio para acreditar nele, e quanto a primeira vez espera (ms): sem régua, qualquer relógio parado parece o cheio. */
const BLOCOS_CHEIOS = 2, PRIMEIRA_MS = 1500;
/** Blocos seguidos abaixo do cheio sem subir: o aparelho não vai mais longe, e insistir só esquenta. */
const BLOCOS_PARADOS = 4;
/** Um bloco menor que esta parte do anterior: a carga ainda cai. */
const PAROU = 0.95;

/** Uma rajada do quadro, o desenho sozinho dela e a carga medida logo depois (ms). */
export interface RajadaComCarga extends AmostraRajada { um: number; carga: number }
/**
 * As rajadas que valem, de `quer` pedidas: os pares (a longa antes e a longa depois) com o relógio cheio, tantos com a
 * sombra refeita quanto sem ela. `bastam`: há pares cheios que cheguem. Sem isso ficam os de relógio mais alto.
 */
export function escolherRajadas(todas: readonly RajadaComCarga[], plena: number | null, quer: number): { usar: RajadaComCarga[]; bastam: boolean } {
  const pares = Array.from({ length: todas.length >> 1 }, (_, i) => {
    const par = [todas[2 * i], todas[2 * i + 1]];
    return { i, par, carga: cargaDe(par.map((a) => a.carga)) ?? Infinity };
  });
  const porTipo = Math.max(1, Math.ceil(quer / 4)), tipos = [false, true].map((com) => pares.filter((p) => p.par[0].comSombra === com));
  const cheios = tipos.map((t) => t.filter((p) => estaCheio(p.carga, plena))), bastam = cheios.every((t) => t.length >= porTipo);
  const usar = bastam ? cheios.flat() : tipos.flatMap((t) => [...t].sort((a, b) => a.carga - b.carga).slice(0, porTipo));
  return { usar: usar.sort((a, b) => a.i - b.i).flatMap((p) => p.par), bastam };
}

export interface NoRelogioPleno {
  gpu_ms: number;
  /** O FPS potencial que a tela mostra e o sem a trava dela, como `fps` e `medido_fps`. */
  fps: number;
  medido_fps: number;
}
/** O potencial com a GPU no relógio pleno: só a parte dela muda. A trava da tela segue valendo como piso. */
export function noRelogioPleno(p: Potencial, relogio: number | null): NoRelogioPleno | null {
  if (relogio === null || p.gpu_ms === null) return null;
  const gpu = p.gpu_ms * relogio, medido = 1000 / Math.max(p.cpu_ms, gpu, 1e-3);
  // A tela caiu sem a medida saber por quê: o relógio também não explica. O piso só vale onde a tela o pôs.
  return { gpu_ms: r1(gpu), fps: r1(p.contradiz === 'caiu' ? p.fps : p.fps > p.medido_fps ? Math.max(p.fps, medido) : medido), medido_fps: r1(medido) };
}

/** As etapas de um desenho na CPU, em ordem; o espelho é o alvo das plantas refletidas, antes da cena; a água é a parte dela dentro da cena, e `pos` tudo o que vem depois dela. */
export const ETAPAS_DO_DESENHO = ['espelho', 'matrizes', 'cortes', 'percurso', 'sombra', 'cena', 'agua', 'pos'] as const;
const N_ETAPAS = ETAPAS_DO_DESENHO.length;
/** Desenhos num mesmo regime: a mediana, a média e a média de cada etapa (somam `media_ms`). */
export interface RegimeCpu { desenhos: number; ms: number; media_ms: number; etapas: Record<(typeof ETAPAS_DO_DESENHO)[number], number> }
export const r2 = (v: number): number => Math.round(v * 100) / 100;

/** Os tempos de cada desenho, um valor por etapa, seguidos; `null` sem nenhum. */
export function resumirRegime(etapas: readonly number[]): RegimeCpu | null {
  const n = Math.floor(etapas.length / N_ETAPAS);
  if (!n) return null;
  const totais = Array.from({ length: n }, (_, k) => etapas.slice(k * N_ETAPAS, (k + 1) * N_ETAPAS).reduce((s, v) => s + v, 0));
  const media = ETAPAS_DO_DESENHO.map((_, e) => totais.reduce((s, _t, k) => s + etapas[k * N_ETAPAS + e], 0) / n);
  return {
    desenhos: n, ms: r2(percentilOrdenado([...totais].sort((a, b) => a - b), 50)), media_ms: r2(media.reduce((s, v) => s + v, 0)),
    etapas: Object.fromEntries(ETAPAS_DO_DESENHO.map((nome, e) => [nome, r2(media[e])])) as RegimeCpu['etapas'],
  };
}

/** O mesmo quadro parado, com a sombra refeita, um por quadro da tela (`no_ritmo`) ou sem pausa (`seguidos`); `vazio`: com o GL sem fazer nada. */
export interface RegimesCpu { no_ritmo: RegimeCpu | null; seguidos: RegimeCpu | null; vazio_no_ritmo: RegimeCpu | null; vazio_seguidos: RegimeCpu | null }
export interface LeituraCpu {
  /** Quantas vezes o desenho custa mais no ritmo da tela do que sem pausa: relógio e cache. O do JS não tem driver nem fila. */
  relogio_x: number | null;
  relogio_js_x: number | null;
  /** O que o GL (driver e espera pela fila) soma ao JS (ms), sem pausa e no ritmo da tela. */
  gl_seguidos_ms: number | null;
  gl_no_ritmo_ms: number | null;
}
export function lerRegimes(r: RegimesCpu): LeituraCpu {
  const vezes = (a: RegimeCpu | null, b: RegimeCpu | null): number | null => (a && b && b.ms > 0 ? r2(a.ms / b.ms) : null);
  const menos = (a: RegimeCpu | null, b: RegimeCpu | null): number | null => (a && b ? r2(a.ms - b.ms) : null);
  return {
    relogio_x: vezes(r.no_ritmo, r.seguidos), relogio_js_x: vezes(r.vazio_no_ritmo, r.vazio_seguidos),
    gl_seguidos_ms: menos(r.seguidos, r.vazio_seguidos), gl_no_ritmo_ms: menos(r.no_ritmo, r.vazio_no_ritmo),
  };
}
