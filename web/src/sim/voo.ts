/**
 * O VOO BAIXO, de quem voa como quem anda (`medidas.voo`, em `dados/corpos.json`): o que a faz sair do chão, a que altura vai,
 * como pousa e como vira. O caminho é o mesmo do chão; a altura só diz por cima do que ela passa. No ar ela vai sempre em
 * frente: nunca paira. Lógica pura.
 */
import { clamp, smoothstep } from './rng';
import { distance, type Vec2 } from './vec';

export interface DadosDoVoo {
  /** Por cima do que for mais baixo que isto (m), e do barranco desta altura, ela passa. */
  readonly altura_m: number;
  /** A que altura do chão ou da água ela vai (m): bate as asas até a mais alta e plana até a mais baixa. */
  readonly cruza_m: readonly number[];
  /** O pulo no ar: até onde ela sobe e a que altura passa rente (m). */
  readonly rasante_m: readonly number[];
  /** O caminho que falta até aqui (m) se faz a pé; sem caminho, ela anda tanto antes de voar. */
  readonly curto_m: number;
  /** O pouso da altura mais alta toma tantos segundos da velocidade em que ela vem. */
  readonly pouso_s: number;
  /** O raio da curva no ar são tantos segundos da velocidade dela. */
  readonly curva_s: number;
  /** O vento do clima em que ela ainda levanta voo, e aquele em que já não se segura nele. */
  readonly vento: readonly number[];
}

/** O que o corpo pede agora. */
export interface PedidoDeVoo {
  /** O caminho que falta (m); `null`, sem caminho. */
  readonly falta: number | null;
  /** Ela é levada pela direção. */
  readonly dirigida: boolean;
  /** O último ponto do caminho que o dedo ainda desenha (m); `null`, sem dedo. */
  readonly traco: Readonly<Vec2> | null;
  /** Correndo, ela bate as asas o tempo todo. */
  readonly corre: boolean;
  /** A velocidade dela (m/s). */
  readonly vel: number;
  readonly vento: number;
  /** Ela pode voar agora (não está presa, tonta nem no pulo). */
  readonly livre: boolean;
  /** Dá para pousar aqui? */
  pousa(): boolean;
  /** A altura (m) do que há de mais alto logo à frente, por cima do que ela passa. */
  embaixo(): number;
}

/** Como ela vai: batendo as asas, planando, no rasante (sobe e mergulha) ou pousando. */
export type JeitoDeVoar = 'bate' | 'plana' | 'empina' | 'mergulha' | 'pousa';

/** Parada no ar por este tempo (s), algo a barra: ela desce. */
const BARRADA_S = 0.1;
/** Abaixo desta velocidade (m/s) ela não avança. */
const PARADA = 0.3;
/** O que ela anda a pé (m), ou a velocidade a que volta (m/s), antes de tentar voar de novo depois de barrada. */
const SAIU_M = 1, SAIU_VEL = 1;
/** A corridinha (m) antes de levantar voo num caminho. */
const TOMA_M = 0.7;
/** O impulso da decolagem (s): ela se agacha até `BAIXA_S`, estica as pernas no resto, e se joga a `SALTA` para cima e a mais `ATIRA` para a frente (m/s). */
const AGACHA_S = 0.15, BAIXA_S = 0.09, SALTA = 2.3, ATIRA = 1.3;
/** Ela toca o chão a tanto do fim (m), e anda o resto a esta velocidade (m/s). */
const TOCA_M = 0.7, TOCA_VEL = 1.4;
/** O caminho que cresce sob o dedo a mantém no ar, até isto depois do último ponto (s); nele ela não o alcança: vai a tanto do que falta (1/s), ou a esta parte da velocidade. */
const CRESCE_S = 0.25, SEGUE_DEDO = 2, SEGUE_MIN = 0.6;
/** Até esta distância de onde parou (m), o dedo que treme está parado. */
const TREME_M = 0.2;
/** Pousando, um caminho tanto mais comprido que o pouso (m) a faz seguir voando. */
const SEGUE_M = 2;
/** As velocidades de subir e de descer (m/s): a decolagem, a batida que a devolve ao alto, o planeio, o pouso no lugar e o rasante. */
const DECOLA = 1.6, SOBE = 0.85, PLANA = 0.26, DESCE = 2.6, DESCE_MAX = 2.8, EMPINA = 2.9, MERGULHA = 3.4;
/** A velocidade de subir e descer, e a do giro, mudam neste tempo (s). */
const AMACIA_S = 0.16, GIRA_S = 0.13;
/** Quanto ela passa por cima do que há embaixo, e a que altura espera chão para pousar (m). */
const FOLGA_M = 0.25, RENTE_M = 0.35;
/** O rente do rasante dura isto (s), e nele ela vai tantas vezes mais depressa. */
const RENTE_S = 0.7, EMBALA = 1.2;
/** A partir desta parte do giro mais fechado ela plana na curva, e abaixo desta torna a bater. */
const NA_CURVA = 0.4, SAIU_DA_CURVA = 0.2;
/** Quanto ela ganha de velocidade por segundo, ao decolar e depois do pouso (m/s²). */
const GANHA = 3.5;
/** A aceleração que a inclinação da curva equilibra (m/s²), e a maior inclinação (rad). */
const PESO = 14, INCLINA = 0.75;

