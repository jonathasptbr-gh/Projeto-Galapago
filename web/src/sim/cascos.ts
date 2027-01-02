/**
 * OS CASCOS NO CHÃO (docs/guias/peso.md#cascos-no-chão): correndo ou empurrando, o pesado deixa um buraco do tamanho da pata em
 * cada pisada. A fundura sai do peso sobre a área da pata e do chão; some com o tempo, e mais depressa na chuva. Em metros.
 */
import dados from '../../../dados/cascos.json';
import type { Rgb } from './cor';
import { clamp01 } from './rng';

export type ChaoDoCasco = keyof typeof dados.chao;
/** A pata de quem afunda o chão (`casco`, em corpos.json): largura e comprimento (m), e o peso do animal (kg). */
export interface DadosDoCasco { readonly largo_m: number; readonly longo_m: number; readonly kg: number }
/** O que há sob a pata, de 0 a 1. */
export interface SobOCasco { readonly lama: number; readonly laje: boolean; readonly rocha: number; /** Pedrinha solta. */ readonly solta: number; readonly areia: number; readonly capim: boolean }

/** Uma marca. `id` a escolhe entre os desenhos. */
export interface Casco {
  readonly x: number; readonly y: number; readonly z: number;
  readonly rumo: number;
  /** Quanto o chão sobe por metro, em x e em z. */
  readonly sobe: readonly [number, number];
  readonly largo: number; readonly longo: number;
  readonly fundo: number; readonly borda: number; readonly escuro: number;
  /** Quanto a terra mexida cobre a cor do chão. */
  readonly cobre: number;
  /** A pata arrastou para trás. */
  readonly arrasta: boolean;
  readonly cor: Readonly<Rgb>;
  readonly meiaVidaH: number;
  readonly id: number;
  /** De 1 a 0, conforme se desfaz. */
  forca: number;
}

/** O chão que o casco abre; `null` na pedra e na rocha, que não guardam marca (regra do operador). */
export function chaoDoCasco(s: SobOCasco): ChaoDoCasco | null {
  if (s.laje || s.rocha >= (s.capim ? 0.9 : 0.5)) return null;
  if (s.lama > 0.3) return 'lama';
  if (s.capim) return 'grama';
  return s.solta > 0.25 || s.areia > 0.4 ? 'cascalho' : 'terra';
}

/** A fundura e a borda (m) do casco nesse chão. O peso conta pela raiz: o dobro dele na mesma pata não afunda o dobro. */
export function fundura(c: DadosDoCasco, chao: ChaoDoCasco, empurra: boolean): { fundo: number; borda: number } {
  const k = Math.sqrt(c.kg / (c.largo_m * c.longo_m) / dados.base_kg_m2) * (empurra ? dados.empurra.fundo : 1), d = dados.chao[chao];
  return { fundo: d.fundo_m * k, borda: d.borda_m * k };
}

export class Cascos {
  private readonly vivas: Casco[] = [];
  private proximo = 0;
  /** Sobe a cada marca que entra ou sai, ou que desbotou o bastante para se ver. */
  versao = 0;
  private desbotou = 0;
  constructor(readonly max = dados.max) {}
  /** Da mais velha à mais nova. */
  get lista(): readonly Casco[] { return this.vivas; }

  marcar(c: DadosDoCasco, chao: ChaoDoCasco, empurra: boolean, onde: Pick<Casco, 'x' | 'y' | 'z' | 'rumo' | 'sobe' | 'cor'>): void {
    if (this.vivas.length >= this.max) this.vivas.shift();
    const { escuro, cobre, dura_h } = dados.chao[chao];
    this.vivas.push({ ...onde, ...fundura(c, chao, empurra), escuro, cobre, largo: c.largo_m, longo: c.longo_m * (empurra ? 1 + dados.empurra.arrasta : 1), arrasta: empurra, meiaVidaH: dura_h, id: this.proximo++, forca: 1 });
    this.versao++;
  }

  /** `s`: segundos do calendário; `chuva`: a de agora (0 a 1). */
  passo(s: number, chuva: number): void {
    if (!(s > 0) || !this.vivas.length) return;
    const horas = (s / 3600) * (1 + dados.chuva * clamp01(chuva));
    let n = 0;
    for (const m of this.vivas) {
      m.forca *= 0.5 ** (horas / m.meiaVidaH);
      if (m.forca >= dados.some_abaixo) this.vivas[n++] = m;
    }
    this.desbotou += horas;
    if (n === this.vivas.length && this.desbotou < 0.1) return;
    this.vivas.length = n;
    this.desbotou = 0;
    this.versao++;
  }
}
