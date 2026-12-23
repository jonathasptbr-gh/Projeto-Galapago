/**
 * B54: a busca dos lugares do TELEPORTE além da janela. Cada botão procura na
 * janela montada; sem o lugar ali, `alem` a leva ao próximo ponto em que a
 * regra do mapa diz que pode haver um, espera a janela chegar e aperta o botão
 * de novo, até achar ou esgotar `TENTATIVAS` — aí ela volta e o botão avisa.
 * O jogador mandar nela, ou apertar outro lugar, encerra a busca.
 */
import type { PontoXZ } from './sim/lugar_a_vista';

/** Quantas janelas a mais um aperto olha antes de desistir. */
export const TENTATIVAS = 8;
/** De quanto em quanto (ms) se confere se a janela chegou, e o teto da espera. */
const CONFERE_MS = 150;
export const ESPERA_MS = 30_000;
/** A pausa (ms) que deixa o PROCURANDO aparecer antes da conta do próximo ponto. */
const PINTA_MS = 40;

/** O próximo ponto a tentar, longe dos `vistos` (o 1º é de onde ela saiu); `null` = não há. */
export type Proximo = (vistos: readonly PontoXZ[]) => PontoXZ | null;

export interface MeiosDaBusca {
  onde: () => PontoXZ;
  por: (p: PontoXZ) => void;
  /** A janela em volta dela já chegou, com tudo o que há nela? */
  pronta: () => boolean;
  /** O jogador mandou nela desde que foi posta ali? */
  mandou: () => boolean;
  /** `setTimeout`, trocável no teste. */
  depois: (f: () => void, ms: number) => void;
}

interface Botao { textContent: string | null; click: () => void }
interface Busca { b: Botao; nome: string; vistos: PontoXZ[] }

export class ProcuraLugar {
  private busca: Busca | null = null;
  /** O clique em curso é da própria busca (o do jogador começa outra). */
  private reapertando = false;
  private seguiu = false;
  constructor(private readonly m: MeiosDaBusca) {}

  /** O jogador apertou `b`: se é o que já procura, nada a fazer (`true`); outro encerra a busca. */
  apertou(b: unknown): boolean {
    if (this.reapertando || !this.busca) return false;
    if (this.busca.b === b) return true;
    this.parar();
    return false;
  }

  /** Nada sendo procurado e a janela em volta dela inteira. */
  livre(): boolean {
    return !this.busca && this.m.pronta();
  }

  /** Outro lugar foi apertado, ela morreu ou o jogador a levou: a busca em curso acaba onde está. */
  parar(): void {
    if (this.reapertando || !this.busca) return;
    this.busca.b.textContent = `${this.busca.nome}: BUSCA INTERROMPIDA`;
    this.busca = null;
  }

  /** O botão `b` não achou `nome` na janela: procura além dela. */
  alem(b: Botao, nome: string, proximo: Proximo): void {
    this.seguiu = true;
    let busca = this.busca;
    if (!busca) {
      busca = this.busca = { b, nome, vistos: [this.m.onde()] };
      this.m.por(busca.vistos[0]); // o traço em que ela vinha acaba aqui
      if (!this.m.pronta()) {
        // apertado com a janela ainda chegando: primeiro olha esta inteira
        b.textContent = `${nome}: PROCURANDO…`;
        return this.esperar(busca, 0);
      }
    }
    const n = busca.vistos.length;
    if (n > TENTATIVAS) return this.desistir(busca);
    b.textContent = `${nome}: PROCURANDO… ${n}/${TENTATIVAS}`;
    this.m.depois(() => {
      if (this.busca !== busca) return;
      if (this.m.mandou()) return this.parar();
      const p = proximo(busca.vistos);
      if (!p) return this.desistir(busca);
      busca.vistos.push(p);
      this.m.por(p);
      this.esperar(busca, 0);
    }, PINTA_MS);
  }

  private desistir(busca: Busca): void {
    const n = busca.vistos.length;
    if (n > 1) this.m.por(busca.vistos[0]);
    busca.b.textContent = `${busca.nome}: NÃO ACHEI POR PERTO (${n} ${n > 1 ? 'JANELAS' : 'JANELA'})`;
    this.busca = null;
  }

  private esperar(busca: Busca, ms: number): void {
    this.m.depois(() => {
      if (this.busca !== busca) return;
      if (this.m.mandou()) return this.parar();
      if (!this.m.pronta()) return ms < ESPERA_MS ? this.esperar(busca, ms + CONFERE_MS) : this.desistir(busca);
      this.reapertando = true;
      this.seguiu = false;
      try {
        busca.b.click();
      } finally {
        this.reapertando = false;
      }
      if (this.seguiu) return;
      const [de] = busca.vistos, aqui = this.m.onde();
      busca.b.textContent += ` · FICA A ${Math.round(Math.hypot(aqui.x - de.x, aqui.z - de.z))} M DE ONDE ESTAVA`;
      this.busca = null;
    }, CONFERE_MS);
  }
}
