/**
 * R47: OS PLANOS DAS MONTANHAS, feitos antes de ela chegar.
 *
 * O plano de uma montanha (trilhas, gigantes, formações e, depois, as travessias dos rios) leva segundos: sai de um
 * Worker só para isso, uma montanha por vez, a mais perto dela primeiro, e vai à thread principal e a todos os outros
 * Workers. Pede-se assim que o disco fica a `ALCANCE` u: correndo ou voando, ele chega antes dela. Quem chega antes
 * dele (o TELEPORTE) espera por `vem`: a janela de lá só é pedida com o plano em todas as threads.
 *
 * As formas ficam guardadas no aparelho, cada montanha à parte. Sem Worker, cada thread faz as suas quando precisar.
 */
import type { MensagemFormas, PedidoFormas, PedidoTravessias } from './prefetch_worker';
import { receberFormas, type FormasDaMontanha } from './sim/mapa/formacoes_montanha';
import { chaveDaMontanha, guardarMontanha, montanhaDoNo, montanhasPorPerto, primeiraMontanha, type Macico } from './sim/mapa/montanha';
import { temCaminhos } from './sim/mapa/montanha_pedra';
import { temTravessias } from './sim/mapa/travessias_montanha';
import type { GuardaDoBoot, WorkerPreparo } from './preparo_boot';

/** A que distância (u) do disco o plano se pede: a 15 u/s, o voo mais rápido, são 40 s. */
export const ALCANCE = 600;
/** Quanto (u) ela anda entre duas olhadas em volta. */
const ANDOU = 16;
/** Um pedido sem resposta em tanto tempo (ms) de jogo andando é Worker perdido; o que mais conta de um quadro (a aba escondida não gasta o prazo); e quantos se perdem seguidos antes de desistir dele. */
export const PRAZO_MS = 90_000;
const QUADRO_MS = 1000;
const PERDIDOS = 2;

/** A parte da guarda com as formas da montanha; a da primeira é a que a abertura lê (`preparo_boot`). */
export const parteDaGuarda = (m: Pick<Macico, 'i' | 'j'>): string => (m.i || m.j ? `formas ${m.i},${m.j}` : 'formas');

export interface MeiosDosPlanos {
  criarWorker(): WorkerPreparo;
  agora(): number;
  log(nome: string, dados: unknown): void;
}

export class PlanosDasMontanhas {
  private semente = 0;
  private guarda: GuardaDoBoot | null = null;
  private ligado = false;
  private perdidos = 0;
  private worker: WorkerPreparo | null = null;
  /** O que se faz agora: a montanha, se é o plano ou já as travessias, desde quando e o prazo já gasto. */
  private fazendo: { m: Macico; plano: boolean; desde: number; gasto: number } | null = null;
  private quadro = 0;
  private x = Number.NaN;
  private z = Number.NaN;
  private perto: readonly Macico[] = [];
  /** As formas que já passaram por aqui, para o Worker que nasce depois. */
  private readonly prontas = new Map<number, MensagemFormas>();
  private readonly outros = new Set<Pick<WorkerPreparo, 'postMessage'>>();
  private esperam: Array<() => void> = [];

  constructor(private readonly meios: MeiosDosPlanos) {}

  /** Depois do boot: `prontas`, se vieram com a abertura, são as da montanha perto dela. A primeira montanha se faz sempre. */
  iniciar(semente: number, x: number, z: number, prontas: FormasDaMontanha | undefined, guarda: GuardaDoBoot | null): void {
    this.semente = semente;
    this.guarda = guarda;
    this.ligado = true;
    this.quadro = this.meios.agora();
    if (prontas) this.repassar({ semente, formas: prontas });
    this.olhar(x, z);
    this.seguir();
  }

  /** Um Worker do preparo que nasce: recebe as formas que já há e as que vierem. */
  ligar(w: Pick<WorkerPreparo, 'postMessage'>): void {
    for (const m of this.prontas.values()) w.postMessage(m);
    this.outros.add(w);
  }

  desligar(w: Pick<WorkerPreparo, 'postMessage'>): void {
    this.outros.delete(w);
  }

  /** As formas que faltam perto dela ainda vêm: vale esperar por elas. */
  get vem(): boolean {
    return this.ligado;
  }

  /** Cumprida quando o plano em curso chega ou falha; `null`: não há o que esperar. */
  planoEmCurso(): Promise<void> | null {
    return this.fazendo?.plano ? new Promise((ok) => { this.esperam.push(ok); }) : null;
  }

