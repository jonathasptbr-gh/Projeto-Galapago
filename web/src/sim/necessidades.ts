/**
 * NECESSIDADES E BARRA UNIFICADA (E1 → E1b do esqueleto, 2026-12-17).
 * Regra pura (sem DOM nem relógio): quem chama passa o tempo real já
 * multiplicado pelo relógio de teste. Números em `dados/necessidades.json`
 * (bloco `barra`). Guia: `docs/guias/criatura.md#sobrevivência-e1`.
 *
 * - **A vida é a caixa; fome | sede | sono são a energia.** Não há estamina
 *   separada: cada ação gasta pela sua **receita** (fome = habilidades;
 *   sede = movimento; sono = estar acordada e cada comando do jogador).
 * - **Trecho zerado** tira vida, anula a regeneração e bloqueia: fome →
 *   habilidades; sede → corrida e pulo (andar sai fraco); sono → ela apaga e
 *   ignora os comandos; sozinha só acorda com o sono cheio, e o toque nela a
 *   acorda a partir de `sono_acorda_toque`. O golpe e o fogo a acordam sempre
 *   (`acordarPorGolpe`); quase sem sono, ela desmaia de novo em segundos.
 * - **Regeneração passiva** pela carga média dos trechos.
 * - **A caixa ferida aperta a linha:** nenhum trecho passa da vida.
 * - **Frio, calor e queimadura** são ícones com dano baixo e constante; o
 *   frio gasta fome e o calor gasta sede, sem cortar a regeneração. O gasto
 *   é absoluto: a caixa ferida só deixa os trechos menores (`sim/frio_sono.ts` diz a sentida).
 * E2: `comer` e `beber` repõem (a decisão de quando é `sim/comer.ts`);
 * E3: dormir repõe o sono. `repor` é o jeito de teste de encher.
 */

import type { DefsBarraFisica } from './barra';
import type { DefsComer } from './comer';
import type { DefsFrioSono } from './frio_sono';
import type { DefsFases } from './fases';
import type { DefsAfinidade, DefsInstinto } from './instinto';
import { clamp01, clamp01Seguro } from './rng';

export type Necessidade = 'fome' | 'sede' | 'sono';
export const NECESSIDADES: readonly Necessidade[] = ['fome', 'sede', 'sono'];

/** O que o corpo está fazendo, do mais barato ao mais caro. */
export type AcaoCorpo = 'parado' | 'andando' | 'trote' | 'sprint' | 'nado';

/** Quanto uma ação puxa de cada trecho (0..1 da barra cheia). */
export type Receita = Partial<Record<Necessidade, number>>;

/**
 * Gastos pontuais: o comando do jogador, o pulo automático, o BOTE (o pulo
 * manual, E2b) e as habilidades por gesto: tiro = fogo, segurar parado =
 * cratera, bote = vento. E3c: `esbarrao` é o balanço da corrida numa árvore de
 * fruto (sede, como o pulo).
 */
export type Evento = 'comando' | 'pulo' | 'bote' | 'cratera' | 'fogo' | 'vento' | 'esbarrao' | 'mordida';
/** Gastos contínuos, por segundo real de uso (correr = água, E2b). */
export type EventoContinuo = 'agua';
/** Eventos de movimento: sede zerada não os deixa sair. */
const MOVIMENTO: readonly Evento[] = ['pulo', 'bote', 'esbarrao'];

/** Ícones do canto da caixa. */
export type Icone = 'frio' | 'calor' | 'queimadura' | 'veneno';
export const ICONES: readonly Icone[] = ['frio', 'calor', 'queimadura', 'veneno'];

