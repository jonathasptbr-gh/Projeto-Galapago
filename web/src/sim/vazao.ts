/**
 * O jogo sem esperar a tela, no TESTE DE LIMITES: as contas da vazão (puro). O jogo inteiro roda quadro atrás de
 * quadro, com até `NA_FILA` quadros na GPU, e só conta o quadro que ela terminou. Quem roda é `vazao_motor.ts`.
 *
 * A medida vem em TRECHOS de poucos segundos. No fim de cada um a fila esvazia e as cargas fixas dizem em que
 * relógio a GPU e a CPU estavam; esse tempo fica fora da conta. O primeiro trecho é só para acalmar.
 */
import { percentilOrdenado } from './estatistica';
import { relogioDe } from './potencial';

/** Quadros na GPU ao mesmo tempo: um em desenho e um à espera, para ela não parar enquanto a CPU monta o seguinte. */
export const NA_FILA = 2;

const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export interface TrechoVazao {
  /** Só para a GPU e a CPU entrarem no ritmo: fora do resultado. */
  acalmando: boolean;
  /** Foi até o fim; `false`, o teste parou no meio dele. */
  inteiro: boolean;
  /** Do primeiro trecho até o fim deste (s, com as pausas). */
  t_s: number;
  /** Quadros que a GPU terminou. */
  quadros: number;
  /** Do começo do primeiro quadro ao fim do último na GPU (ms). */
  ms: number;
  /** Entre o começo de um quadro e o do seguinte, e o trabalho da CPU em cada um (ms). */
  intervalos: number[];
  cpu: number[];
  /** Com a fila cheia, esperando a GPU (ms). */
  espera_ms: number;
  /** As cargas fixas logo depois (ms); `null`: não mediu (interrompido). */
  carga_gpu_ms: number | null;
  carga_cpu_ms: number | null;
}

/** Os quadros de um trecho: quem entrou na fila, quem a GPU terminou e quanto se esperou por ela. */
export class ContaVazao {
  private inicio = Number.NaN;
  private fimDoUltimo = Number.NaN;
  private anterior = Number.NaN;
  private esperaDesde = Number.NaN;
  private espera = 0;
  private intervalos: number[] = [];
  private cpu: number[] = [];
  enviados = 0;
  terminados = 0;

  get naFila(): number {
    return this.enviados - this.terminados;
  }

  /** Cabe outro quadro? Com a fila cheia, o tempo até caber é espera pela GPU. */
  cabe(agora: number): boolean {
    if (this.naFila < NA_FILA) {
      if (!Number.isNaN(this.esperaDesde)) this.espera += agora - this.esperaDesde;
      this.esperaDesde = Number.NaN;
      return true;
    }
    if (Number.isNaN(this.esperaDesde)) this.esperaDesde = agora;
    return false;
  }

  /** Um quadro montado de `comeco` a `fim` entrou na fila da GPU. */
  enviou(comeco: number, fim: number): void {
    if (Number.isNaN(this.inicio)) this.inicio = comeco;
    else this.intervalos.push(comeco - this.anterior);
    this.anterior = comeco;
    this.cpu.push(fim - comeco);
    this.enviados++;
  }

  /** A GPU acabou o quadro mais velho da fila. */
  terminou(agora: number): void {
    if (!this.naFila) throw new Error('a GPU terminou um quadro que não foi enviado');
    this.terminados++;
    this.fimDoUltimo = agora;
  }

  /** Há quanto tempo o trecho corre (ms). */
  decorrido(agora: number): number {
    return Number.isNaN(this.inicio) ? 0 : agora - this.inicio;
  }

  /** O trecho até o último quadro terminado: o que ainda está na fila não conta. */
  fechar(): Pick<TrechoVazao, 'quadros' | 'ms' | 'intervalos' | 'cpu' | 'espera_ms'> | null {
    if (!this.terminados) return null;
    return { quadros: this.terminados, ms: this.fimDoUltimo - this.inicio, intervalos: this.intervalos, cpu: this.cpu, espera_ms: this.espera };
  }
}