  /** Por quadro, antes de qualquer pedido de janela: onde ela está (u de mundo). */
  passo(x: number, z: number): void {
    if (!this.ligado) return;
    const agora = this.meios.agora(), dt = Math.min(QUADRO_MS, agora - this.quadro);
    this.quadro = agora;
    if (this.fazendo && (this.fazendo.gasto += dt) > PRAZO_MS) return this.perder('sem resposta');
    if (Math.hypot(x - this.x, z - this.z) < ANDOU) return;
    this.olhar(x, z);
    const f = this.fazendo;
    // Levada para longe (TELEPORTE), ela espera pela de lá: a de cá fica para a volta.
    if (f && !this.perto.some((m) => m.i === f.m.i && m.j === f.m.j) && this.perto.some((m) => !temCaminhos(this.semente, m))) this.largar();
    this.seguir();
  }

  private olhar(x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.perto = montanhasPorPerto(x, z, ALCANCE, this.semente);
  }

  /** O próximo trabalho: o plano da mais perto que não o tem; com todos, as travessias; sem nada, o Worker sai. */
  private seguir(): void {
    if (this.fazendo || !this.ligado) return;
    const s = this.semente, perto = this.prontas.size ? this.perto : [...this.perto, primeiraMontanha(s)];
    const m = perto.find((p) => !temCaminhos(s, p)) ?? perto.find((p) => !temTravessias(s, p));
    if (!m) {
      this.worker?.terminate();
      this.worker = null;
      return;
    }
    const plano = !temCaminhos(s, m), fazendo = this.fazendo = { m, plano, desde: this.meios.agora(), gasto: 0 };
    if (plano && this.guarda) {
      void this.guarda.ler(parteDaGuarda(m)).catch(() => null).then((lido) => {
        if (this.fazendo !== fazendo) return;
        const formas = lido as FormasDaMontanha | null;
        if (!formas?.plano || formas.no?.[0] !== m.i || formas.no[1] !== m.j) return this.pedir(m, plano);
        this.repassar({ semente: s, formas });
        this.acabar();
      });
      return;
    }
    this.pedir(m, plano);
  }

  private pedir(m: Macico, plano: boolean): void {
    const no = [m.i, m.j] as const;
    try {
      if (!this.worker) {
        const w = this.worker = this.meios.criarWorker();
        w.onmessage = (ev: MessageEvent<MensagemFormas>) => { if (this.worker === w) this.receber(ev.data); };
        w.onerror = () => { if (this.worker === w) this.perder('falhou'); };
      }
    } catch {
      this.ligado = false; // Sem Worker, cada thread faz as suas quando precisar.
      this.acabar();
      return;
    }
    // As travessias leem a rocha: o Worker que não fez este plano o recebe antes.
    const feitas = this.prontas.get(chaveDaMontanha(m, this.semente));
    if (!plano && feitas) this.worker.postMessage(feitas);
    this.worker.postMessage(plano ? { formasDe: this.semente, no } satisfies PedidoFormas : { travessiasDe: this.semente, no } satisfies PedidoTravessias);
  }

  private receber(msg: MensagemFormas): void {
    const { formas } = msg;
    this.perdidos = 0;
    this.repassar(msg);
    this.guarda?.guardar(parteDaGuarda({ i: formas.no[0], j: formas.no[1] }), formas);
    this.meios.log('GALAPAGO_MONTANHA', { no: formas.no, formas: formas.formacoes.length, travessias: !!formas.travessias, ms: this.fazendo && Math.round(this.meios.agora() - this.fazendo.desde) });
    this.acabar();
  }

  private repassar(msg: MensagemFormas): void {
    const [i, j] = msg.formas.no;
    receberFormas(msg.semente, msg.formas);
    guardarMontanha(this.prontas, chaveDaMontanha(montanhaDoNo(i, j, msg.semente), msg.semente), msg);
    for (const w of this.outros) w.postMessage(msg);
  }

  private acabar(): void {
    this.fazendo = null;
    for (const ok of this.esperam.splice(0)) ok();
    this.seguir();
  }

  /** Larga o trabalho em curso com o Worker dele, que não para no meio da conta. */
  private largar(): void {
    this.worker?.terminate();
    this.worker = null;
    this.fazendo = null;
  }

  private perder(motivo: string): void {
    this.meios.log('GALAPAGO_MONTANHA', { perdido: motivo });
    this.largar();
    if (++this.perdidos >= PERDIDOS) this.ligado = false;
    this.acabar();
  }
}