export interface DefsBarra {
  /** Gasto por dia de jogo em cada ação (dormindo vale o de `parado` × `fator_dormindo`). */
  gasto_dia: Record<AcaoCorpo, Receita>;
  /** O sono cai isto por dia de jogo acordada, além da receita da ação. */
  sono_acordada_dia: number;
  /** Gasto de cada evento pontual. */
  gasto_evento: Record<Evento, Receita>;
  /** Gasto por segundo real das habilidades contínuas. */
  gasto_s: Record<EventoContinuo, Receita>;
  /** Cada trecho zerado tira a vida inteira neste prazo (dias de jogo; somam). */
  vida_dias_por_trecho_zerado: number;
  /** Com os três trechos cheios, a vida volta inteira neste prazo (dias de jogo). */
  regenera_dias: number;
  /** Multiplicador da velocidade de andar com a sede zerada (ação fraca). */
  fraco_velocidade: number;
  /**
   * Apagada (sono zerado), ela só acorda sozinha com o sono cheio (até a
   * caixa); o toque nela a acorda a partir desta fração da caixa (E1b, c).
   */
  sono_acorda_toque: number;
  /** Acordada por golpe ou fogo com o sono abaixo desta fração da caixa, ela desmaia de novo… */
  golpe_desmaia_abaixo: number;
  /** …estes segundos reais depois do último dano. */
  golpe_desmaia_s: number;
  /** R9: trecho abaixo desta fração da caixa mostra o ícone (alerta). */
  alerta_baixo: number;
  /** R9: o golpe na vida fica em tom claro estes segundos reais… */
  rastro_segura_s: number;
  /** …e some em tantos segundos reais. */
  rastro_cai_s: number;
  /** R12: as medidas da barra física (`sim/barra`). */
  fisica: DefsBarraFisica;
  /** Queimadura: vida por segundo real enquanto dura. */
  queimadura_vida_s: number;
  /** Queimadura: segundos reais que dura depois de sair do fogo. */
  queimadura_dura_s: number;
  /** E3b — envenenado (tóxico): vida e sede por segundo real enquanto dura. */
  veneno_vida_s: number;
  veneno_sede_s: number;
  /** Teto (s reais) do veneno acumulado por mordidas seguidas. */
  veneno_max_s: number;
}

export interface DefsNecessidades {
  barra: DefsBarra;
  relogio_teste: number[];
  segundos_morto: number;
  /** E2: comer e beber. */
  comer: DefsComer;
  /** E3: sono, frio, calor e molhado. */
  frio_sono: DefsFrioSono;
  /** E5: fases da vida e relatório noturno. */
  fases: DefsFases;
  /** E3b: instinto de fome e procura de abrigo. */
  instinto: DefsInstinto;
  /** E3b: afinidade mínima (oculta). */
  afinidade: DefsAfinidade;
}

/** E3: o que o lugar e o corpo dão ao passo (sem isto, não há frio, calor nem sono). */
export interface AmbientePasso {
  /** Temperatura sentida (°C) para o frio: molhado esfria, abrigo aquece. */
  sentidaC: number;
  /** Temperatura sentida (°C) para o calor: molhado e sombra refrescam. Sem ela, `sentidaC`. */
  calorC?: number;
  dormindo: boolean;
  /** Multiplicador da recuperação do sono (abrigo). */
  ritmoSono: number;
  /** E5b: molhado 0..1 — o frio dói mais (`frio_molhado_dano_x`). */
  molhado?: number;
}

/** O que matou: um trecho zerado, o tóxico (E2) ou um ícone. */
export type CausaMorte = Necessidade | 'veneno' | 'frio' | 'calor' | 'fogo';

/** Leitura do corpo para escolher a ação (o mais caro vence). */
export function acaoDoCorpo(c: { nadando: boolean; correndo: boolean; andando: boolean; trotando: boolean }): AcaoCorpo {
  if (c.nadando) return 'nado';
  if (c.correndo && c.andando) return 'sprint';
  if (!c.andando) return 'parado';
  return c.trotando ? 'trote' : 'andando';
}

