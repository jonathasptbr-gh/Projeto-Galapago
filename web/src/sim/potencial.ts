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

/** O quadro de 60 fps (ms). */
const QUADRO_MS = 1000 / 60;
/** A meta (AGENTS.md, Meta de folga): no jogo comum e nos piores lugares; abaixo de `VERMELHO` nem os 60 têm folga. */
export const META_COMUM = 90;
export const META_PIOR = 75;
const VERMELHO = 66;

/** Quadros seguidos na rajada longa; um deles refaz a sombra inteira, a proporção de uma caminhada no aparelho (1 em 4 dos que contam). */
export const RAJADA = 5;
/** ms por quadro, do tempo de 1 desenho e do de `n` seguidos. */
export const custoDaRajada = (um: number, varios: number, n = RAJADA): number => Math.max(0, (varios - um) / (n - 1));

/** O que a tela mostrou no mesmo lugar (ms entre quadros). */
export interface NaTela { media_ms: number; p95_ms: number }
/** De quanto para cima, em FPS médio, o lugar segurou os 60; de quanto para baixo, caiu. */
const SEGUROU = 59, CAIU = 57;

export type Cor = 'verde' | 'amarelo' | 'vermelho' | 'incerto';
export interface Potencial {
  /** ms por quadro: a mediana e os 5% piores de cada lado; `null` sem medida da GPU. */
  cpu_ms: number;
  cpu_p95_ms: number;
  gpu_ms: number | null;
  gpu_p95_ms: number | null;
  gargalo: 'CPU' | 'GPU';
  /** FPS potencial mediano e o dos 5% piores quadros. */
  fps: number;
  fps_5pc: number;
  /** Quanto do quadro de 60 fps sobra (%); negativo, não cabe. */
  folga_pct: number;
  /** O FPS potencial como medido, antes de `fps` ser posto de acordo com a tela. */
  medido_fps: number;
  /** A medida contradisse a tela: ela segurou 60 (medida incerta) ou caiu de 60; `null`: concordam. */
  contradiz: 'segurou' | 'caiu' | null;
}

/** A trava: o potencial nunca fica abaixo do que a tela mostrou, nem acima de 60 onde ela caiu. */
export function deAcordoComATela(medido: number, tela: NaTela | null): { fps: number; contradiz: Potencial['contradiz'] } {
  if (!tela) return { fps: medido, contradiz: null };
  const real = 1000 / Math.max(tela.media_ms, 1e-3), segurou = real >= SEGUROU && tela.p95_ms <= 1.05 * QUADRO_MS;
  const piso = segurou ? Math.max(60, real) : real;
  if (medido < piso) return { fps: piso, contradiz: segurou ? 'segurou' : null };
  return real < CAIU && medido > 60 ? { fps: 60, contradiz: 'caiu' } : { fps: medido, contradiz: null };
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Das séries de ms por quadro (CPU de todos, GPU da amostra) e do que a tela mostrou; `null` sem nenhum quadro. */
export function potencialDe(cpu: readonly number[], gpu: readonly number[], tela: NaTela | null = null): Potencial | null {
  if (!cpu.length) return null;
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

/** Verde na meta do lugar, vermelho abaixo de `VERMELHO`, amarelo no meio; sem cor quando a medida é incerta. */
export function corDaMeta({ fps, contradiz }: Pick<Potencial, 'fps' | 'contradiz'>, meta: number): Cor {
  if (contradiz === 'segurou') return 'incerto';
  // Pelo número inteiro, o que a tela mostra.
  const v = Math.round(fps);
  return v >= meta ? 'verde' : v < VERMELHO ? 'vermelho' : 'amarelo';
}
