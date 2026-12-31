/**
 * ESTE CORPO ESTÁ SENDO QUEIMADO? — LÓGICA PURA, a única conta de quem o fogo fere (operador: todos, menos quem está com o
 * elemento fogo). Vale para os bichos de hoje; a jogadora perde vida por ela quando houver vida (E6g). Números em
 * `dados/fogo.json` (`fere`).
 */
import { numerosDe } from './cfg';

/** Em metros de mundo. */
export interface CorpoNoFogo {
  readonly x: number;
  readonly z: number;
  /** Altura dos pés acima do chão (0 se faltar): a chama não alcança quem está no alto. */
  readonly alto?: number;
  /** O elemento que ele carrega: com `'fogo'`, nada o queima. */
  readonly elemento?: string | null;
}

/** Reserva do JSON (mesmos valores). */
export const PADRAO_FERE = {
  /** A altura da chama; o raio e o tempo em que o impacto do tiro ainda queima. */
  fere: { alto_m: 1, impacto_m: 2, impacto_s: 4 },
};

export class Queimadura {
  private readonly cfg: Readonly<(typeof PADRAO_FERE)['fere']>;
  private readonly impactos: { readonly x: number; readonly z: number; s: number }[] = [];

  constructor(cfg: unknown = {}) {
    this.cfg = numerosDe(cfg, PADRAO_FERE).fere;
  }

  /** O tiro bateu aqui. */
  impacto(x: number, z: number): void {
    this.impactos.push({ x, z, s: this.cfg.impacto_s });
  }

  passo(dt: number): void {
    const F = this.impactos;
    for (let i = F.length - 1; i >= 0; i--) if ((F[i].s -= dt) <= 0) F.splice(i, 1);
  }

  /** `queimando`: há chama no ponto? */
  fere({ x, z, alto = 0, elemento }: CorpoNoFogo, queimando: (x: number, z: number) => boolean): boolean {
    const { alto_m, impacto_m } = this.cfg;
    if (elemento === 'fogo' || alto > alto_m) return false;
    for (const f of this.impactos) if (Math.hypot(x - f.x, z - f.z) < impacto_m) return true;
    return queimando(x, z);
  }
}