/** E5c: a barra no save (`sim/salvar_vida`). */
export interface EstadoNecessidades {
  fome: number;
  sede: number;
  sono: number;
  vida: number;
  venenoS: number;
  queimaduraS: number;
  apagada: boolean;
  /** Segundos que faltam para o desmaio, acordada por golpe quase sem sono (ausente: não vai desmaiar). */
  desmaioS?: number;
}

export class Necessidades {
  /** 1 = cheio, 0 = zerado. "Fome 1" é saciado. Nunca passam da vida. */
  fome = 1;
  sede = 1;
  sono = 1;
  /** A caixa: 1 = inteira. */
  vida = 1;
  /** Vida zero: fica morta até o recomeço (o passo não mexe mais em nada). */
  morta = false;
  /** O que matou (o primeiro trecho zerado, senão o ícone), para a frase da morte. */
  causa: CausaMorte | null = null;
  /** E5: resistência ao frio (fase × escolhas); divide o dano e a fome do frio. */
  resistenciaFrio = 1;
  /**
   * E5b — especialização (`sim/fases`): multiplicador do gasto por
   * `"<ação|evento|frio>.<fome|sede|sono>"` (0,8 = 20 % menos); sem chave, 1.
   */
  receitaX: Record<string, number> = {};
  /** Ícones do último passo. */
  frio = false;
  calor = false;
  /** Segundos reais de queimadura que ainda faltam. */
  queimaduraS = 0;
  /** E3b: segundos reais de veneno que ainda faltam (ícone de envenenado). */
  venenoS = 0;
  /** Sono zerado: apagou e ignora os comandos até o sono encher (ou o toque, `acordarPorToque`). */
  apagada = false;
  /** Acordada por golpe quase sem sono: segundos reais até desmaiar de novo (0 = não vai). */
  desmaioS = 0;
  /** E4: o dano direto que matou (mordida); vence a necessidade na frase. */
  causaDano: 'predador' | 'fogo' | null = null;

  constructor(
    private readonly defs: DefsNecessidades,
    /** Segundos reais de um dia de jogo a 1× (`segundos_reais_por_dia`). */
    private readonly sPorDia: number,
  ) {}

