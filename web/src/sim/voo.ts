/**
 * O VOO BAIXO, de quem voa como quem anda (`medidas.voo`, em `dados/corpos.json`): o que a faz sair do chão, a que altura vai,
 * como pousa e como vira. O caminho é o mesmo do chão; a altura é a do mundo, e só o planeio, as asas e o pouso a mudam: o
 * terreno que desce não a leva junto. No ar ela vai sempre em frente: nunca paira. Lógica pura.
 */
import { clamp, smoothstep } from './rng';

export interface DadosDoVoo {
  /** A que altura do que há embaixo ela vai (m): bate as asas até a mais alta e plana até a mais baixa, a mínima. */
  readonly cruza_m: readonly number[];
  /** Até que altura do chão médio da região a corrida a leva (m). O relevo mais alto que isto a barra. */
  readonly teto_m: number;
  /** O rasante: quanto ela ganha de velocidade (m/s), a batida forte que abre a investida do voo comum (s), o tempo mínimo de asa recolhida (s), que é o dela, e a pausa depois (s). */
  readonly rasante: { readonly ganha_m_s: number; readonly golpe_s: number; readonly investe_s: number; readonly pausa_s: number };
  /** O caminho que falta até aqui (m) se faz a pé. */
  readonly curto_m: number;
  /** Sem caminho, levada pela direção, ela anda tanto antes de voar (m). */
  readonly curto_direto_m: number;
  /** O pouso da altura mais alta toma tantos segundos da velocidade em que ela vem. */
  readonly pouso_s: number;
  /** O raio da curva no ar são tantos segundos da velocidade dela. */
  readonly curva_s: number;
  /** O vento do clima em que ela ainda levanta voo, e aquele em que já não se segura nele. */
  readonly vento: readonly number[];
}

/** O relevo à frente: a menor altitude (m) em que ela passa pelo que está perto, a que velocidade (m/s) tem de subir para passar pelo que vem, o mais alto do que está logo ali, e a menor altitude a que o rasante já pode ir (m). */
export interface Relevo { readonly minima: number; readonly sobe: number; readonly topo: number; readonly piso: number }

/** O que o corpo pede agora. */
export interface PedidoDeVoo {
  /** A altitude do chão ou da água embaixo dela, e a do fim do caminho (m). */
  readonly chao: number;
  fim(): number;
  /** A altitude média do chão da região (m): dela conta o teto. */
  medio(): number;
  /** O caminho que falta (m); `null`, sem caminho. */
  readonly falta: number | null;
  /** Ela é levada pela direção. */
  readonly dirigida: boolean;
  /** O comprimento do caminho que o dedo ainda desenha (m); `null`, sem dedo. */
  readonly traco: number | null;
  /** A corrida segurada: ela bate as asas até o teto, e fica nele. */
  readonly corre: boolean;
  /** A velocidade dela (m/s). */
  readonly vel: number;
  readonly vento: number;
  /** Ela pode voar agora (não está presa, tonta nem no pulo). */
  readonly livre: boolean;
  /** Dá para pousar aqui? */
  pousa(): boolean;
  relevo(): Relevo;
}

