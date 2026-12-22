/**
 * B54: a busca dos lugares do TELEPORTE além da janela. Cada botão procura na
 * janela montada; sem o lugar ali, `alem` a leva ao próximo ponto em que a
 * regra do mapa diz que pode haver um, espera a janela chegar e aperta o botão
 * de novo, até achar ou esgotar `TENTATIVAS` — aí ela volta e o botão avisa.
 */
import type { PontoXZ } from './sim/lugar_a_vista';

/** Quantas janelas a mais um aperto olha antes de desistir. */
export const TENTATIVAS = 8;
/** De quanto em quanto (ms) se confere se a janela chegou, e o teto da espera. */
const CONFERE_MS = 150;
const ESPERA_MS = 30_000;

/** O próximo ponto a tentar, longe dos `vistos` (o 1º é de onde ela saiu); `null` = não há. */
export type Proximo = (vistos: readonly PontoXZ[]) => PontoXZ | null;

export interface MeiosDaBusca {
  onde: () => PontoXZ;
  por: (p: PontoXZ) => void;
  /** A janela em volta dela já chegou? */
  pronta: () => boolean;
  /** `setTimeout`, trocável no teste. */
  depois: (f: () => void, ms: number) => void;
}

interface Botao { textContent: string | null; click: () => void }

export class ProcuraLugar {
  private busca: { b: Botao; vistos: PontoXZ[] } | null = null;
  /** O clique em curso é da própria busca (o do jogador começa outra). */
  private reapertando = false;
  private seguiu = false;
  constructor(private readonly m: MeiosDaBusca) {}

  /** Um botão de lugar foi apertado pelo jogador: a busca em curso acaba. */
  apertou(): void {
    if (!this.reapertando) this.busca = null;
  }

  /** O botão `b` (com o aviso já escrito) não achou `nome` na janela: procura além dela. */
  alem(b: Botao, nome: string, proximo: Proximo): void {
    this.seguiu = true;
    const busca = this.busca?.b === b ? this.busca : { b, vistos: [this.m.onde()] };
    this.busca = busca;
    const n = busca.vistos.length;
    const p = n <= TENTATIVAS ? proximo(busca.vistos) : null;
    if (!p) {
      if (n > 1) this.m.por(busca.vistos[0]);
      b.textContent = `${nome}: NÃO ACHEI POR PERTO (${n} ${n > 1 ? 'JANELAS' : 'JANELA'})`;
      this.busca = null;
      return;
    }
    busca.vistos.push(p);
    this.m.por(p);
    b.textContent = `${nome}: PROCURANDO… ${n}/${TENTATIVAS}`;
    this.esperar(busca, 0);
  }

  private esperar(busca: { b: Botao; vistos: PontoXZ[] }, ms: number): void {
    this.m.depois(() => {
      if (this.busca !== busca) return;
      if (!this.m.pronta() && ms < ESPERA_MS) return this.esperar(busca, ms + CONFERE_MS);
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