  /**
   * Avança `dt` segundos (reais × relógio de teste); `dtReal` são os segundos
   * reais (a queimadura). Devolve true no quadro da morte.
   */
  passo(dt: number, acao: AcaoCorpo, amb?: AmbientePasso, dtReal = dt): boolean {
    if (this.morta || !(dt > 0)) return false;
    const B = this.defs.barra;
    const fs = this.defs.frio_sono;
    const dias = dt / this.sPorDia;
    const dormindo = !!amb?.dormindo || this.apagada;
    // A receita da ação; dormindo vale a de parado, mais devagar, e o sono sobe.
    const r = B.gasto_dia[dormindo ? 'parado' : acao] ?? B.gasto_dia.andando;
    const k = dormindo ? fs.fator_dormindo : 1;
    const alvo = dormindo ? 'parado' : acao;
    this.fome -= (r.fome ?? 0) * k * dias * this.x(alvo, 'fome');
    this.sede -= (r.sede ?? 0) * k * dias * this.x(alvo, 'sede');
    if (dormindo) this.sono += (dias * 24 * (amb?.ritmoSono ?? 1)) / fs.horas_para_descansar;
    else this.sono -= (B.sono_acordada_dia + (r.sono ?? 0) * this.x(alvo, 'sono')) * dias;
    // Ícones: frio (gasta fome), calor (gasta sede), queimadura (tempo real).
    let dano = 0;
    let icone: CausaMorte | null = null;
    this.frio = this.calor = false;
    if (amb) {
      const falta = fs.limiar_c - amb.sentidaC;
      if (falta > 0) {
        this.frio = true;
        // E5b: molhada, o frio dói mais (o "começa mais cedo" é a sentida, `molhado_c`).
        const molhado = clamp01(amb.molhado ?? 0);
        dano += (fs.frio_vida_dia * dias * (1 + molhado * fs.frio_molhado_dano_x)) / this.resistenciaFrio;
        this.fome -= (falta * fs.frio_fome_dia_por_grau * dias * this.x('frio', 'fome')) / this.resistenciaFrio;
        icone = 'frio';
      }
      const excesso = (amb.calorC ?? amb.sentidaC) - fs.limiar_calor_c;
      if (excesso > 0) {
        this.calor = true;
        dano += fs.calor_vida_dia * dias;
        this.sede -= excesso * fs.calor_sede_dia_por_grau * dias;
        icone ??= 'calor';
      }
    }
    if (this.queimaduraS > 0 && dtReal > 0) {
      const s = Math.min(this.queimaduraS, dtReal);
      this.queimaduraS -= s;
      dano += B.queimadura_vida_s * s;
      icone = 'fogo';
    }
    // E3b: envenenado — dano baixo por segundo por um tempo, gastando sede.
    if (this.venenoS > 0 && dtReal > 0) {
      const s = Math.min(this.venenoS, dtReal);
      this.venenoS -= s;
      dano += B.veneno_vida_s * s;
      this.sede -= B.veneno_sede_s * s;
      icone = 'veneno';
    }
    this.fome = Math.max(0, this.fome);
    this.sede = Math.max(0, this.sede);
    this.sono = Math.max(0, this.sono);
    // Trecho zerado tira vida e anula a regeneração; senão, regenera pela carga.
    const zeradas = NECESSIDADES.filter((n) => this[n] <= 0);
    if (zeradas.length) {
      dano += (dias * zeradas.length) / B.vida_dias_por_trecho_zerado;
      const segue = this.causa === 'fome' || this.causa === 'sede' || this.causa === 'sono' ? this[this.causa] <= 0 : false;
      if (!segue) this.causa = zeradas[0];
    } else {
      const carga = (this.fome + this.sede + this.sono) / 3;
      this.vida = Math.min(1, this.vida + (dias * carga) / B.regenera_dias);
      if (icone) this.causa = icone;
    }
    this.vida = this.vida - dano > 1e-12 ? this.vida - dano : 0;
    // Sono zerado: apaga; sozinha, só acorda com o sono cheio (até a caixa).
    this.apertar();
    // Queimando ela não apaga; quem a acordou foi o golpe, e o prazo dele conta do último dano.
    const queima = this.queimaduraS > 0;
    if (!this.apagada && queima && (this.desmaioS > 0 || this.sono <= 0)) this.desmaioS = B.golpe_desmaia_s;
    else if (this.desmaioS > 0) {
      this.desmaioS = Math.max(0, this.desmaioS - dtReal);
      if (this.desmaioS === 0) this.apagada = true;
    } else if (this.sono <= 0) this.apagada = true;
    else if (this.apagada && this.sono >= clamp01Seguro(this.vida) - 1e-9) this.apagada = false;
    if (this.vida <= 0) {
      if (!zeradas.length && icone) this.causa = icone;
      this.morta = true;
      return true;
    }
    return false;
  }

  /** A caixa ferida aperta a linha: nenhum trecho passa da vida. */
  private apertar(): void {
    const teto = clamp01Seguro(this.vida);
    if (this.fome > teto) this.fome = teto;
    if (this.sede > teto) this.sede = teto;
    if (this.sono > teto) this.sono = teto;
  }

  /**
   * E1b (c): o toque do jogador acorda a apagada a partir de
   * `sono_acorda_toque` da caixa. Devolve true se acordou.
   */
  acordarPorToque(): boolean {
    if (this.morta || !this.apagada) return false;
    if (this.sono / Math.max(1e-6, this.vida) < this.defs.barra.sono_acorda_toque) return false;
    this.apagada = false;
    return true;
  }

