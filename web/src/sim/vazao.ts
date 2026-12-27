/**
 * FPS REAL SEM LIMITE: as contas da vazão (puro). O jogo inteiro roda quadro atrás de quadro, sem esperar a
 * tela, com até `NA_FILA` quadros na GPU, e só conta o quadro que ela terminou. Quem roda é `vazao_motor.ts`.
 *
 * A medida vem em TRECHOS de poucos segundos. No fim de cada um a fila esvazia e as cargas fixas dizem em que
 * relógio a GPU e a CPU estavam; esse tempo fica fora da conta. O primeiro trecho é só para acalmar.
 */
import { percentilOrdenado } from './estatistica';
import { relogioDe, type Potencial } from './potencial';

/** Quadros na GPU ao mesmo tempo: um em desenho e um à espera, para ela não parar enquanto a CPU monta o seguinte. */
export const NA_FILA = 2;
/** O FPS do começo e o do fim são os destes segundos de cada ponta. */
export const PONTA_S = 10;
/** Esperando a GPU por mais que esta fração do tempo, quem limita é ela. */
const LIMITA_GPU = 0.05;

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
 * da GPU (frações), ou no teto `max_ms`. O relógio da GPU anda em degraus com o calor, e o número só repete com ele parado.
 */
export interface CaudaFirme { trechos: number; fps: number | null; carga: number; max_ms: number }
/** Quanto se mede: `total_ms` em trechos (com `firme`, o mínimo), depois de `acalmar_ms`; os mínimos de quadros valem no aparelho lento. */
export interface PlanoVazao { acalmar_ms: number; trecho_ms: number; trecho_quadros: number; total_ms: number; firme?: CaudaFirme }
/** Menos trechos que isto não têm começo e fim. */
const TRECHOS_MIN = 2;
export const trechoCheio = (p: PlanoVazao, acalmando: boolean, ms: number, quadros: number): boolean =>
  ms >= (acalmando ? p.acalmar_ms : p.trecho_ms) && quadros >= (acalmando ? 1 : p.trecho_quadros);
export function vazaoCompleta(p: PlanoVazao, trechos: readonly TrechoVazao[]): boolean {
  const v = trechos.filter((t) => !t.acalmando), ms = v.reduce((s, t) => s + t.ms, 0);
  if (v.length < TRECHOS_MIN || ms < p.total_ms) return false;
  return !p.firme || ms >= p.firme.max_ms || caudaFirme(p.firme, trechos) !== null;
}

const juntos = (v: readonly number[], folga: number): boolean => Math.max(...v) <= Math.min(...v) * (1 + folga);
/** Os últimos trechos inteiros, se estão firmes; `null`, ainda não. Sem a carga fixa da GPU em algum deles, vale só o FPS; sem ela nem ele, nada firma. */
export function caudaFirme(f: CaudaFirme, trechos: readonly TrechoVazao[]): TrechoVazao[] | null {
  const c = trechos.filter((t) => !t.acalmando && t.inteiro && t.quadros > 0 && t.ms > 0).slice(-f.trechos), cargas = c.flatMap((t) => t.carga_gpu_ms ?? []);
  if (c.length < f.trechos || (cargas.length < c.length ? f.fps === null : !juntos(cargas, f.carga))) return null;
  return f.fps === null || juntos(c.map((t) => t.quadros / t.ms), f.fps) ? c : null;
}

/** Os trechos que valem no resultado: todos, ou, na medida que espera firmar, só a cauda (`firmou: false`: parou no teto, e valem os últimos). */
export function trechosQueValem(p: PlanoVazao, trechos: readonly TrechoVazao[]): { trechos: readonly TrechoVazao[]; firmou: boolean | null } {
  if (!p.firme) return { trechos, firmou: null };
  const cauda = caudaFirme(p.firme, trechos);
  return { trechos: cauda ?? trechos.filter((t) => !t.acalmando).slice(-p.firme.trechos), firmou: cauda !== null };
}

