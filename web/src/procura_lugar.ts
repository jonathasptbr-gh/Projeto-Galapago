/**
 * TL1: a ida do TELEPORTE a um bioma. A regra do mapa dá um candidato, ela vai
 * para lá atrás da tela de espera e, com a janela pronta, o ponto exato sai do
 * chão de verdade (`sim/saida_a_pe.ts`), um pedaço por quadro. Lugar sem ponto
 * bom é descartado e a busca segue; sem nenhum, ela volta para onde estava. Cada
 * toque no mesmo bioma leva a outro lugar.
 */
import type { PontoXZ } from './sim/saida_a_pe';

/** Quantos lugares um toque experimenta antes de desistir. */
export const TENTATIVAS = 6;
/** De quanto em quanto (ms) se confere se a janela chegou, e o teto da espera: folgado, que no aparelho lento a da montanha passa de 30 s. */
const CONFERE_MS = 100;
export const ESPERA_MS = 60_000;
/** Quanto (ms) de cada vez o ensaio do ponto usa: mais que um quadro, porque a tela de espera cobre o jogo e, com quadros lentos, a fatia curta o arrastaria. */
const FATIA_MS = 40;
/** Quanta conta (ms), somadas as fatias, um lugar pode levar: o apertado que não se decide dá a vez a outro. */
const ENSAIO_MS = 10_000;
/** Quantos lugares já visitados de cada bioma se guardam. */
const LEMBRA = 40;

export interface MeiosDaBusca<B, L extends PontoXZ> {
  onde: () => PontoXZ;
  por: (p: PontoXZ) => void;
  /** O próximo candidato do bioma, longe dos `vistos`. */
  candidato: (bioma: B, de: PontoXZ, vistos: readonly PontoXZ[], vez: number) => Promise<L | null>;
  /** O pedido de candidato passou do prazo: quem responde deve ser trocado. */
  semResposta: () => void;
  /** A janela em volta dela já chegou, com tudo o que há nela? */
  pronta: () => boolean;
  /** O ponto exato do lugar, cedendo a vez a cada pedaço da conta. */
  ponto: (l: L) => Generator<void, PontoXZ | null>;
  /** Ela ficou no ponto `p` do lugar `l`; o que o botão diz disso. */
  chegou: (l: L, p: PontoXZ) => string;
  /** Liga e desliga a tela de espera por cima da busca. */
  cobrir: (on: boolean) => void;
  /** `setTimeout` e o relógio (ms), trocáveis no teste. */
  depois: (f: () => void, ms: number) => void;
  agora: () => number;
}

interface Botao { textContent: string | null }
interface Busca<B> { b: Botao; nome: string; bioma: B; de: PontoXZ; tentou: number }

export class ProcuraLugar<B, L extends PontoXZ> {
  private busca: Busca<B> | null = null;
  private readonly visitas = new Map<B, { vistos: PontoXZ[]; vez: number }>();
  constructor(private readonly m: MeiosDaBusca<B, L>) {}

  /** O jogador tocou no botão `b` do bioma; com uma ida em curso, o toque não faz nada. */
  tocar(b: Botao, nome: string, bioma: B): void {
    if (this.busca) return;
    b.textContent = `${nome}: PROCURANDO…`;
    void this.tentar((this.busca = { b, nome, bioma, de: this.m.onde(), tentou: 0 }));
  }

  /** Há uma ida em curso: onde ela está ainda não foi conferido. */
  emCurso(): boolean {
    return !!this.busca;
  }

  /** Nada sendo procurado e a janela em volta dela inteira. */
  livre(): boolean {
    return !this.busca && this.m.pronta();
  }

  /** Ela morreu, ou outra coisa a levou: a ida acaba onde está. */
  parar(): void {
    if (this.busca) this.acabar(this.busca, 'BUSCA INTERROMPIDA');
  }

  private acabar(busca: Busca<B>, diz: string): void {
    busca.b.textContent = `${busca.nome}: ${diz}`;
    this.busca = null;
    this.m.cobrir(false);
  }

  private desistir(busca: Busca<B>): void {
    if (busca.tentou) this.m.por(busca.de);
    this.acabar(busca, 'NÃO ACHEI, TOQUE DE NOVO');
  }

  private async tentar(busca: Busca<B>): Promise<void> {
    if (busca.tentou >= TENTATIVAS) return this.desistir(busca);
    const v = this.visitas.get(busca.bioma) ?? { vistos: [], vez: 0 };
    this.visitas.set(busca.bioma, v);
    // Dois lugares ruins seguidos da mesma parte da montanha: tenta a seguinte.
    const vez = v.vez + Math.floor(busca.tentou / 2);
    const pedir = (): Promise<L | null> => this.m.candidato(busca.bioma, busca.de, v.vistos, vez).catch(() => null);
    // O Worker pode morrer calado: sem resposta no prazo, ela volta.
    let respondeu = false;
    this.m.depois(() => {
      if (respondeu || this.busca !== busca) return;
      this.desistir(busca);
      this.m.semResposta();
    }, ESPERA_MS);
    let l = await pedir();
    // Já viu todos: começa outra volta.
    if (!l && v.vistos.length && this.busca === busca) {
      v.vistos.length = 0;
      l = await pedir();
    }
    respondeu = true;
    if (this.busca !== busca) return;
    if (!l) return this.desistir(busca);
    busca.tentou++;
    this.m.cobrir(true);
    this.m.por(l);
    this.esperar(busca, l, v, ESPERA_MS / CONFERE_MS);
  }

  private esperar(busca: Busca<B>, l: L, v: { vistos: PontoXZ[]; vez: number }, restam: number): void {
    this.m.depois(() => {
      if (this.busca !== busca) return;
      if (this.m.pronta()) return this.ensaiar(busca, l, v, this.m.ponto(l));
      // Conta conferências, não o relógio: com a aba escondida nada anda, e a espera não pode acabar por isso.
      if (restam <= 1) return this.desistir(busca);
      this.esperar(busca, l, v, restam - 1);
    }, CONFERE_MS);
  }

  private ensaiar(busca: Busca<B>, l: L, v: { vistos: PontoXZ[]; vez: number }, conta: Generator<void, PontoXZ | null>, gasto = 0): void {
    const inicio = this.m.agora(), fim = inicio + FATIA_MS;
    let r: IteratorResult<void, PontoXZ | null>;
    try {
      r = conta.next();
      while (!r.done && this.m.agora() < fim) r = conta.next();
    } catch (e) {
      // Sem isto a tela de espera não sairia nunca.
      console.error('TELEPORTE: ensaio', e);
      return this.desistir(busca);
    }
    const total = gasto + this.m.agora() - inicio;
    if (!r.done && total < ENSAIO_MS) {
      this.m.depois(() => { if (this.busca === busca) this.ensaiar(busca, l, v, conta, total); }, 0);
      return;
    }
    const ponto = r.done ? r.value : null;
    v.vistos.push(ponto ?? { x: l.x, z: l.z });
    if (v.vistos.length > LEMBRA) v.vistos.shift();
    if (!ponto) return void this.tentar(busca);
    v.vez++;
    this.m.por(ponto);
    this.acabar(busca, this.m.chegou(l, ponto));
  }
}