  /**
   * O golpe e o fogo acordam a que dorme, mesmo apagada de exaustão. Quase sem
   * sono, ela desmaia de novo em `golpe_desmaia_s`, contados do último dano.
   * Chamar ANTES de `ferir`: a vida que o golpe tira aumenta a fração do sono.
   */
  acordarPorGolpe(dormindo: boolean): void {
    if (this.morta) return;
    const B = this.defs.barra;
    const quaseSemSono = this.sono / Math.max(1e-6, this.vida) < B.golpe_desmaia_abaixo;
    if (this.desmaioS > 0 || ((dormindo || this.apagada) && quaseSemSono)) this.desmaioS = B.golpe_desmaia_s;
    this.apagada = false;
  }

  /** O que o trecho zerado bloqueia agora (quem aplica é o corpo e o `main`). */
  bloqueios(): { habilidades: boolean; correr: boolean; pular: boolean; semControle: boolean } {
    const sem = this.sede <= 0;
    return { habilidades: this.fome <= 0, correr: sem, pular: sem, semControle: this.apagada };
  }

  /** A ação fraca: andar com a sede zerada sai mais devagar. */
  fatorAndar(): number {
    return this.sede <= 0 ? this.defs.barra.fraco_velocidade : 1;
  }

  /**
   * Gasta a receita de um evento. Devolve false (e não gasta) quando o evento
   * não sai: habilidade com a fome zerada, pulo com a sede zerada, comando
   * com ela apagada.
   */
  gastar(e: Evento): boolean {
    if (this.morta) return false;
    if (e === 'comando' ? this.apagada : MOVIMENTO.includes(e) ? this.sede <= 0 : this.fome <= 0) return false;
    this.aplicar(this.defs.barra.gasto_evento[e], 1, e);
    return true;
  }

  /** Gasta `dtReal` segundos de uma habilidade contínua; fome zerada, não sai. */
  gastarContinuo(e: EventoContinuo, dtReal: number): boolean {
    if (this.morta || this.fome <= 0) return false;
    this.aplicar(this.defs.barra.gasto_s[e], Math.max(0, dtReal), e);
    return true;
  }

  private aplicar(r: Receita | undefined, vezes: number, alvo: string): void {
    if (!r) return;
    for (const n of NECESSIDADES) this[n] = Math.max(0, this[n] - (r[n] ?? 0) * vezes * this.x(alvo, n));
  }

  /** E5b: o multiplicador da especialização para `alvo.nec` (1 sem mudança). */
  private x(alvo: string, n: Necessidade): number {
    return this.receitaX[`${alvo}.${n}`] ?? 1;
  }

  /** E3b: o tóxico acende o ícone de envenenado por `s` s reais (soma, até o teto). */
  envenenar(s: number): void {
    if (!this.morta && s > 0) this.venenoS = Math.min(this.defs.barra.veneno_max_s, this.venenoS + s);
  }

  /** E4: estar no fogo acende (ou renova) a queimadura. */
  queimar(): void {
    if (!this.morta) this.queimaduraS = this.defs.barra.queimadura_dura_s;
  }

  /**
   * E2: uma mordida — repõe `fome` (até a vida; o tóxico do E3b é
   * `envenenar`). E3b: a fruta suculenta repõe também `sede`.
   */
  comer(fome: number, sede = 0): void {
    if (this.morta) return;
    this.fome = Math.min(clamp01Seguro(this.vida), this.fome + Math.max(0, fome));
    if (sede > 0) this.sede = Math.min(clamp01Seguro(this.vida), this.sede + sede);
  }

  /** E2: beber `dt` segundos a `porSegundo` de sede por segundo (até a vida). */
  beber(dt: number, porSegundo: number): void {
    if (this.morta || !(dt > 0)) return;
    this.sede = Math.min(clamp01Seguro(this.vida), this.sede + dt * porSegundo);
  }

