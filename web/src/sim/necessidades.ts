/**
 * NECESSIDADES (E1 do esqueleto, 2026-12-16): fome, sede e sono caem com o
 * tempo e com a ação; a necessidade zerada tira vida; vida zero é a morte.
 * Regra pura (sem DOM nem relógio): quem chama passa o tempo real já
 * multiplicado pelo relógio de teste. Números em `dados/necessidades.json`.
 * E2: `comer` e `beber` repõem (a decisão de quando é `sim/comer.ts`);
 * E3: dormir repõe o sono e o frio gasta o CALOR (`sim/frio_sono.ts`; sem
 * o ambiente no passo, nada disso anda). `repor` é o jeito de teste de encher.
 */

import type { DefsComer } from './comer';
import type { DefsFrioSono } from './frio_sono';
import type { DefsFases } from './fases';

export type Necessidade = 'fome' | 'sede' | 'sono';
export const NECESSIDADES: readonly Necessidade[] = ['fome', 'sede', 'sono'];

/** O que o corpo está fazendo, do mais barato ao mais caro. */
export type AcaoCorpo = 'parado' | 'andando' | 'trote' | 'sprint' | 'nado';

export interface DefsNecessidades {
  dias_ate_zerar: Record<Necessidade, number>;
  fator_acao: Record<AcaoCorpo, number>;
  vida_dias_por_necessidade_zerada: number;
  vida_dias_para_recuperar: number;
  relogio_teste: number[];
  segundos_morto: number;
  /** E2: comer e beber. */
  comer: DefsComer;
  /** E3: sono, frio e molhado. */
  frio_sono: DefsFrioSono;
  /** E5: fases da vida e relatório noturno. */
  fases: DefsFases;
}

/** E3: o que o lugar e o corpo dão ao passo (sem isto, o passo é o do E1). */
export interface AmbientePasso {
  /** Temperatura sentida (°C), já com molhado e abrigo. */
  sentidaC: number;
  dormindo: boolean;
  /** Multiplicador da recuperação do sono (abrigo). */
  ritmoSono: number;
}

/** O que matou: uma necessidade zerada ou o tóxico (E2). */
export type CausaMorte = Necessidade | 'veneno' | 'frio';

/** Leitura do corpo para escolher a ação (o mais caro vence). */
export function acaoDoCorpo(c: { nadando: boolean; correndo: boolean; andando: boolean; trotando: boolean }): AcaoCorpo {
  if (c.nadando) return 'nado';
  if (c.correndo && c.andando) return 'sprint';
  if (!c.andando) return 'parado';
  return c.trotando ? 'trote' : 'andando';
}

export class Necessidades {
  /** 1 = cheio, 0 = zerado. "Fome 1" é saciado. */
  fome = 1;
  sede = 1;
  sono = 1;
  vida = 1;
  /** E3: 1 = aquecida; o frio gasta, o calor do lugar repõe. É o teto da estamina. */
  calor = 1;
  /** Vida zero: fica morta até o recomeço (o passo não mexe mais em nada). */
  morta = false;
  /** A necessidade que matou (a primeira zerada), para a frase da morte. */
  causa: CausaMorte | null = null;
  /** E5: resistência ao frio (fase × escolhas); divide a queda do calor. */
  resistenciaFrio = 1;

  constructor(
    private readonly defs: DefsNecessidades,
    /** Segundos reais de um dia de jogo a 1× (`segundos_reais_por_dia`). */
    private readonly sPorDia: number,
  ) {}

  /** Avança `dt` segundos (reais × relógio de teste). Devolve true no quadro da morte. */
  passo(dt: number, acao: AcaoCorpo, amb?: AmbientePasso): boolean {
    if (this.morta || !(dt > 0)) return false;
    const fs = this.defs.frio_sono;
    const dormindo = !!amb?.dormindo && !!fs;
    const fator = dormindo ? fs.fator_dormindo : (this.defs.fator_acao[acao] ?? 1);
    const dias = dt / this.sPorDia;
    for (const n of NECESSIDADES) {
      if (n === 'sono' && dormindo) {
        this.sono = Math.min(1, this.sono + (dias * 24 * amb!.ritmoSono) / fs.horas_para_descansar);
        continue;
      }
      const prazo = this.defs.dias_ate_zerar[n];
      if (prazo > 0) this[n] = Math.max(0, this[n] - (dias * fator) / prazo);
    }
    if (amb && fs) {
      const falta = fs.limiar_c - amb.sentidaC;
      this.calor = falta > 0
        ? Math.max(0, this.calor - (dias * falta) / (fs.grau_dias * this.resistenciaFrio))
        : Math.min(1, this.calor + dias / fs.dias_para_aquecer);
    }
    const zeradas: (Necessidade | 'frio')[] = NECESSIDADES.filter((n) => this[n] <= 0);
    if (this.calor <= 0) zeradas.push('frio');
    if (zeradas.length) {
      const segue = this.causa === 'frio' ? this.calor <= 0 : this.causa !== null && this.causa !== 'veneno' && this[this.causa] <= 0;
      if (!segue) this.causa = zeradas[0];
      this.vida = Math.max(0, this.vida - (dias * zeradas.length) / this.defs.vida_dias_por_necessidade_zerada);
    } else {
      this.vida = Math.min(1, this.vida + dias / this.defs.vida_dias_para_recuperar);
    }
    if (this.vida <= 0) {
      this.morta = true;
      return true;
    }
    return false;
  }

