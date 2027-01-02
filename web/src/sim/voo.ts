/**
 * O VOO BAIXO, de quem voa como quem anda (`medidas.voo`, em `dados/corpos.json`): o que a faz sair do chão, a que altura vai,
 * como pousa e como vira. O caminho é o mesmo do chão; a altura é a do mundo, e só o planeio, as asas e o pouso a mudam: o
 * terreno que desce não a leva junto. No ar ela vai sempre em frente: nunca paira. Lógica pura.
 */
import { alturaNaVista, quantoNoAlto, type VooNaVista } from './altura_na_vista';
import { clamp, smoothstep } from './rng';

export interface DadosDoVoo {
  /** A que altura do que há embaixo ela vai (m): bate as asas até a mais alta e plana até a mais baixa, a mínima. */
  readonly cruza_m: readonly number[];
  /** Até que altura do chão médio da região a corrida a leva (m). O relevo mais alto que isto a barra. */
  readonly teto_m: number;
  /** O rasante: quanto ela ganha de velocidade (m/s), a batida forte que abre o que vem do voo comum (s), a que altura do chão passa (m) e por quanto tempo (s), e a pausa depois (s). */
  readonly rasante: { readonly ganha_m_s: number; readonly golpe_s: number; readonly rente_m: number; readonly rente_s: number; readonly pausa_s: number };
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

/** O relevo à frente: a menor altitude (m) em que ela passa pelo que está perto, a que velocidade (m/s) tem de subir para passar pelo que vem, e o mais alto do que está logo ali (m). Para o rasante: a altitude mais baixa a que ele já pode ir (m), e a que velocidade (m/s) tem de subir já para passar pelo íngreme que vem; e se há copa de árvore logo ali, embaixo dela. */
export interface Relevo { readonly minima: number; readonly sobe: number; readonly topo: number; readonly rente: number; readonly segue: number; readonly copa: boolean }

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
  /** O caminho é o que ela mesma escolheu para pousar, e não um pedido. */
  readonly paraPouso: boolean;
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

/** Como ela vai: batendo as asas, planando, subindo com força na corrida, na batida forte da investida, caindo no rasante e passando rente ao chão nele, mergulhando até o destino ou pousando. */
export type JeitoDeVoar = 'bate' | 'plana' | 'empina' | 'golpe' | 'rasante' | 'rente' | 'mergulha' | 'pousa';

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
/** O rasante: a queda ganha velocidade a tanto (m/s²), até isto (m/s) sobre o chão que há embaixo, e as asas a seguram a tanto (m/s²). A menos disto acima da altura comum (m), ele começa pela batida. A isto do rente ela já estende o pescoço, e a isto está nele, se vai abaixo desta parte da altura mínima do voo. A queda não passa deste tempo (s), nem a volta deste. */
const CAI = 15, CAI_MAX = 8, SEGURA = 15, COMUM_M = 0.9, ESTENDE_M = 0.6, NIVELOU_M = 0.12, RENTE_ATE = 0.72, CAINDO_MAX_S = 3, VOLTA_MAX_S = 2.5;
/** Caindo nele, as asas vão fechadas acima disto do rente (m), e já de todo abertas a isto. */
const ABRE_M = [0.3, 1] as const;
/** Abaixo do rente ela sobe a tanto por segundo de cada metro, e de cima chega a ele a tanto; sente a ladeira neste tempo (s). Passado ele, volta à altura comum ganhando tanto (m/s²) até isto (m/s), se lhe sobram tantos segundos de caminho até o pouso; senão, segue rente até pousar. */
const DEVOLVE = 9, ENCOSTA = 14, LADEIRA_S = 0.06, VOLTA = 5, VOLTA_MAX = 2.2, VOLTA_S = 1.2;
/** O relevo que aparece de repente não para a queda de uma vez (m/s²). O rasante só se dá com caminho para a queda e ao menos tanto de rente (s). */
const ARRANCA = 40, RENTE_MIN_S = 0.3;
/** Quanto tempo (s) leva a queda de `m` metros, da altura parada à rente. */
const queda = (m: number): number => { const curva = (CAI_MAX * CAI_MAX) / CAI; return m < curva ? 2 * Math.sqrt(Math.max(0, m) / CAI) : (m + curva) / CAI_MAX; };
/** O rasante que pousa: ela toca o chão ao menos a tanto (m/s), de patas já estendidas a isto dele (m); freia no fim a tanto (m/s²), e a isto do fim (m) já pode tocar. A isto do chão (m) ela tocou: o que sobe vem ao encontro dela. */
const TOQUE = 0.6, PATAS_M = 0.6, FREIA_CAINDO = 6, CHEGANDO_M = 1.6, TOCOU_M = 0.01;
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

/** A tanto do chão (m) ela já aparece do tamanho que a altura lhe dá; rente a ele, do de verdade. */
const RENTE_ATE_M = 0.5;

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
  /** A altura que se mostra dela (m). */
  private mostra = 0;
  /** A altitude do chão do último voo comum: o da outra margem do vale que ela cruza planando (m). */
  private nivel = 0;
  private medio: () => number = () => 0;
  /** O rasante: há quanto tempo ela cai (s; `null`, não cai), quanto falta para outro (s), e a velocidade que ele ainda lhe dá (m/s). */
  private cai: number | null = null;
  /** Quanto dele é a batida forte da investida (s); 0, caindo do alto. */
  private bateu = 0;
  private pausa = 0;
  private embalo = 0;
  /** Há quanto tempo ele vai rente (s; `null`, ainda não) e, acabado, há quanto ela volta à altura comum. */
  private rente: number | null = null;
  private volta: number | null = null;
  /** A altitude rente do passo de antes (m), e a que velocidade ela muda (m/s): a da ladeira que ela acompanha. */
  private baixo: number | null = null;
  private ladeira = 0;
  /** O caminho que lhe falta (m); infinito, sem ele ou com o dedo a aumentá-lo. */
  private resta = Infinity;
  /** Ela está no alto por ter corrido: a descida até o teto vale. */
  private subiu = false;
  /** Há quanto tempo ela plana (s). */
  private planou = 0;
  /** A que parte da velocidade ela vai, para subir a tempo. */
  private lenta = 1;
  /** Barrada, quanto faltava do caminho (`null`, levada pela direção). */
  private barrada: { readonly falta: number | null } | null = null;
  /** Deixaram de a levar no ar, e ela vai pousar por isso, não por fim de caminho, vento nem barreira: só então o rasante acaba no chão. */
  private solta = false;
  /** Ela começou a cair para pousar neste passo: o lugar do pouso fica mais perto. */
  encurtou = false;
  /** O pouso em curso: a altura sobre o fim, a subida, a velocidade, a distância e a parte dela em que freia, de quando começou, quanto da folga normal ela tinha (0 a 1), e quanto falta. */
  private pouso: { readonly de: number; readonly sobe: number; readonly vel: number; readonly longo: number; readonly rampa: number; readonly folga: number; resta: number; t: number } | null = null;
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
  /** O que da altura dela se mostra na tela (`altura_na_vista`), `falta` metros antes de onde ela está agora. */
  naVista(falta = 0): VooNaVista | null {
    if (!this.voando) return null;
    const h = Math.max(0, this.mostra - falta), d = this.d!;
    return { sobe: Math.max(0, h - d.cruza_m[1]), noAlto: quantoNoAlto(h, d), solta: clamp(this.acima / RENTE_ATE_M, 0, 1) };
  }
  /** Quanto a curva a inclina (rad): positivo para o lado em que o ângulo cresce. */
  get inclina(): number { return this.voando ? clamp(Math.atan((this.vel * this.gira) / PESO), -INCLINA, INCLINA) : 0; }