/**
 * A medida só acaba firme: com os últimos `trechos` a `fps` um do outro no FPS (`null`: não importa) e a `carga` na carga fixa
 * da GPU (frações), ou no teto `max_ms`. O relógio da GPU anda em degraus com o calor, e o número só repete com ele parado e no
 * mesmo degrau: `degrau` é a carga fixa do fim do aquecimento (ms), e a dos últimos trechos fica a até `folga` dela.
 */
export interface CaudaFirme { trechos: number; fps: number | null; carga: number; max_ms: number; degrau?: { carga_ms: number; folga: number } }
/** Quanto se mede: no mínimo `total_ms` em trechos, depois de `acalmar_ms`; os mínimos de quadros valem no aparelho lento. */
export interface PlanoVazao { acalmar_ms: number; trecho_ms: number; trecho_quadros: number; total_ms: number; firme: CaudaFirme }
/** Menos trechos que isto não têm começo e fim. */
const TRECHOS_MIN = 2;
export const trechoCheio = (p: PlanoVazao, acalmando: boolean, ms: number, quadros: number): boolean =>
  ms >= (acalmando ? p.acalmar_ms : p.trecho_ms) && quadros >= (acalmando ? 1 : p.trecho_quadros);
export function vazaoCompleta(p: PlanoVazao, trechos: readonly TrechoVazao[]): boolean {
  const v = trechos.filter((t) => !t.acalmando), ms = v.reduce((s, t) => s + t.ms, 0);
  if (v.length < TRECHOS_MIN || ms < p.total_ms) return false;
  return ms >= p.firme.max_ms || caudaFirme(p.firme, trechos) !== null;
}

const juntos = (v: readonly number[], folga: number): boolean => Math.max(...v) <= Math.min(...v) * (1 + folga);
const cargasDe = (v: readonly TrechoVazao[]): number[] => v.flatMap((t) => t.carga_gpu_ms ?? []);
/** A GPU no degrau do fim do aquecimento, nos dois sentidos: acima dele o FPS sai alto demais, e abaixo, baixo. Sem o que comparar, vale. */
const noDegrau = (f: CaudaFirme, cargas: readonly number[]): boolean => !f.degrau || cargas.every((c) => juntos([c, f.degrau!.carga_ms], f.degrau!.folga));
/** Os últimos trechos inteiros, se estão firmes; `null`, ainda não. Sem a carga fixa da GPU em algum deles, vale só o FPS; sem ela nem ele, nada firma. */
export function caudaFirme(f: CaudaFirme, trechos: readonly TrechoVazao[]): TrechoVazao[] | null {
  const c = trechos.filter((t) => !t.acalmando && t.inteiro && t.quadros > 0 && t.ms > 0).slice(-f.trechos), cargas = cargasDe(c);
  if (c.length < f.trechos || !noDegrau(f, cargas) || (cargas.length < c.length ? f.fps === null : !juntos(cargas, f.carga))) return null;
  return f.fps === null || juntos(c.map((t) => t.quadros / t.ms), f.fps) ? c : null;
}

/** Os trechos que valem no resultado: a cauda firme ou, se parou no teto (`firmou: false`), os últimos. `no_degrau`: a GPU neles estava no relógio do fim do aquecimento. */
export function trechosQueValem({ firme }: PlanoVazao, trechos: readonly TrechoVazao[]): { trechos: readonly TrechoVazao[]; firmou: boolean; no_degrau: boolean } {
  const cauda = caudaFirme(firme, trechos), valem = cauda ?? trechos.filter((t) => !t.acalmando).slice(-firme.trechos);
  return { trechos: valem, firmou: cauda !== null, no_degrau: noDegrau(firme, cargasDe(valem)) };
}