  /**
   * E2: uma mordida — repõe `fome` e tira `vida` (o tóxico). Devolve true se
   * a mordida matou.
   */
  comer(fome: number, vida = 0): boolean {
    if (this.morta) return false;
    this.fome = Math.min(1, this.fome + Math.max(0, fome));
    if (vida > 0) {
      this.vida = Math.max(0, this.vida - vida);
      if (this.vida <= 0) {
        this.causa = 'veneno';
        this.morta = true;
        return true;
      }
    }
    return false;
  }

  /** E2: beber `dt` segundos a `porSegundo` de sede por segundo. */
  beber(dt: number, porSegundo: number): void {
    if (this.morta || !(dt > 0)) return;
    this.sede = Math.min(1, this.sede + dt * porSegundo);
  }

  /** Teste: enche as três necessidades (a vida volta sozinha depois). */
  repor(): void {
    this.fome = 1;
    this.sede = 1;
    this.sono = 1;
    this.calor = 1;
    this.causa = null;
  }

  /** E4: o dano que matou (mordida, fogo); vence a necessidade na frase. */
  causaDano: 'predador' | 'fogo' | null = null;

  /** E4: dano direto na vida (mordida, fogo). Devolve true no quadro da morte. */
  ferir(dano: number, causa: 'predador' | 'fogo'): boolean {
    if (this.morta || !(dano > 0)) return false;
    // O resto de arredondamento (5 × 0,2 ≠ 1 em ponto flutuante) não salva.
    this.vida = this.vida - dano > 1e-9 ? this.vida - dano : 0;
    if (this.vida > 0) return false;
    this.causaDano = causa;
    this.morta = true;
    return true;
  }

  /** Para o registro e a HUD. */
  estado(): { fome: number; sede: number; sono: number; calor: number; vida: number; morta: boolean } {
    const r = (v: number) => Number(v.toFixed(3));
    return { fome: r(this.fome), sede: r(this.sede), sono: r(this.sono), calor: r(this.calor), vida: r(this.vida), morta: this.morta };
  }
}

/** Segundos reais, numa ação constante, da partida cheia até começar a perder vida. */
export function segundosAtePerderVida(defs: DefsNecessidades, sPorDia: number, acao: AcaoCorpo): number {
  const menor = Math.min(...NECESSIDADES.map((n) => defs.dias_ate_zerar[n]));
  return (menor * sPorDia) / (defs.fator_acao[acao] ?? 1);
}

/** Frase curta da morte. */
export function fraseDaMorte(causa: CausaMorte | 'predador' | 'fogo' | null): string {
  if (causa === 'veneno') return 'MORREU ENVENENADO';
  if (causa === 'predador') return 'MORTO POR PREDADOR';
  if (causa === 'fogo') return 'QUEIMADO';
  if (causa === 'fome') return 'MORREU DE FOME';
  if (causa === 'sede') return 'MORREU DE SEDE';
  if (causa === 'sono') return 'MORREU DE CANSAÇO';
  if (causa === 'frio') return 'MORREU DE FRIO';
  return 'MORREU';
}

export const CHAVE_SOBREVIVENCIA = 'galapago-sobrevivencia';

/** SOBREVIVÊNCIA começa ligada: só `'0'` guardado desliga. */
export function sobrevivenciaLigada(guardado: string | null): boolean {
  return guardado !== '0';
}

/**
 * URL do recomeço: a mesma semente, sem o canto da janela (`x`, `z`). Sem o
 * canto, o boot cai na origem da semente (`origemDoSelo`), no mesmo mundo.
 */
export function urlDoRecomeco(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('x');
  url.searchParams.delete('z');
  return url.toString();
}

/** Próximo passo do relógio de teste (1× → 10× → 60× → 1×). */
export function proximoRelogioTeste(atual: number, opcoes: readonly number[]): number {
  const i = opcoes.indexOf(atual);
  return opcoes[(i + 1) % opcoes.length] ?? 1;
}

/**
 * O passo do quadro com a opção: desligada, nada cai e nada morre (o jogo é o
 * de antes). `relogio` é o RELÓGIO DE TESTE (1×, 10×, 60×).
 */
export function passoDaOpcao(ligada: boolean, nec: Necessidades, dt: number, relogio: number, acao: AcaoCorpo, amb?: AmbientePasso): boolean {
  return ligada ? nec.passo(dt * relogio, acao, amb) : false;
}

/** E3: o teto da estamina (energia do sprint) é o calor; desligada, 1. */
export function tetoDaEstamina(ligada: boolean, nec: Necessidades): number {
  return ligada && !nec.morta ? nec.calor : 1;
}

/** Multiplicador do tamanho do lobo: o da fase (E5) só com a opção ligada. */
export function escalaDoPorte(ligada: boolean, escalaDaFase: number): number {
  return ligada ? escalaDaFase : 1;
}