const chega = (de: number, a: number, dt: number, s: number): number => de + (a - de) * (1 - Math.exp(-dt / s));

export class Voo {
  /** Acima do apoio (m). */
  acima = 0;
  jeito: JeitoDeVoar = 'bate';
  /** A velocidade de subir (m/s). */
  sobe = 0;
  /** A velocidade do giro (rad/s), e a dela (m/s). */
  private gira = 0;
  private vel = 0;
  /** Ela já chegou à altura do voo desde que saiu do chão. */
  private alta = false;
  private d: DadosDoVoo | undefined;
  /** O que ela andou no chão sem parar (m). */
  private andou = 0;
  /** Onde o dedo andou por último (m), e há quanto tempo não sai dali (s). */
  private traco: Vec2 | null = null;
  private parado = 0;
  /** A velocidade que a marcha pede (m/s). */
  private pede = Infinity;
  /** Há quanto tempo ela se agacha para saltar (s). */
  private agachou = 0;
  private parada = 0;
  private rente = 0;
  /** Barrada, quanto faltava do caminho (`null`, levada pela direção). */
  private barrada: { readonly falta: number | null } | null = null;
  /** O pouso em curso: a altura, a subida, a velocidade e a distância de quando começou, e quanto falta dela. */
  private pouso: { readonly de: number; readonly sobe: number; readonly vel: number; readonly longo: number; resta: number; t: number } | null = null;
  /** A velocidade que ela ainda ganha, ou a do pouso (m/s). */
  private ritmo: number | null = null;

  /** Está no ar por voar? */
  get voando(): boolean { return this.acima > 0; }
  /** Quanto da decolagem ou do pouso ela já subiu ou ainda tem de descer: 1 no voo. */
  get quanto(): number { return this.alta && !this.pouso ? 1 : this.d ? clamp(this.acima / this.d.cruza_m[0], 0, 1) : 0; }
  /** O impulso da decolagem, ainda no chão: de 0 a 1 ela se agacha, e daí a −0,5 estica as pernas. */
  get impulso(): number { return smoothstep(0, BAIXA_S, this.agachou) - 1.5 * smoothstep(BAIXA_S, AGACHA_S, this.agachou); }
  get pousando(): boolean { return this.pouso !== null; }
  /** No rasante? */
  get rasa(): boolean { return this.jeito === 'empina' || this.jeito === 'mergulha'; }
  /** Por cima do que até esta altura (m) ela passa agora. O sobe e desce do voo não a muda. */
  get passa(): number { const a = this.d?.altura_m ?? 0; return this.alta && !this.pouso ? a : Math.min(a, this.acima); }
  /** A altura do barranco que ela passa voando (m). */
  get barranco(): number { return this.d?.altura_m ?? 0; }
  /** Quanto a curva a inclina (rad): positivo para o lado em que o ângulo cresce. */
  get inclina(): number { return this.voando ? clamp(Math.atan((this.vel * this.gira) / PESO), -INCLINA, INCLINA) : 0; }

  /** A distância do pouso (m) a esta velocidade (m/s), da altura em que ela está. */
  paraPousar(vel: number): number {
    const d = this.d;
    return d ? TOCA_M + Math.max(vel, TOCA_VEL) * d.pouso_s * (0.35 + 0.65 * Math.min(1, this.acima / d.cruza_m[1])) : 0;
  }

  /** O pulo no ar: sobe e desce rente ao chão. Devolve se ela o começa. */
  rasante(): boolean {
    if (!this.voando || this.pouso || this.rasa) return false;
    this.jeito = 'empina';
    return true;
  }