  /** Teste: enche os três trechos até a caixa (a vida volta sozinha depois) e apaga os ícones. */
  repor(): void {
    const teto = clamp01Seguro(this.vida);
    this.fome = teto;
    this.sede = teto;
    this.sono = teto;
    this.queimaduraS = 0;
    this.venenoS = 0;
    this.apagada = false;
    this.desmaioS = 0;
    this.causa = null;
  }

  /** E4: dano direto na vida (mordida). Devolve true no quadro da morte. */
  ferir(dano: number, causa: 'predador' | 'fogo'): boolean {
    if (this.morta || !(dano > 0)) return false;
    // O resto de arredondamento (5 × 0,2 ≠ 1 em ponto flutuante) não salva.
    this.vida = this.vida - dano > 1e-9 ? this.vida - dano : 0;
    this.apertar();
    if (this.vida > 0) return false;
    this.causaDano = causa;
    this.morta = true;
    return true;
  }

  /** Ícones acesos agora. */
  icones(): Icone[] {
    const r: Icone[] = [];
    if (this.frio) r.push('frio');
    if (this.calor) r.push('calor');
    if (this.queimaduraS > 0) r.push('queimadura');
    if (this.venenoS > 0) r.push('veneno');
    return r;
  }

  /** E5c: o que vai ao save (a morta não vai: a morte apaga a vida guardada). */
  exportar(): EstadoNecessidades {
    return { fome: this.fome, sede: this.sede, sono: this.sono, vida: this.vida, venenoS: this.venenoS, queimaduraS: this.queimaduraS, apagada: this.apagada, ...(this.desmaioS > 0 ? { desmaioS: this.desmaioS } : {}) };
  }

  /** E5c: volta do save (números fora da faixa são presos; nenhum trecho passa da vida). */
  importar(e: EstadoNecessidades): void {
    const n = (v: number, max = 1): number => (Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : max);
    this.vida = Math.max(1e-3, n(e.vida));
    this.fome = n(e.fome, this.vida);
    this.sede = n(e.sede, this.vida);
    this.sono = n(e.sono, this.vida);
    const s = (v: number): number => (Number.isFinite(v) && v > 0 ? Math.min(v, 3600) : 0);
    this.venenoS = s(e.venenoS);
    this.queimaduraS = s(e.queimaduraS);
    this.apagada = !!e.apagada;
    this.desmaioS = this.apagada ? 0 : Math.min(this.defs.barra.golpe_desmaia_s, s(e.desmaioS ?? 0));
    this.morta = false;
    this.causa = null;
    this.causaDano = null;
  }

  /** Para o registro e a HUD. */
  estado(): { fome: number; sede: number; sono: number; vida: number; morta: boolean; icones: Icone[]; apagada: boolean } {
    const r = (v: number) => Number(v.toFixed(3));
    return { fome: r(this.fome), sede: r(this.sede), sono: r(this.sono), vida: r(this.vida), morta: this.morta, icones: this.icones(), apagada: this.apagada };
  }
}

/**
 * Segundos reais, numa ação constante e sem ícones, da partida cheia até um trecho zerar.
 * @soTeste a conta fechada que confere o passo a passo da barra.
 */
export function segundosAtePerderVida(defs: DefsNecessidades, sPorDia: number, acao: AcaoCorpo): number {
  const B = defs.barra;
  const r = B.gasto_dia[acao];
  const porDia = [r.fome ?? 0, r.sede ?? 0, B.sono_acordada_dia + (r.sono ?? 0)];
  return sPorDia / Math.max(...porDia);
}

/** Frase curta da morte. */
export function fraseDaMorte(causa: CausaMorte | 'predador' | null): string {
  if (causa === 'veneno') return 'MORREU ENVENENADO';
  if (causa === 'predador') return 'MORTO POR PREDADOR';
  if (causa === 'fogo') return 'QUEIMADO';
  if (causa === 'fome') return 'MORREU DE FOME';
  if (causa === 'sede') return 'MORREU DE SEDE';
  if (causa === 'sono') return 'MORREU DE CANSAÇO';
  if (causa === 'frio') return 'MORREU DE FRIO';
  if (causa === 'calor') return 'MORREU DE CALOR';
  return 'MORREU';
}

