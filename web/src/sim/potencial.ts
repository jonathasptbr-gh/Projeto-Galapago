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

/** Quantos dos desenhos a mais refazem a sombra inteira, para dar na média a `fracao` do jogo; `resto` passa para a rajada seguinte. */
export function sombrasNaRajada(fracao: number, resto: number, n = RAJADA): { sombras: number; resto: number } {
  const quer = clamp01(fracao) * (n - 1) + resto, sombras = Math.min(n - 1, Math.floor(quer + 1e-9));
  return { sombras, resto: quer - sombras };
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