  /** `d`: os dados de quem voa. Quem deixou de ser bicho que voa (`d` nulo) pousa no primeiro chão. */
  passo(dt: number, d: DadosDoVoo | undefined, p: PedidoDeVoo): void {
    this.d = d ?? this.d;
    this.vel = p.vel;
    if (!this.d || dt <= 0) return;
    // Conta o dedo, não ela nem o comprimento do caminho: o dedo que treme parado o estica.
    if (p.traco && this.traco && distance(p.traco, this.traco) <= TREME_M) this.parado += dt;
    else {
      this.parado = 0;
      this.traco = p.traco && { ...p.traco };
    }
    const barrada = this.estaBarrada(dt, p), pode = !!d && !barrada && p.livre;
    if (!this.voando) {
      this.noChao(dt, p);
      // O agachar cabe no fim da corridinha: não atrasa a saída do chão.
      const avanca = p.vel * AGACHA_S, anda = this.andou + avanca, curto = this.d.curto_m - (this.agachou ? 1.5 * avanca : 0);
      const vai = pode && p.vento <= this.d.vento[0] && p.vel > PARADA && (p.falta === null ? p.dirigida && anda >= this.d.curto_m : p.falta > curto && anda >= TOMA_M);
      this.agachou = vai ? this.agachou + dt : Math.max(0, this.agachou - 2 * dt);
      if (!vai || this.agachou < AGACHA_S) return;
      this.agachou = 0;
      this.alta = false;
      this.jeito = 'bate';
      this.sobe = SALTA;
      this.pouso = null;
      // Um empurrão ou o fim de um bote não contam como velocidade dela.
      this.ritmo = Math.min(p.vel, this.pede) + ATIRA;
    }
    const longo = this.paraPousar(p.vel), fica = pode && p.vento <= this.d.vento[1] && (p.falta === null ? p.dirigida : (p.traco !== null && this.parado < CRESCE_S) || p.falta > longo + (this.pouso ? SEGUE_M : 0));
    if (fica) this.noAr(dt, this.d, p);
    else this.pousar(dt, p, longo);
  }

  private noChao(dt: number, p: PedidoDeVoo): void {
    if (p.vel < PARADA) this.ritmo = null;
    this.andou = p.vel > PARADA && (p.dirigida || p.falta !== null) ? this.andou + p.vel * dt : 0;
  }

  private noAr(dt: number, d: DadosDoVoo, p: PedidoDeVoo): void {
    if (this.pouso) {
      this.ritmo = p.vel;
      this.pouso = null;
      this.alta = false;
      this.jeito = 'bate';
    }
    const [baixa, alta] = d.cruza_m, curva = Math.abs(this.gira) * d.curva_s;
    this.alta ||= this.acima >= baixa;
    const piso = p.embaixo(), rente = piso > 0 ? piso + FOLGA_M : 0;
    let sobe: number;
    if (this.jeito === 'empina') {
      sobe = EMPINA;
      if (this.acima >= d.rasante_m[0]) { this.jeito = 'mergulha'; this.rente = 0; }
    } else if (this.jeito === 'mergulha') {
      const falta = d.rasante_m[1] - this.acima;
      sobe = clamp(falta * 3.5, -MERGULHA, SOBE);
      if (falta > -FOLGA_M || this.acima < rente + 0.1) this.rente += dt;
      if (this.rente > RENTE_S) this.jeito = 'bate';
    } else if (!this.alta) sobe = DECOLA;
    else {
      const nela = curva > (this.jeito === 'plana' ? SAIU_DA_CURVA : NA_CURVA);
      if (nela || (!p.corre && this.acima >= alta)) this.jeito = 'plana';
      else if (this.jeito === 'plana' ? p.corre || this.acima <= baixa : true) this.jeito = 'bate';
      // Na curva ela plana, mas não desce além da altura mais baixa.
      sobe = this.jeito === 'plana' ? (this.acima > baixa ? -PLANA : 0) : p.corre ? clamp((alta - this.acima) * 2, -PLANA, SOBE) : SOBE;
    }
    if (this.acima < rente) sobe = Math.max(sobe, Math.min(EMPINA, (rente - this.acima) * 9));
    this.sobe = chega(this.sobe, sobe, dt, AMACIA_S);
    this.acima = Math.max(1e-3, this.acima + this.sobe * dt);
  }

