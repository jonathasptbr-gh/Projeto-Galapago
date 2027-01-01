/**
 * O VOO BAIXO, de quem voa como quem anda (`medidas.voo`, em `dados/corpos.json`): o que a faz sair do chão, a altura em que
 * vai e quando pousa. O caminho é o mesmo do chão; a altura só diz por cima do que ela passa. Lógica pura.
 */
import { smoothstep } from './rng';

export interface DadosDoVoo {
  /** A que altura do chão ou da água ela vai (m). Por cima do que for mais baixo, e do barranco desta altura, ela passa. */
  readonly altura_m: number;
  /** Quanto leva do chão à altura do voo, e dela ao chão (s). */
  readonly sobe_s: number;
  readonly desce_s: number;
  /** O caminho que falta até aqui (m) se faz a pé. */
  readonly curto_m: number;
  /** O vento do clima em que ela ainda levanta voo, e aquele em que já não se segura nele. */
  readonly vento: readonly number[];
}

/** O que o corpo pede agora. */
export interface PedidoDeVoo {
  /** O caminho que falta (m); `null`, sem caminho. */
  readonly falta: number | null;
  /** O dedo ainda desenha o caminho: o fim dele não é o fim. */
  readonly cresce: boolean;
  /** Ela é levada pela direção, depressa. */
  readonly depressa: boolean;
  /** A velocidade dela (m/s). */
  readonly vel: number;
  readonly vento: number;
  /** Ela pode voar agora (não está presa, tonta nem no pulo). */
  readonly livre: boolean;
}

/** Parada no ar por este tempo (s) com caminho por andar, algo a barra: ela pousa. */
const BARRADA_S = 0.5;
/** Abaixo desta velocidade (m/s) ela não avança. */
const PARADA = 0.3;
/** O que ela anda a pé (m), ou a velocidade a que volta (m/s), antes de tentar voar de novo depois de barrada. */
const SAIU_M = 1, SAIU_VEL = 1;

/** Ela quer estar no ar? Voando (`voando`), o voo segue até o fim do caminho; a pé ou já pousando, só o caminho longo a levanta. */
export function querVoar(d: DadosDoVoo, p: PedidoDeVoo, voando: boolean): boolean {
  if (!p.livre || p.vento > d.vento[voando ? 1 : 0]) return false;
  if (p.falta === null) return p.depressa;
  return voando ? p.cresce || p.falta > p.vel * d.desce_s : p.falta > d.curto_m;
}

export class Voo {
  /** Do chão (0) à altura do voo (1), em tempo. */
  private subiu = 0;
  private altura = 0;
  private desce = 0.5;
  /** Ela quer ficar no ar. */
  quer = false;
  private parada = 0;
  /** Barrada, quanto faltava do caminho (`null`, levada pela direção). */
  private barrada: { readonly falta: number | null } | null = null;

  /** Está no ar por voar? */
  get voando(): boolean { return this.subiu > 0; }
  /** Acima do apoio (m). */
  get acima(): number { return this.altura * smoothstep(0, 1, this.subiu); }
  /** Do chão (0) à altura do voo (1). */
  get quanto(): number { return smoothstep(0, 1, this.subiu); }

  /** `pousa()`: dá para pousar aqui? Sem chão para isso, ela paira. Quem deixou de ser bicho que voa (`d` nulo) cai no chão. */
  passo(dt: number, d: DadosDoVoo | undefined, pedido: PedidoDeVoo, pousa: () => boolean): void {
    if (d) {
      this.altura = d.altura_m;
      this.desce = d.desce_s;
    }
    this.quer = !!d && !this.estaBarrada(dt, pedido) && querVoar(d, pedido, this.quer && this.voando);
    if (this.quer) this.subiu = Math.min(1, this.subiu + dt / d!.sobe_s);
    else if (this.subiu > 0 && (!d || !this.paira(pedido, d, pousa))) this.subiu = Math.max(0, this.subiu - dt / this.desce);
    else if (this.subiu > 0) this.subiu = Math.min(1, this.subiu + dt / d!.sobe_s);
  }

  /** Contra o que não passa ela não fica batendo asa: pousa, e a pé faz o que todos fazem. */
  private estaBarrada(dt: number, { falta, depressa, vel }: PedidoDeVoo): boolean {
    const b = this.barrada;
    if (b && (b.falta === null ? falta !== null || !depressa || vel > SAIU_VEL : falta === null || Math.abs(falta - b.falta) > SAIU_M)) this.barrada = null;
    this.parada = this.quer && this.subiu === 1 && vel < PARADA ? this.parada + dt : 0;
    if (this.parada > BARRADA_S) this.barrada = { falta };
    return this.barrada !== null;
  }

  /** O vento que não a deixa voar a leva ao chão, seja onde for. */
  private paira(p: PedidoDeVoo, d: DadosDoVoo, pousa: () => boolean): boolean {
    return p.livre && p.vento <= d.vento[1] && !pousa();
  }

  parar(): void { this.subiu = this.parada = 0; this.quer = false; this.barrada = null; }
}