/** Quanto a medida costuma levar (ms): a que espera firmar passa um quarto do caminho entre o mínimo e o teto. */
export const duracaoDoPlano = (p: PlanoVazao): number => p.acalmar_ms + (p.firme ? Math.min(p.firme.max_ms, p.total_ms + (p.firme.max_ms - p.total_ms) / 4) : p.total_ms);

const fpsDos = (v: readonly TrechoVazao[]): number => (1000 * v.reduce((s, t) => s + t.quadros, 0)) / Math.max(1e-3, v.reduce((s, t) => s + t.ms, 0));
const pc = (v: readonly number[], p: number): number => percentilOrdenado([...v].sort((a, b) => a - b), p);

/** Os trechos de uma ponta que somam `PONTA_S`; no teste curto, no máximo metade deles. */
function ponta(v: readonly TrechoVazao[]): TrechoVazao[] {
  const r: TrechoVazao[] = [];
  for (let ms = 0; r.length < Math.max(1, v.length >> 1) && ms < PONTA_S * 1000 * 0.95; ms += r[r.length - 1].ms) r.push(v[r.length]);
  return r;
}

export interface ResumoVazao {
  /** Quadros terminados por segundo na medida inteira. */
  fps: number;
  /** O dos 5% piores quadros (o p95 dos intervalos), como o do FPS potencial. */
  fps_5pc: number;
  fps_comeco: number;
  fps_fim: number;
  /** Quanto caiu do começo ao fim (%); negativo, subiu. */
  queda_pct: number;
  quadros: number;
  s: number;
  limita: 'CPU' | 'GPU';
  /** Quanto do tempo se esperou pela GPU com a fila cheia (%). */
  espera_gpu_pct: number;
  /** O trabalho da CPU por quadro (mediana, ms). */
  cpu_ms: number;
}

/** O resultado de uma estação; `null` sem nenhum trecho de medida. */
export function resumirVazao(trechos: readonly TrechoVazao[]): ResumoVazao | null {
  const medidos = trechos.filter((t) => !t.acalmando && t.quadros > 0 && t.ms > 0), inteiros = medidos.filter((t) => t.inteiro);
  // O pedaço de um teste interrompido tem poucos quadros: na ponta, pareceria uma queda. Só vale se não há outro.
  const v = inteiros.length ? inteiros : medidos;
  if (!v.length) return null;
  const ms = v.reduce((s, t) => s + t.ms, 0), espera = v.reduce((s, t) => s + t.espera_ms, 0) / ms, intervalos = v.flatMap((t) => t.intervalos);
  const fps = fpsDos(v), comeco = fpsDos(ponta(v)), fim = fpsDos(ponta([...v].reverse()));
  return {
    fps: r1(fps), fps_5pc: r1(intervalos.length ? 1000 / Math.max(1e-3, pc(intervalos, 95)) : fps),
    fps_comeco: r1(comeco), fps_fim: r1(fim), queda_pct: r1((100 * (comeco - fim)) / comeco),
    quadros: v.reduce((s, t) => s + t.quadros, 0), s: r1(ms / 1000),
    limita: espera > LIMITA_GPU ? 'GPU' : 'CPU', espera_gpu_pct: r1(100 * espera), cpu_ms: r2(pc(v.flatMap((t) => t.cpu), 50)),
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

/** O real ao lado do possível: `dif_pct` negativo, o real ficou abaixo. */
export interface RealEPossivel { real: number; possivel: number; dif_pct: number; incerto: boolean }
export function compararComPossivel(real: number | undefined, p: Potencial | null | undefined): RealEPossivel | null {
  if (!real || !p) return null;
  return { real, possivel: p.fps, dif_pct: r1((100 * (real - p.fps)) / p.fps), incerto: p.contradiz === 'segurou' || p.gpu_ms === null };
}