  /** A distância do pouso (m) a esta velocidade (m/s), de que o embalo do rasante não conta, de `alto` (m) acima do lugar: a rampa e, antes dela, o mergulho; ou a queda do rasante. */
  paraPousar(vel: number, alto = this.acima): number {
    if (this.d && this.pousaCaindo) {
      const v = Math.max(vel - this.embalo, TOCA_VEL), ja = Math.max(0, -this.sobe) / CAI, leva = queda(alto + (CAI * ja * ja) / 2) - ja, freia = Math.min(leva, (v - TOCA_VEL) / FREIA_CAINDO);
      return TOCA_M + v * leva - (FREIA_CAINDO * freia * freia) / 2;
    }
    return this.d ? this.rampa(vel, alto) + Math.max(0, alto - this.d.cruza_m[1]) * DIAGONAL : 0;
  }
  /** Solta, ela cai no rasante para pousar. Do que já vai rente ou torna a subir, o pouso comum é mais curto. */
  private get pousaCaindo(): boolean { return this.solta && this.cai !== null && this.rente === null && this.volta === null; }
  private rampa(vel: number, alto: number): number {
    const d = this.d!;
    return TOCA_M + Math.max(vel - this.embalo, TOCA_VEL) * d.pouso_s * (0.35 + 0.65 * clamp(alto / d.cruza_m[1], 0, 1));
  }