/**
 * A carga fixa da GPU no fim do aquecimento (ms), nos trechos que valem; `null` sem nenhuma. Parou no teto sem firmar: a do
 * último, porque a média de dois degraus é um em que a GPU nunca esteve, e nenhuma visita o acharia.
 */
export function degrauDe(p: PlanoVazao, trechos: readonly TrechoVazao[]): number | null {
  const v = trechosQueValem(p, trechos), c = cargasDe(v.trechos).slice(v.firmou ? 0 : -1);
  return c.length ? c.reduce((s, x) => s + x, 0) / c.length : null;
}

/** Quanto a medida costuma levar (ms): do mínimo ela passa um décimo do caminho até o teto. */
export const duracaoDoPlano = (p: PlanoVazao): number => p.acalmar_ms + p.total_ms + Math.max(0, p.firme.max_ms - p.total_ms) / 10;

const fpsDos = (v: readonly TrechoVazao[]): number => (1000 * v.reduce((s, t) => s + t.quadros, 0)) / Math.max(1e-3, v.reduce((s, t) => s + t.ms, 0));
const pc = (v: readonly number[], p: number): number => percentilOrdenado([...v].sort((a, b) => a - b), p);

export interface ResumoVazao {
  /** Quadros terminados por segundo na medida inteira. */
  fps: number;
  /** O dos 5% piores quadros (o p95 dos intervalos). */
  fps_5pc: number;
  quadros: number;
  s: number;
  /** Quanto do tempo se esperou pela GPU com a fila cheia (%). */
  espera_gpu_pct: number;
  /** O trabalho da CPU por quadro (mediana, ms). */
  cpu_ms: number;
}

/** O resultado de uma visita; `null` sem nenhum trecho de medida. */
export function resumirVazao(trechos: readonly TrechoVazao[]): ResumoVazao | null {
  const medidos = trechos.filter((t) => !t.acalmando && t.quadros > 0 && t.ms > 0), inteiros = medidos.filter((t) => t.inteiro);
  // O pedaço de um teste interrompido tem poucos quadros. Só vale se não há outro.
  const v = inteiros.length ? inteiros : medidos;
  if (!v.length) return null;
  const ms = v.reduce((s, t) => s + t.ms, 0), espera = v.reduce((s, t) => s + t.espera_ms, 0) / ms, intervalos = v.flatMap((t) => t.intervalos), fps = fpsDos(v);
  return {
    fps: r1(fps), fps_5pc: r1(intervalos.length ? 1000 / Math.max(1e-3, pc(intervalos, 95)) : fps),
    quadros: v.reduce((s, t) => s + t.quadros, 0), s: r1(ms / 1000),
    espera_gpu_pct: r1(100 * espera), cpu_ms: r2(pc(v.flatMap((t) => t.cpu), 50)),
  };
}

/** Um trecho no arquivo: os números, sem cada quadro, e o relógio da GPU em partes do pleno da rodada. */
export function trechoNoArquivo(t: TrechoVazao, plena: number | null): Record<string, unknown> {
  const relogio = relogioDe(t.carga_gpu_ms, plena);
  return {
    acalmando: t.acalmando, inteiro: t.inteiro, t_s: r1(t.t_s), quadros: t.quadros, ms: r1(t.ms), fps: r1(fpsDos([t])),
    p50_ms: r2(pc(t.intervalos, 50)), p95_ms: r2(pc(t.intervalos, 95)), pior_ms: r2(pc(t.intervalos, 100)), cpu_p50_ms: r2(pc(t.cpu, 50)), espera_gpu_ms: r1(t.espera_ms),
    carga_gpu_ms: t.carga_gpu_ms === null ? null : r2(t.carga_gpu_ms), relogio: relogio === null ? null : r2(relogio), carga_cpu_ms: t.carga_cpu_ms === null ? null : r2(t.carga_cpu_ms),
  };
}

