/**
 * As réguas das medições: a meta de folga, a trava do FPS potencial do registro, o relógio da GPU e as etapas do
 * desenho na CPU.
 */
import { percentilOrdenado } from './estatistica';
import { RITMOS, type Ritmo } from './ritmo_quadros';
import { clamp01 } from './rng';

/** A meta dos piores lugares (AGENTS.md, Meta de folga), com a economia de energia ligada; abaixo de `VERMELHO` nem os 60 têm folga. */
export const META_PIOR = 75;
const VERMELHO = 66;

/** Desenhos seguidos na amostra longa da carga fixa. */
export const RAJADA = 5;
/** ms por desenho, do tempo de 1 e do de `n` seguidos: a parte fixa (envio, sincronização) se cancela. */
export const custoDaRajada = (um: number, varios: number, n = RAJADA): number => Math.max(0, (varios - um) / (n - 1));

/** Passes de sombra do sol até um instante e quantos refizeram o mapa inteiro. */
export interface PassesDeSombra { passes: number; refeitas: number }
/** Em que fração dos passes entre os dois instantes o jogo refez a sombra inteira; `null`: nenhum passe (sem sombra do sol). */
export function fracaoRefeita(antes: PassesDeSombra, depois: PassesDeSombra): number | null {
  const passes = depois.passes - antes.passes;
  return passes > 0 ? clamp01((depois.refeitas - antes.refeitas) / passes) : null;
}

/** O que a tela mostrou no mesmo lugar (ms entre quadros). */
export interface NaTela { media_ms: number; p95_ms: number }

/** Junta as amostras duas a duas (a longa antes e a longa depois): o viés da ordem se cancela. */
const emPares = (v: readonly number[]): number[] => (v.length < 2 ? [...v] : Array.from({ length: v.length >> 1 }, (_, i) => (v[2 * i] + v[2 * i + 1]) / 2));

export type Cor = 'verde' | 'amarelo' | 'vermelho';

/** A trava do FPS potencial do registro: nunca abaixo do que a tela mostrou, nem acima do ritmo (LIMITE DE QUADROS) onde ela caiu dele. */
export function deAcordoComATela(medido: number, tela: NaTela | null, ritmo: Ritmo = RITMOS[60]): number {
  if (!tela) return medido;
  const real = 1000 / Math.max(tela.media_ms, 1e-3), segurou = tela.p95_ms <= ritmo.seguraMs, piso = segurou ? Math.max(ritmo.fps, real) : real;
  if (medido < piso) return piso;
  return !segurou && real < ritmo.caiuFps && medido > ritmo.fps ? ritmo.fps : medido;
}

/** Verde na meta dos piores casos, vermelho abaixo de `VERMELHO`, amarelo no meio; pelo número inteiro, o que a tela mostra. */
export function corDaMeta(fps: number): Cor {
  const v = Math.round(fps);
  return v >= META_PIOR ? 'verde' : v < VERMELHO ? 'vermelho' : 'amarelo';
}

/*
 * O RELÓGIO DA GPU. O do celular varia quase duas vezes sozinho, então o mesmo quadro mede 22 ou 39 ms. A
 * carga fixa (`carga_gpu`), medida junto, leva sempre o mesmo trabalho: o tempo dela é a régua. O relógio
 * pleno sai das menores cargas da rodada. Nenhum resultado se corrige por ele: ele diz se duas medidas se comparam.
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
const RELOGIO_CHEIO = 0.88;
const estaCheio = (carga: number | null | undefined, plena: number | null): boolean => (relogioDe(carga, plena) ?? 0) >= RELOGIO_CHEIO;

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

  /** O bloco que acabou em `agora`: `false` quando a GPU chegou lá, parou abaixo ou o teto passou. */
  bloco(agora: number, carga: number | null): boolean {
    if (carga) this.vistas.push(carga);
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
}
/** Blocos seguidos no relógio cheio para acreditar nele, e quanto a primeira vez espera (ms): sem régua, qualquer relógio parado parece o cheio. */
const BLOCOS_CHEIOS = 2, PRIMEIRA_MS = 1500;
/** Blocos seguidos abaixo do cheio sem subir: o aparelho não vai mais longe, e insistir só esquenta. */
const BLOCOS_PARADOS = 4;
/** Um bloco menor que esta parte do anterior: a carga ainda cai. */
const PAROU = 0.95;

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