  /** Até onde a corrida a leva (m): acima das árvores médias da região. */
  private get teto(): number { return this.medio() + this.d!.teto_m; }

  /** O rasante: cai de asas recolhidas até rente ao chão, segue assim um pouco e volta à altura do voo comum; já nela, começa por uma batida forte. Em curso, não recomeça, e há uma pausa até o outro; sem caminho para ele antes do pouso, não o dá. Solta, a queda acaba no chão. Devolve se ela o dá. */
  rasante(): boolean {
    // A pausa é de quem voa: o pouso não espera por ela.
    if (this.solta && this.cai === null) {
      this.cai = 0;
      this.baixo = null;
      return true;
    }
    // Decolando ladeira acima ela demora a passar do que vem à frente, mas já tem altura para ele.
    if (!this.voando || this.pouso || !(this.alta || this.acima >= this.d!.cruza_m[0]) || this.cai !== null || this.pausa > 0) return false;
    const { cruza_m, rasante: r } = this.d!, leva = (this.acima - cruza_m[1] < COMUM_M ? r.golpe_s : 0) + queda(this.acima - r.rente_m) + RENTE_MIN_S;
    if (this.resta < this.rampa(this.vel, r.rente_m) + (this.vel + r.ganha_m_s) * leva) return false;
    this.cai = 0;
    this.baixo = null;
    return true;
  }
  /** O rasante acaba, ou o pouso o corta. */
  private nivelou(): void {
    if (this.cai !== null) this.pausa = this.d!.rasante.pausa_s;
    this.cai = this.rente = this.volta = null;
  }
  /** No rasante, o que está no chão embaixo dela está ao alcance do bico, e o mato se abre à passagem dela. */
  get aoAlcance(): boolean { return this.rente !== null && this.volta === null && this.baixa; }
  private get baixa(): boolean { return this.acima < RENTE_ATE * this.d!.cruza_m[0]; }
  /** Quanto as asas vão fechadas no rasante (0 a 1): só na queda, e a altura que falta as abre, para que no mais baixo ela já plane. */
  get fecha(): number { return this.cai === null || this.rente !== null || this.volta !== null || this.baixo === null ? 0 : smoothstep(...ABRE_M, this.altitude - this.baixo); }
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
      this.pouso = this.cai = this.rente = this.volta = null;
      this.embalo = 0;
      this.subiu = false;
      this.lenta = 1;
      // Um empurrão ou o fim de um bote não contam como velocidade dela.
      this.ritmo = Math.min(p.vel, this.pede) + ATIRA;
    }
    const acimaDoFim = this.altitude - p.fim(), desenha = p.traco !== null && this.parado < CRESCE_S;
    this.resta = p.falta === null || desenha ? Infinity : p.falta;
    this.solta = pode && !p.dirigida && (p.falta === null || p.paraPouso);
    this.encurtou = false;
    // O rasante já é a descida: caindo num caminho, ela não precisa da diagonal.
    const longo = this.cai === null || p.falta === null ? this.paraPousar(p.vel, acimaDoFim) : this.rampa(p.vel, acimaDoFim), fica = pode && !this.pousaCaindo && p.vento <= this.d.vento[1] && (p.falta === null ? p.dirigida : desenha || p.falta > (this.pouso ? Math.max(longo, this.pouso.resta) + SEGUE_M : longo));
    if (fica) this.noAr(dt, this.d, p);
    else this.pousar(dt, p, longo);
    if (this.voando) this.mostra = alturaNaVista(this.altitude, p.chao, p.medio, this.d);
  }

  private noChao(dt: number, p: PedidoDeVoo): void {
    if (p.vel < PARADA) this.ritmo = null;
    this.andou = p.vel > PARADA && (p.dirigida || p.falta !== null) ? this.andou + p.vel * dt : 0;
  }

  private noAr(dt: number, d: DadosDoVoo, p: PedidoDeVoo): void {
    if (this.pouso) {
      this.ritmo = p.vel - this.embalo;
      this.pouso = null;
      this.alta = false;
      this.jeito = 'bate';
    }
    const relevo = p.relevo(), { minima } = relevo, pede = this.cai === null ? relevo.sobe : relevo.segue, y = this.altitude, comum = d.cruza_m[1] - d.cruza_m[0], alta = minima + comum, urge = pede > SOBE;
    this.alta ||= y >= minima;
    if (!urge && this.acima <= d.cruza_m[1]) this.nivel = p.chao;
    this.planou = this.jeito === 'plana' ? this.planou + dt : 0;
    this.lenta = Math.max(SUBINDO_MIN, Math.min(1, EMPINA / Math.max(pede, 1e-3)));
    if (this.cai === null || this.volta !== null || (this.rente ?? 0) > d.rasante.rente_s) this.embalo = Math.max(0, this.embalo - (d.rasante.ganha_m_s * dt) / PASSA_S);
    if (this.cai !== null) return this.cair(dt, d, relevo);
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

  /** Um passo do rasante: cai cada vez mais depressa, e as asas a seguram a tempo de seguir rente ao que há embaixo; depois sobe em curva à altura comum. Pousando, segue rente até caber, e `toca` a leva ao chão. */
  private cair(dt: number, d: DadosDoVoo, { minima, rente: raso, segue }: Relevo, toca = false): void {
    const { ganha_m_s, golpe_s, rente_s, rente_m } = d.rasante, y = this.altitude, pousa = this.pouso !== null, rente = toca ? Math.min(raso, this.chao + rente_m) : raso, falta = y - (toca ? this.chao : rente);
    // Caindo do alto, a queda basta; já na altura comum, a velocidade vem das asas.
    if (this.cai === 0) {
      this.bateu = !pousa && this.acima < d.cruza_m[1] + COMUM_M ? golpe_s : 0;
      this.ladeira = 0;
    }
    this.ladeira = chega(this.ladeira, clamp((rente - (this.baixo ?? rente)) / dt, -EMPINA, EMPINA), dt, LADEIRA_S);
    this.baixo = rente;
    this.cai! += dt;
    const bate = this.golpe !== null;
    if (pousa) this.rente = this.volta = null;
    else if (this.rente !== null) this.rente += dt;
    // Por cima da copa ou do paredão ela ainda não está rente: desce depois deles.
    else if (!bate && falta < NIVELOU_M && this.baixa) this.rente = 0;
    if (this.volta !== null) this.volta += dt;
    else if (!pousa && (this.rente === null ? this.cai! > CAINDO_MAX_S : this.rente >= rente_s && this.resta - this.rampa(this.vel, d.cruza_m[1]) > this.vel * VOLTA_S)) this.volta = 0;
    this.jeito = bate ? 'golpe' : toca && falta < PATAS_M ? 'pousa' : this.volta !== null || (this.rente === null && this.sobe > SOBE && (!pousa || falta < 0 || segue > SOBE)) ? 'bate' : this.rente !== null || falta < ESTENDE_M ? 'rente' : 'rasante';
    // O que a obriga a subir não lhe deixa ganhar velocidade.
    if (!pousa && this.rente === null && this.volta === null && segue < SOBE && this.cai! > this.bateu * GOLPE_NO_ALTO) this.embalo = Math.min(ganha_m_s, this.embalo + (ganha_m_s * dt) / GANHA_S);
    const junto = SEGURA / ENCOSTA ** 2, desce = falta < junto ? Math.max(0, falta) * ENCOSTA : Math.min(CAI_MAX, Math.sqrt(2 * SEGURA * (falta - junto / 2)));
    const segueOChao = Math.min(EMPINA, this.ladeira + (falta < 0 ? -falta * DEVOLVE : -Math.max(desce, toca ? TOQUE : 0)));
    const quer = this.volta !== null ? Math.max(segueOChao, Math.min(VOLTA_MAX, Math.max(0, this.sobe) + VOLTA * dt)) : bate && falta > 0 ? 0 : segueOChao;
    this.sobe = Math.min(Math.max(quer, toca ? quer : Math.min(EMPINA, segue), this.sobe - CAI * dt), this.sobe + ARRANCA * dt);
    this.acima = Math.max(1e-3, this.acima + this.sobe * dt);
    if (this.volta !== null && (y >= minima || this.volta > VOLTA_MAX_S)) this.nivelou();
  }

  private pousar(dt: number, p: PedidoDeVoo, longo: number): void {
    if (this.pousaCaindo) return this.pousarCaindo(dt, p, longo);
    if (this.cai !== null) this.pouso = null;
    const resta = Math.min(p.falta ?? Infinity, longo), fim = p.falta === null ? p.chao : p.fim(), alta = this.d!.cruza_m[1];
    this.pouso ??= { de: this.altitude - fim, sobe: this.sobe, vel: Math.min(p.vel, this.pede), longo: Math.max(resta, TOCA_M + 0.1), rampa: Math.max(TOCA_M + 0.1, Math.min(resta, this.rampa(p.vel, this.altitude - fim))), folga: clamp(this.acima / RENTE_M, 0, 1), resta, t: 0 };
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
    const ergue = pousa && (u < 0.35 || p.vel < PARADA) ? 0 : Math.max(RENTE_M * o.folga, p.relevo().topo + FOLGA_M * o.folga - p.chao);
    y = Math.max(y, ergue);
    const antes = this.acima;
    this.acima = clamp(y, antes - (o.de > alta + 0.3 ? Math.min(MERGULHA, FREIA + FREIA_POR_M * antes) : DESCE_MAX) * dt, antes + (antes < ergue ? EMPINA : Math.max(SOBE, o.sobe)) * dt);
    this.sobe = (this.acima - antes) / dt;
    if (this.acima <= 1e-3) {
      this.acima = pousa ? 0 : 1e-3;
      if (pousa) this.tocou();
    }
  }

  /** O pouso pelo rasante: ela cai na velocidade em que vem, freia no fim e toca no primeiro chão em que cabe. */
  private pousarCaindo(dt: number, p: PedidoDeVoo, longo: number): void {
    const vel = this.pouso ? this.ritmo! : Math.min(p.vel - this.embalo, this.pede);
    this.encurtou = this.cai === 0;
    if (this.encurtou) this.pouso = null;
    const o = (this.pouso ??= { de: this.acima, sobe: this.sobe, vel, longo, rampa: longo, folga: 1, resta: longo, t: 0 });
    // Onde não cabe logo, o caminho até o lugar é mais comprido que a queda: rente, ela vai até lá sem frear.
    o.resta = p.falta === null || this.encurtou ? Math.max(0, o.resta - p.vel * dt) : p.falta;
    this.embalo = Math.max(0, this.embalo - (this.d!.rasante.ganha_m_s * dt) / PASSA_NO_POUSO_S);
    this.ritmo = Math.max(Math.min(vel, Math.sqrt(TOCA_VEL ** 2 + 2 * FREIA_CAINDO * Math.max(0, o.resta - TOCA_M))), vel - 2 * GANHA * dt);
    // Em cima da copa ela ainda não desce: a árvore não entra no que `pousa` vê.
    const relevo = p.relevo(), toca = (o.resta < CHEGANDO_M || p.vel < PARADA) && !relevo.copa && p.pousa();
    // Na ladeira a pique o chão já a encostou, e a queda deste passo a ergueria dele.
    const encostou = this.acima < TOCOU_M;
    this.cair(dt, this.d!, relevo, toca);
    if (toca && (encostou || this.acima < TOCOU_M)) this.tocou();
  }

  private tocou(): void {
    this.acima = this.sobe = this.gira = this.andou = this.agachou = this.parada = this.embalo = 0;
    this.alta = this.solta = false;
    this.pouso = this.cai = this.rente = this.volta = null;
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