export const CHAVE_SOBREVIVENCIA = 'galapago-sobrevivencia';

/** SOBREVIVÊNCIA começa DESLIGADA (operador, 2026-12-17): só `'1'` guardado liga. */
export function sobrevivenciaLigada(guardado: string | null): boolean {
  return guardado === '1';
}

/**
 * URL do recomeço: a mesma semente, sem o canto da janela (`x`, `z`). Sem o
 * canto, o boot cai na origem da semente (`origemDoSelo`), no mesmo mundo. Sem o
 * `#` também: com ele, ir para o mesmo endereço só rola a página.
 */
export function urlDoRecomeco(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('x');
  url.searchParams.delete('z');
  url.hash = '';
  return url.toString();
}

/**
 * Rede de segurança do MAPA DE TESTES (AC21): durante o roteiro a criatura
 * não morre. Segura a vida e os três trechos num piso (fração da caixa), desfaz
 * a morte do quadro e devolve se precisou mexer. Acima do piso, nada muda:
 * a fome, a sede e o sono seguem caindo e o operador vê o efeito.
 */
export function amparar(nec: Necessidades, piso = 0.15): boolean {
  let mexeu = false;
  if (nec.morta) {
    nec.morta = false;
    nec.causa = null;
    nec.causaDano = null;
    mexeu = true;
  }
  if (nec.vida < piso) { nec.vida = piso; mexeu = true; }
  const minimo = piso * nec.vida;
  for (const k of ['fome', 'sede', 'sono'] as const) {
    if (nec[k] < minimo) { nec[k] = minimo; mexeu = true; if (k === 'sono') nec.desmaioS = 0; }
  }
  return mexeu;
}

/** Próximo passo do relógio de teste (1× → 10× → 60× → 1×). */
export function proximoRelogioTeste(atual: number, opcoes: readonly number[]): number {
  const i = opcoes.indexOf(atual);
  return opcoes[(i + 1) % opcoes.length] ?? 1;
}

/**
 * O passo do quadro com a opção: desligada, nada cai e nada morre (o jogo é o
 * de antes). `relogio` é o RELÓGIO DE TESTE (1×, 10×, 60×); `dt` é real.
 */
export function passoDaOpcao(ligada: boolean, nec: Necessidades, dt: number, relogio: number, acao: AcaoCorpo, amb?: AmbientePasso): boolean {
  return ligada ? nec.passo(dt * relogio, acao, amb, dt) : false;
}

/**
 * A energia do sprint no corpo: ligada, a estamina deixa de existir — correr
 * só depende da sede (cheia o bastante para sair, zerada não corre).
 * Desligada, a do corpo, como antes.
 */
export function energiaDoSprint(ligada: boolean, nec: Necessidades, energiaDoCorpo: number): number {
  if (!ligada || nec.morta) return energiaDoCorpo;
  return nec.sede > 0 ? 1 : 0;
}

/** Multiplicador do tamanho do lobo: o da fase (E5) só com a opção ligada. */
export function escalaDoPorte(ligada: boolean, escalaDaFase: number): number {
  return ligada ? escalaDaFase : 1;
}

/**
 * B35: o porte do lobo sai SEMPRE da medida de nascença (escala e pé), nunca
 * da atual: desligar a opção volta exatamente ao tamanho normal, por mais
 * trocas de fase e de opção que tenham acontecido.
 */
export function porteDoLobo(ligada: boolean, escalaDaFase: number, base: { escala: number; foot: number }): { escala: number; foot: number } {
  const k = escalaDoPorte(ligada, escalaDaFase);
  return { escala: base.escala * k, foot: base.foot * k };
}
