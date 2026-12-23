/**
 * FPS POTENCIAL: quantos quadros caberiam por segundo sem o teto da tela, pelo lado que
 * demora mais: a CPU (o trabalho do quadro) ou a GPU (do começo do desenho até a leitura de um
 * pixel, com a GPU vazia antes). É a folga da META do contrato, no aparelho já quente.
 */
import { percentilOrdenado } from './estatistica';

/** O quadro de 60 fps (ms). */
const QUADRO_MS = 1000 / 60;
/** A meta (AGENTS.md, Meta de folga): no jogo comum e nos piores lugares; abaixo de `VERMELHO` nem os 60 têm folga. */
export const META_COMUM = 90;
export const META_PIOR = 75;
const VERMELHO = 66;

export type Cor = 'verde' | 'amarelo' | 'vermelho';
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
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Das séries de ms por quadro (CPU de todos, GPU da amostra); `null` sem nenhum quadro. */
export function potencialDe(cpu: readonly number[], gpu: readonly number[]): Potencial | null {
  if (!cpu.length) return null;
  const pc = (v: readonly number[], p: number): number | null => (v.length ? percentilOrdenado([...v].sort((a, b) => a - b), p) : null);
  const [c, c95, g, g95] = [pc(cpu, 50)!, pc(cpu, 95)!, pc(gpu, 50), pc(gpu, 95)], maior = Math.max(c, g ?? 0, 1e-3);
  return {
    cpu_ms: r1(c), cpu_p95_ms: r1(c95), gpu_ms: g === null ? null : r1(g), gpu_p95_ms: g95 === null ? null : r1(g95),
    gargalo: (g ?? 0) > c ? 'GPU' : 'CPU',
    fps: r1(1000 / maior), fps_5pc: r1(1000 / Math.max(c95, g95 ?? 0, 1e-3)), folga_pct: r1(100 * (1 - maior / QUADRO_MS)),
  };
}

/** Verde na meta do lugar, vermelho abaixo de `VERMELHO`, amarelo no meio. */
export function corDaMeta(fps: number, meta: number): Cor {
  // Pelo número inteiro, o que a tela mostra.
  const v = Math.round(fps);
  return v >= meta ? 'verde' : v < VERMELHO ? 'vermelho' : 'amarelo';
}