/** Como ela vai: batendo as asas, planando, subindo com força na corrida, na batida forte da investida, no rasante, mergulhando até o destino ou pousando. */
export type JeitoDeVoar = 'bate' | 'plana' | 'empina' | 'golpe' | 'rasante' | 'mergulha' | 'pousa';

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
/** Pousando, um caminho tanto mais comprido que o pouso (m) a faz seguir voando. */
const SEGUE_M = 2;
/** As velocidades de subir e de descer (m/s): a decolagem, a batida que a devolve ao alto, o planeio, o pouso no lugar, o pouso e a batida forte. */
const DECOLA = 1.6, SOBE = 0.85, PLANA = 0.26, DESCE = 2.6, DESCE_MAX = 2.8, EMPINA = 2.9;
/** O planeio comprido desce mais depressa (m/s), aos poucos, entre estes tempos (s): é o tempo que conta, não o chão. */
const PLANA_LONGO = 0.55, PLANANDO_S = [2.5, 6] as const;
/** A corrida a sobe a isto (m/s), e menos a tantos metros do teto. Até isto abaixo dele ela bate as asas com força, e a partir disto acima dele, plana (m). */
const SOBE_CORRENDO = 2.5, CHEGA_AO_TETO_M = 1.1, JUNTO_DO_TETO_M = 0.35;
/** Tendo subido pela corrida, ela desce do que passa do teto a tanto por segundo de cada metro, sem ir mais depressa que isto (m/s). */
const VOLTA_AO_TETO = 0.5, DESCE_AO_TETO = 1.4;
/** O mergulho: cada metro acima do voo comum toma tantos do caminho, e ela não cai mais depressa que isto (m/s), nem que `FREIA` e mais `FREIA_POR_M` por metro até o chão: as asas a freiam. Sem caminho para tanto, vai mais devagar, até esta (m/s). */
const DIAGONAL = 1.1, MERGULHA = 6, MERGULHO_LENTO = 0.8, FREIA = 1, FREIA_POR_M = 2.5;
/** O rasante: a queda ganha velocidade a tanto (m/s²), até isto (m/s), e as asas a seguram a tanto (m/s²). A isto da altura comum (m) ela já as abre, e a isto ele acabou. Não passa deste tempo (s). */
const CAI = 15, CAI_MAX = 8, SEGURA = 15, ABRE_M = 0.9, NIVELOU_M = 0.15, RASANTE_MAX_S = 3;
/** O relevo que aparece de repente não para a queda de uma vez (m/s²). O rasante só se dá com caminho para ele: a queda, a esta média (m/s), ou a batida e tanto de asa recolhida (s). */
const ARRANCA = 40, CAI_EM_MEDIA = 7, FLECHA_MIN_S = 0.2;
/** A parte do golpe da investida em que as asas sobem: o impulso nasce quando elas descem. */
export const GOLPE_NO_ALTO = 0.35;
/** O que ele lhe dá de velocidade vem e passa nestes tempos (s), e mais depressa no pouso. */
const GANHA_S = 0.2, PASSA_S = 1, PASSA_NO_POUSO_S = 0.35;
/** A parte mais íngreme da rampa do pouso, em vezes a média dela. */
const RAMPA_MAX = 1.35;
/** Diante do que pede mais que a batida forte ela encurta o passo, até esta parte da velocidade. */
const SUBINDO_MIN = 0.4;
/** A velocidade de subir e descer, e a do giro, mudam neste tempo (s). */
const AMACIA_S = 0.16, GIRA_S = 0.13;
/** Quanto ela passa por cima do que há embaixo, e a que altura espera chão para pousar (m). */
export const FOLGA_M = 0.25, RENTE_M = 0.35;
/** Quantos metros ela sobe, no máximo, por metro andado. */
export const SUBIDA = 2;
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
  /** O `traco` do passo de antes, e há quanto tempo o dedo não o aumenta (s). */
  private traco: number | null = null;
  private parado = 0;
  /** A velocidade que a marcha pede (m/s). */
  private pede = Infinity;
  /** Há quanto tempo ela se agacha para saltar (s). */
  private agachou = 0;
  private parada = 0;
  /** A altitude do que a sustentaria embaixo (m). */
  private chao = 0;
  /** A altitude do chão do último voo comum: o da outra margem do vale que ela cruza planando (m). */
  private nivel = 0;
  private medio: () => number = () => 0;
  /** O rasante: há quanto tempo ela cai (s; `null`, não cai), quanto falta para outro (s), e a velocidade que ele ainda lhe dá (m/s). */
  private cai: number | null = null;
  /** Quanto dele é a batida forte da investida (s); 0, caindo do alto. */
  private bateu = 0;
  private pausa = 0;
  private embalo = 0;
  /** O caminho que lhe sobra até ter de começar o pouso da altura comum (m). */
  private sobra = Infinity;
  /** Ela está no alto por ter corrido: a descida até o teto vale. */
  private subiu = false;
  /** Há quanto tempo ela plana (s). */
  private planou = 0;
  /** A que parte da velocidade ela vai, para subir a tempo. */
  private lenta = 1;
  /** Barrada, quanto faltava do caminho (`null`, levada pela direção). */
  private barrada: { readonly falta: number | null } | null = null;
  /** O pouso em curso: a altura sobre o fim, a subida, a velocidade, a distância e a parte dela em que freia, de quando começou, e quanto falta. */
  private pouso: { readonly de: number; readonly sobe: number; readonly vel: number; readonly longo: number; readonly rampa: number; resta: number; t: number } | null = null;
  /** A velocidade que ela ainda ganha, ou a do pouso (m/s). */
  private ritmo: number | null = null;

  /** Está no ar por voar? */
  get voando(): boolean { return this.acima > 0; }
  /** Quanto da decolagem ou do pouso ela já subiu ou ainda tem de descer: 1 no voo. */
  get quanto(): number { return this.alta && !this.pouso ? 1 : this.d ? clamp(this.acima / this.d.cruza_m[0], 0, 1) : 0; }
  /** O impulso da decolagem, ainda no chão: de 0 a 1 ela se agacha, e daí a −0,5 estica as pernas. */
  get impulso(): number { return smoothstep(0, BAIXA_S, this.agachou) - 1.5 * smoothstep(BAIXA_S, AGACHA_S, this.agachou); }
  get pousando(): boolean { return this.pouso !== null; }
  /** A altitude dela (m). */
  get altitude(): number { return this.chao + this.acima; }
  /** O mais alto que o voo ativo a leva acima do chão (m), e a altitude a que ele a leva do chão do último voo comum. */
  get alcanca(): number { return this.d?.teto_m ?? 0; }
  get alcancaAte(): number { return this.nivel + this.alcanca; }
  /** Ela vai acima da altura normal? */
  get noAlto(): boolean { return this.acima > (this.d?.cruza_m[1] ?? Infinity); }
  /** Quanto a curva a inclina (rad): positivo para o lado em que o ângulo cresce. */
  get inclina(): number { return this.voando ? clamp(Math.atan((this.vel * this.gira) / PESO), -INCLINA, INCLINA) : 0; }

  /** A distância do pouso (m) a esta velocidade (m/s), de que o embalo do rasante não conta, de `alto` (m) acima do lugar: a rampa e, antes dela, o mergulho. */
  paraPousar(vel: number, alto = this.acima): number {
    return this.d ? this.rampa(vel, alto) + Math.max(0, alto - this.d.cruza_m[1]) * DIAGONAL : 0;
  }
  private rampa(vel: number, alto: number): number {
    const d = this.d!;
    return TOCA_M + Math.max(vel - this.embalo, TOCA_VEL) * d.pouso_s * (0.35 + 0.65 * clamp(alto / d.cruza_m[1], 0, 1));
  }

  /** Até onde a corrida a leva (m): acima das árvores médias da região. */
  private get teto(): number { return this.medio() + this.d!.teto_m; }

  /** O rasante: cai de asas recolhidas até a altura do voo comum e nivela; já nela, é uma investida. Em curso, não recomeça, e há uma pausa até o outro; sem caminho para ele antes do pouso, não o dá. Devolve se ela o dá. */
  rasante(): boolean {
    if (!this.voando || this.pouso || !this.alta || this.cai !== null || this.pausa > 0) return false;
    const { cruza_m, rasante: r } = this.d!, desce = this.acima - cruza_m[1];
    if (this.sobra < (this.vel + r.ganha_m_s) * (desce < ABRE_M ? r.golpe_s + FLECHA_MIN_S : Math.max(r.investe_s, desce / CAI_EM_MEDIA))) return false;
    this.cai = 0;
    return true;
  }
  /** O rasante acaba, ou o pouso o corta. */
  private nivelou(): void {
    if (this.cai !== null) this.pausa = this.d!.rasante.pausa_s;
    this.cai = null;
  }
  /** Quanto já foi da batida forte que abre a investida (0 a 1); `null`, fora dela. */
  get golpe(): number | null { return this.cai !== null && this.cai < this.bateu ? this.cai / this.bateu : null; }

  /** Embaixo dela agora está `chao` (m). A altitude é dela: o chão que muda só muda quanto há entre os dois. */
  sobre(chao: number): void {
    if (this.voando) this.acima = Math.max(1e-3, this.altitude - chao);
    this.chao = chao;
  }

  /** `d`: os dados de quem voa. Quem deixou de ser bicho que voa (`d` nulo) pousa no primeiro chão. */
  passo(dt: number, d: DadosDoVoo | undefined, p: PedidoDeVoo): void {
    this.d = d ?? this.d;
    this.vel = p.vel;
    this.medio = p.medio;
    if (!this.d || dt <= 0) return;
    this.sobre(p.chao);
    this.pausa = Math.max(0, this.pausa - dt);
    // Conta o dedo, não ela: virando, o que falta do caminho não diz se ele parou.
    this.parado = p.traco !== null && this.traco !== null && p.traco <= this.traco ? this.parado + dt : 0;
    this.traco = p.traco;
    const barrada = this.estaBarrada(dt, p), pode = !!d && !barrada && p.livre;
    if (!this.voando) {
      this.noChao(dt, p);
      // O agachar cabe no fim da corridinha: não atrasa a saída do chão.
      const avanca = p.vel * AGACHA_S, anda = this.andou + avanca, curto = this.d.curto_m - (this.agachou ? 1.5 * avanca : 0);
      const vai = pode && p.vento <= this.d.vento[0] && p.vel > PARADA && (p.falta === null ? p.dirigida && anda >= this.d.curto_direto_m : p.falta > curto && anda >= TOMA_M);
      this.agachou = vai ? this.agachou + dt : Math.max(0, this.agachou - 2 * dt);
      if (!vai || this.agachou < AGACHA_S) return;
      this.agachou = 0;
      this.alta = false;
      this.jeito = 'bate';
      this.sobe = SALTA;
      this.nivel = p.chao;
      this.pouso = this.cai = null;
      this.embalo = 0;
      this.subiu = false;
      this.lenta = 1;
      // Um empurrão ou o fim de um bote não contam como velocidade dela.
      this.ritmo = Math.min(p.vel, this.pede) + ATIRA;
    }
    const acimaDoFim = this.altitude - p.fim(), desenha = p.traco !== null && this.parado < CRESCE_S;
    this.sobra = p.falta === null || desenha ? Infinity : p.falta - this.rampa(p.vel, this.d.cruza_m[1]);
    // O rasante já é a descida: caindo num caminho, ela não precisa da diagonal.
    const longo = this.cai === null || p.falta === null ? this.paraPousar(p.vel, acimaDoFim) : this.rampa(p.vel, acimaDoFim), fica = pode && p.vento <= this.d.vento[1] && (p.falta === null ? p.dirigida : desenha || p.falta > (this.pouso ? Math.max(longo, this.pouso.resta) + SEGUE_M : longo));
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
    const { minima, sobe: pede, piso } = p.relevo(), y = this.altitude, comum = d.cruza_m[1] - d.cruza_m[0], alta = minima + comum, urge = pede > SOBE;
    this.alta ||= y >= minima;
    if (!urge && this.acima <= d.cruza_m[1]) this.nivel = p.chao;
    this.planou = this.jeito === 'plana' ? this.planou + dt : 0;
    this.lenta = Math.max(SUBINDO_MIN, Math.min(1, EMPINA / Math.max(pede, 1e-3)));
    if (this.cai === null) this.embalo = Math.max(0, this.embalo - (d.rasante.ganha_m_s * dt) / PASSA_S);
    else return this.cair(dt, d, y - Math.max(piso, minima) - comum, urge ? Math.min(EMPINA, pede) : -Infinity);
    let sobe: number;
    if (!this.alta) sobe = DECOLA;
    else {
      const ate = p.corre ? Math.max(this.teto, alta) : alta, plana = this.jeito === 'plana', junto = JUNTO_DO_TETO_M;
      const nela = Math.abs(this.gira) * d.curva_s > (plana ? SAIU_DA_CURVA : NA_CURVA) && y > (p.corre ? ate - junto : minima - 0.3);
      const bate = urge || (!nela && (y <= minima || (p.corre ? y < ate + (plana ? 0 : junto) : !plana && y < alta)));
      this.jeito = !bate ? 'plana' : p.corre && y < ate - (this.jeito === 'empina' ? 1 : 2) * junto ? 'empina' : 'bate';
      this.subiu = p.corre || (this.subiu && this.acima > d.cruza_m[1]);
      const solta = PLANA + (PLANA_LONGO - PLANA) * smoothstep(...PLANANDO_S, this.planou), volta = this.subiu ? clamp((y - this.teto) * VOLTA_AO_TETO, 0, DESCE_AO_TETO) : 0;
      // Na curva ela plana, mas não desce além da altura mínima.
      sobe = y <= minima || (bate && !p.corre) ? (bate ? SOBE : 0) : p.corre ? (y < ate ? SOBE_CORRENDO * Math.min(1, (ate - y) / CHEGA_AO_TETO_M) : -volta) : -Math.max(solta, volta);
    }
    if (urge) sobe = Math.max(sobe, Math.min(EMPINA, pede));
    if (this.acima < RENTE_M && this.alta) sobe = Math.max(sobe, Math.min(EMPINA, (RENTE_M - this.acima) * 9));
    this.sobe = chega(this.sobe, sobe, dt, AMACIA_S);
    this.acima = Math.max(1e-3, this.acima + this.sobe * dt);
  }

  /** Um passo do rasante: cai cada vez mais depressa, e as asas a seguram a tempo de nivelar `falta` metros abaixo. `pede`: quanto o relevo a obriga a subir (m/s). */
  private cair(dt: number, d: DadosDoVoo, falta: number, pede: number): void {
    const { ganha_m_s, golpe_s, investe_s } = d.rasante;
    // Caindo do alto, a queda basta; já na altura comum, a velocidade vem das asas.
    if (this.cai === 0) this.bateu = falta < ABRE_M ? golpe_s : 0;
    this.cai! += dt;
    // O que a obriga a subir a faz abrir as asas antes, sem o impulso.
    const investiu = this.cai! >= this.bateu + (pede > 0 ? 0 : investe_s);
    this.jeito = this.golpe !== null ? 'golpe' : investiu && falta < ABRE_M ? 'plana' : 'rasante';
    if (pede <= 0 && this.cai! > this.bateu * GOLPE_NO_ALTO) this.embalo = Math.min(ganha_m_s, this.embalo + (ganha_m_s * dt) / GANHA_S);
    // Já na altura comum, ou abaixo dela, a investida não sobe nem desce.
    const sobe = Math.max(pede, -Math.min(CAI_MAX, Math.sqrt(2 * SEGURA * Math.max(0, falta))), this.sobe - CAI * dt);
    this.sobe = Math.min(sobe, this.sobe + ARRANCA * dt);
    this.acima = Math.max(1e-3, this.acima + this.sobe * dt);
    if ((investiu && falta < NIVELOU_M) || this.cai! > RASANTE_MAX_S) this.nivelou();
  }

  private pousar(dt: number, p: PedidoDeVoo, longo: number): void {
    const resta = Math.min(p.falta ?? Infinity, longo), fim = p.falta === null ? p.chao : p.fim(), alta = this.d!.cruza_m[1];
    this.pouso ??= { de: this.altitude - fim, sobe: this.sobe, vel: Math.min(p.vel, this.pede), longo: Math.max(resta, TOCA_M + 0.1), rampa: Math.max(TOCA_M + 0.1, Math.min(resta, this.rampa(p.vel, this.altitude - fim))), resta, t: 0 };
    this.nivelou();
    this.embalo = Math.max(0, this.embalo - (this.d!.rasante.ganha_m_s * dt) / PASSA_NO_POUSO_S);
    const o = this.pouso;
    o.t += dt;
    o.resta = Math.max(0, Math.min(o.resta - p.vel * dt, p.falta ?? Infinity));
    const u = clamp((o.resta - TOCA_M) / (o.longo - TOCA_M), 0, 1), pousa = p.pousa(), alto = this.altitude - fim;
    this.jeito = alto > 1.1 * alta && this.acima > alta ? 'mergulha' : 'pousa';
    this.ritmo = TOCA_VEL + Math.max(0, o.vel - TOCA_VEL) * clamp((o.resta - TOCA_M) / (o.rampa - TOCA_M), 0, 1);
    // Sem caminho para a diagonal, ela vai mais devagar e desce mais a pique.
    if (o.de > alta) this.ritmo = Math.min(this.ritmo, Math.max(MERGULHO_LENTO, (0.7 * MERGULHA * o.resta) / (RAMPA_MAX * Math.max(alto, 0.1))));
    // Junto do fim, o que conta é o chão embaixo dela.
    const base = p.chao + (fim - p.chao) * smoothstep(0, 0.35, u);
    let y = base - p.chao + (o.de + o.sobe * 0.25 * (1 - Math.exp(-o.t / 0.25))) * (0.7 * smoothstep(0, 1, u) + 0.3 * u);
    // Sem avançar, ela desce no lugar.
    if (p.vel < PARADA) y = Math.min(y, this.acima - DESCE * dt);
    const ergue = pousa && (u < 0.35 || p.vel < PARADA) ? 0 : Math.max(RENTE_M, p.relevo().topo + FOLGA_M - p.chao);
    y = Math.max(y, ergue);
    const antes = this.acima;
    this.acima = clamp(y, antes - (o.de > alta + 0.3 ? Math.min(MERGULHA, FREIA + FREIA_POR_M * antes) : DESCE_MAX) * dt, antes + (antes < ergue ? EMPINA : Math.max(SOBE, o.sobe)) * dt);
    this.sobe = (this.acima - antes) / dt;
    if (this.acima <= 1e-3) {
      this.acima = pousa ? 0 : 1e-3;
      if (pousa) this.tocou();
    }
  }

  private tocou(): void {
    this.acima = this.sobe = this.gira = this.andou = this.agachou = this.parada = this.embalo = 0;
    this.alta = false;
    this.pouso = this.cai = null;
  }

  /** A velocidade (m/s) com que ela vai, se o corpo pede `pede`: ganha-a aos poucos ao decolar, e a perde na rampa do pouso. O rasante soma a dele. */
  velocidade(dt: number, pede: number, falta: number | null): number {
    return this.semEmbalo(dt, pede, falta) + this.embalo * this.lenta;
  }
  private semEmbalo(dt: number, pede: number, falta: number | null): number {
    this.pede = pede;
    if (this.pouso) return this.ritmo!;
    const dedo = this.voando && this.traco !== null && falta !== null ? Math.min(1, Math.max(SEGUE_MIN, (falta * SEGUE_DEDO) / pede)) : 1;
    const ate = pede * (this.voando ? Math.min(dedo, this.lenta) : 1);
    if (this.ritmo === null) { if (ate === pede) return pede; this.ritmo = pede; }
    // Do pouso ao fim do caminho, ela só anda.
    if (this.voando || falta === null || falta > 2 * TOCA_M) this.ritmo += GANHA * dt;
    if (this.ritmo > ate) this.ritmo = Math.max(ate, this.ritmo - 2 * GANHA * dt);
    if (this.ritmo !== pede) return this.ritmo;
    this.ritmo = null;
    return pede;
  }

  /** Logo depois do pouso, a velocidade de que ela ainda não passa (m/s). */
  get freada(): number { return this.ritmo ?? Infinity; }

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

  parar(): void {
    this.tocou();
    this.barrada = this.ritmo = null;
    this.jeito = 'bate';
  }
}