  private pousar(dt: number, p: PedidoDeVoo, longo: number): void {
    const resta = Math.min(p.falta ?? Infinity, longo);
    this.pouso ??= { de: this.acima, sobe: this.sobe, vel: p.vel, longo: Math.max(resta, TOCA_M + 0.1), resta, t: 0 };
    this.jeito = 'pousa';
    const o = this.pouso;
    o.t += dt;
    o.resta = Math.max(0, Math.min(o.resta - p.vel * dt, p.falta ?? Infinity));
    const u = clamp((o.resta - TOCA_M) / (o.longo - TOCA_M), 0, 1), pousa = p.pousa();
    this.ritmo = TOCA_VEL + Math.max(0, o.vel - TOCA_VEL) * u;
    let y = (o.de + o.sobe * 0.25 * (1 - Math.exp(-o.t / 0.25))) * (0.7 * smoothstep(0, 1, u) + 0.3 * u);
    // Sem avançar, ela desce no lugar.
    if (p.vel < PARADA) y = Math.min(y, this.acima - DESCE * dt);
    if (!pousa) y = Math.max(y, RENTE_M, p.embaixo() + FOLGA_M);
    const antes = this.acima;
    this.acima = clamp(y, antes - DESCE_MAX * dt, antes + SOBE * dt);
    this.sobe = (this.acima - antes) / dt;
    if (this.acima <= 1e-3) {
      this.acima = pousa ? 0 : 1e-3;
      if (pousa) this.tocou();
    }
  }

  private tocou(): void {
    this.acima = this.sobe = this.gira = this.andou = this.agachou = this.parada = 0;
    this.alta = false;
    this.pouso = null;
  }

  /** A velocidade (m/s) com que ela vai, se o corpo pede `pede`: ganha-a aos poucos ao decolar, e a perde na rampa do pouso. */
  velocidade(dt: number, pede: number, falta: number | null): number {
    this.pede = pede;
    if (this.pouso) return this.ritmo!;
    const dedo = this.voando && this.traco !== null && falta !== null ? Math.min(1, Math.max(SEGUE_MIN, (falta * SEGUE_DEDO) / pede)) : 1;
    const ate = pede * (this.jeito === 'mergulha' && this.voando ? EMBALA : dedo);
    if (this.ritmo === null) { if (ate === pede) return pede; this.ritmo = pede; }
    // Do pouso ao fim do caminho, ela só anda.
    if (this.voando || falta === null || falta > 2 * TOCA_M) this.ritmo += GANHA * dt;
    if (this.ritmo > ate) this.ritmo = Math.max(ate, this.ritmo - 2 * GANHA * dt);
    if (this.ritmo !== pede) return this.ritmo;
    this.ritmo = null;
    return pede;
  }

  /** Logo depois do pouso, a velocidade de que ela ainda não passa (m/s). */
  get teto(): number { return this.ritmo ?? Infinity; }

  /**
   * O giro deste passo (rad), faltando `falta` para o rumo que ela quer. `longe`: a que distância está o ponto a que ela vai (m). O raio cresce
   * com a velocidade; aperta se o ponto cai dentro da curva, ou se ela não cabe (`aperta`), e assim ela não fica a rodá-lo.
   */
  virar(dt: number, falta: number, vel: number, longe: number, aperta: boolean): number {
    const cheio = 1 / this.d!.curva_s, dentro = Math.abs(falta) < Math.PI / 2 ? (2 * vel * Math.sin(Math.abs(falta))) / Math.max(longe, 0.05) : 0;
    const max = Math.min(4 * cheio, Math.max(cheio * (aperta ? 3 : 1), dentro));
    this.gira = chega(this.gira, clamp(falta * 5, -max, max), dt, GIRA_S);
    const passo = this.gira * dt;
    return Math.abs(passo) > Math.abs(falta) && passo * falta > 0 ? falta : passo;
  }

  /** Contra o que não passa ela não fica batendo asa: pousa, e a pé faz o que todos fazem. */
  private estaBarrada(dt: number, { falta, dirigida, vel }: PedidoDeVoo): boolean {
    const b = this.barrada;
    if (b && (b.falta === null ? falta !== null || !dirigida || vel > SAIU_VEL : falta === null || Math.abs(falta - b.falta) > SAIU_M)) this.barrada = null;
    this.parada = this.voando && vel < PARADA ? this.parada + dt : 0;
    if (this.parada > BARRADA_S) this.barrada = { falta };
    return this.barrada !== null;
  }
  /** Há quanto tempo algo a barra no ar (s); 0, livre. */
  get presa(): number { return this.voando ? Math.max(0, this.parada - BARRADA_S) : 0; }

  /** A janela andou (m): o ponto do dedo anda junto. */
  rebasear(dx: number, dy: number): void {
    if (this.traco) this.traco = { x: this.traco.x - dx, y: this.traco.y - dy };
  }

  parar(): void {
    this.tocou();
    this.barrada = this.ritmo = null;
    this.jeito = 'bate';
  }
}
