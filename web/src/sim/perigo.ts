/**
 * PERIGO MÍNIMO (E4 do esqueleto, 2026-12-16): um predador que aparece às
 * vezes, a qualquer hora, persegue e morde; uma presa pequena que foge e pode
 * ser comida; o fogo que queima quem está nele. Regra pura (sem DOM, `three`
 * nem `Math.random`): quem chama passa o corpo do lobo e duas consultas do
 * mundo. Posições em coordenada de MUNDO (células = metros), então a troca de
 * janela não mexe aqui. Números em `dados/perigo.json`.
 */

import { Rng } from './rng';

export interface DefsPerigo {
  /** E4b-1: os caçadores (`sim/cacadores.ts`). */
  cacadores?: import('./cacadores').DefsCacadores;
  predador: {
    intervalo_s: [number, number];
    distancia_m: number;
    /** Sem a corrida dela (`JogadorPerigo.corridaMax`): a velocidade fixa (m/s). */
    velocidade: number;
    /**
     * B43 (c): a corrida dele é esta fração da corrida MÁXIMA dela (sprint
     * cheio × fase × traço de velocidade do E5): um pouco mais lento.
     */
    fracao_da_corrida_dela: number;
    /** B43 (teste): PREDADOR PERTO aparece a esta distância (m). */
    perto_teste_m: number;
    raio_mordida_m: number;
    dano_mordida: number;
    intervalo_mordida_s: number;
    desiste_m: number;
    pausa_pulo_s: number;
    /** E2b: o rosnado faz hesitar a até este raio (m), por este tempo (s). */
    raio_rosnado_m?: number;
    pausa_rosnado_s?: number;
    raio_pulo_m: number;
    desiste_escondido_s: number;
    perseguicao_max_s: number;
    velocidade_fuga: number;
    some_m: number;
  };
  presa: {
    intervalo_s: [number, number];
    distancia_m: number;
    velocidade_vagar: number;
    raio_susto_m: number;
    velocidade_fuga: number;
    folego_s: number;
    velocidade_cansada: number;
    cansada_s: number;
    raio_pegar_m: number;
    fome: number;
    vida_s: number;
    some_m: number;
  };
  fogo: { dano_por_s: number };
}

/** O lobo neste quadro, em coordenada de mundo. */
export interface JogadorPerigo {
  x: number;
  z: number;
  /** Na corrida (sprint): não muda a regra, só vai para o registro. */
  correndo: boolean;
  noAr: boolean;
  /** Na água funda (onde não dá pé) ou no subsolo: o predador não alcança. */
  escondido: boolean;
  /**
   * B43 (c): a corrida máxima dela agora (m/s; `corridaMaxima`). Sem ela o
   * predador usa `velocidade` fixa.
   */
  corridaMax?: number;
}

/**
 * B43 (c): a corrida máxima dela (m/s): o trote (`mover.velocidade`, px/s) ×
 * o fator da fase e do traço de velocidade (E5) × o sprint cheio, em metros.
 * O cansaço do trecho (sede zerada) não entra: fraca, ela fica para trás.
 */
export function corridaMaxima(trotePx: number, fatorFase: number, sprintFator: number, pxPorM: number): number {
  return (trotePx * fatorFase * Math.max(1, sprintFator)) / pxPorM;
}

/**
 * B43 (c): a velocidade do predador na perseguição: `fracao_da_corrida_dela`
 * × a corrida máxima dela — um pouco mais lento, em qualquer fase e traço.
 * Ele só a alcança desprevenida (parada, andando, trotando) ou quando ela
 * para de correr no máximo.
 */
export function velocidadeDoPredador(d: DefsPerigo['predador'], corridaMax: number | undefined): number {
  return corridaMax !== undefined && corridaMax > 0 ? d.fracao_da_corrida_dela * corridaMax : d.velocidade;
}

export interface ConsultasPerigo {
  /** Chão seco onde uma criatura pode pisar (fora da água funda). */
  livre(x: number, z: number): boolean;
  /** Célula queimando agora. */
  queimando(x: number, z: number): boolean;
}

export type CausaDano = 'predador' | 'fogo';

export interface Bicho {
  x: number;
  z: number;
  /** Para onde olha (rad, no plano x-z: `atan2(dz, dx)`). */
  rumo: number;
  /** Tempo restante no estado (pausa, fôlego, cansaço). */
  t: number;
}

export interface Predador extends Bicho {
  estado: 'perseguindo' | 'pausado' | 'indo';
  /** Já chegou a menos de `desiste_m`: daí em diante, abrir distância o faz desistir. */
  perto: boolean;
  perseguido: number;
  escondidoT: number;
  mordidaT: number;
  /** E2b: empurrão do esbarrão (tiro ou bote) a aplicar no próximo passo (m). */
  empurrao?: { x: number; z: number };
}

export interface Presa extends Bicho {
  estado: 'vagando' | 'fugindo' | 'cansada';
  idade: number;
  /** Troca de rumo do vagar. */
  vagarT: number;
}

export interface ResultadoPerigo {
  /** Vida a tirar neste quadro (0..1). */
  dano: number;
  causa: CausaDano | null;
  /** Fome a repor neste quadro (0..1). */
  fome: number;
  eventos: string[];
}

const vazio = (): ResultadoPerigo => ({ dano: 0, causa: null, fome: 0, eventos: [] });

/** Desvios tentados quando o caminho reto está fechado (água funda, rocha). */
const DESVIOS = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];

/** Anda `passo` m na direção (dx, dz), contornando o que não é livre. */
function mover(b: Bicho, dx: number, dz: number, passo: number, q: ConsultasPerigo): boolean {
  if (!(passo > 0)) return false;
  const base = Math.atan2(dz, dx);
  for (const d of DESVIOS) {
    const a = base + d;
    const nx = b.x + Math.cos(a) * passo;
    const nz = b.z + Math.sin(a) * passo;
    if (q.livre(nx, nz)) {
      b.x = nx;
      b.z = nz;
      b.rumo = a;
      return true;
    }
  }
  return false;
}

export class Perigo {
  predador: Predador | null = null;
  presa: Presa | null = null;
  /** Segundos (× relógio de teste) até o próximo aparecer. */
  proxPredador: number;
  proxPresa: number;
  /** B43 (teste): o próximo predador aparece a esta distância (m) no próximo passo. */
  pertoPedido = 0;
  /** E4b-1: com os CAÇADORES novos, o predador genérico não aparece mais (fica para o teste ANTIGO). */
  semPredador = false;
  private readonly rng: Rng;

  constructor(private readonly defs: DefsPerigo, semente: number) {
    this.rng = new Rng((semente ^ 0x5e4f1a) >>> 0);
    this.proxPredador = this.rng.range(...defs.predador.intervalo_s);
    this.proxPresa = this.rng.range(...defs.presa.intervalo_s);
  }

  /** Avança `dt` segundos reais; `relogio` (RELÓGIO DE TESTE) só acelera o aparecer. */
  passo(dt: number, relogio: number, j: JogadorPerigo, q: ConsultasPerigo): ResultadoPerigo {
    const r = vazio();
    if (!(dt > 0)) return r;
    this.aparecer(dt * Math.max(1, relogio), j, q, r);
    this.passoPredador(dt, j, q, r);
    this.passoPresa(dt, j, q, r);
    if (q.queimando(j.x, j.z)) {
      r.dano += this.defs.fogo.dano_por_s * dt;
      r.causa ??= 'fogo';
    }
    return r;
  }

  /**
   * E2b — ESBARRÃO no bicho (o tiro e o bote acertam): o predador é empurrado
   * `metros` na direção (dx, dz) e perde o rastro por `pausa_pulo_s`, como no
   * pulo perto (o dano é do E4b); a presa é pega (o bote em cima dela a come).
   * Devolve o que aconteceu ('' = nada).
   */
  esbarrao(quem: 'predador' | 'presa', dx: number, dz: number, metros: number): string {
    if (quem === 'predador' && this.predador) {
      const p = this.predador;
      const l = Math.hypot(dx, dz);
      if (l > 1e-6) p.empurrao = { x: (dx / l) * metros, z: (dz / l) * metros };
      if (p.estado === 'perseguindo') {
        p.estado = 'pausado';
        p.t = this.defs.predador.pausa_pulo_s;
      }
      return 'predador:esbarrado';
    }
    if (quem === 'presa' && this.presa) {
      this.presa = null;
      return 'presa:pega';
    }
    return '';
  }

  /**
   * E2b — ROSNADO (o tiro sem elemento): intimidação mínima. O predador que
   * persegue a até `raio_rosnado_m` da criatura hesita (para) por
   * `pausa_rosnado_s`; a intimidação completa é do E4b.
   */
  rosnado(jx: number, jz: number): string {
    const p = this.predador;
    const d = this.defs.predador;
    if (!p || p.estado !== 'perseguindo') return '';
    if (Math.hypot(p.x - jx, p.z - jz) > (d.raio_rosnado_m ?? 6)) return '';
    p.estado = 'pausado';
    p.t = d.pausa_rosnado_s ?? 1.5;
    return 'predador:hesitou';
  }

  /** B43 (teste): troca o predador por um novo a `perto_teste_m` dela, no próximo passo. */
  predadorPerto(): void {
    this.predador = null;
    this.pertoPedido = this.defs.predador.perto_teste_m;
  }

  /** Some com tudo (opção desligada, morte). Os relógios de aparecer continuam onde estavam. */
  limpar(): void {
    this.predador = null;
    this.presa = null;
  }

  /** Para o registro. */
  estado(): Record<string, unknown> {
    const p = this.predador, s = this.presa;
    const r1 = (v: number) => Number(v.toFixed(1));
    return {
      predador: p ? { estado: p.estado, x: r1(p.x), z: r1(p.z) } : null,
      presa: s ? { estado: s.estado, x: r1(s.x), z: r1(s.z) } : null,
      proxPredador: r1(this.proxPredador),
      proxPresa: r1(this.proxPresa),
    };
  }

  /** Um ponto livre a `dist` m do lobo, em direção sorteada (até 8 tentativas). */
  private pontoEmVolta(j: JogadorPerigo, dist: number, q: ConsultasPerigo): { x: number; z: number; a: number } | null {
    const a0 = this.rng.range(0, Math.PI * 2);
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k * Math.PI) / 4;
      const x = j.x + Math.cos(a) * dist;
      const z = j.z + Math.sin(a) * dist;
      if (q.livre(x, z)) return { x, z, a };
    }
    return null;
  }

  private aparecer(dtRel: number, j: JogadorPerigo, q: ConsultasPerigo, r: ResultadoPerigo): void {
    const dp = this.defs.predador, ds = this.defs.presa;
    if (this.semPredador) this.predador = null;
    else if (!this.predador) {
      this.proxPredador -= dtRel;
      if (this.proxPredador <= 0 || this.pertoPedido > 0) {
        const p = this.pontoEmVolta(j, this.pertoPedido > 0 ? this.pertoPedido : dp.distancia_m, q);
        this.pertoPedido = 0;
        if (p) {
          this.predador = {
            x: p.x, z: p.z, rumo: p.a + Math.PI, t: 0,
            estado: 'perseguindo', perto: false, perseguido: 0, escondidoT: 0, mordidaT: 0,
          };
          this.proxPredador = this.rng.range(...dp.intervalo_s);
          r.eventos.push('predador:apareceu');
        } else this.proxPredador = 2;
      }
    }
    if (!this.presa) {
      this.proxPresa -= dtRel;
      if (this.proxPresa <= 0) {
        const p = this.pontoEmVolta(j, ds.distancia_m, q);
        if (p) {
          this.presa = { x: p.x, z: p.z, rumo: this.rng.range(0, Math.PI * 2), t: 0, estado: 'vagando', idade: 0, vagarT: 0 };
          this.proxPresa = this.rng.range(...ds.intervalo_s);
          r.eventos.push('presa:apareceu');
        } else this.proxPresa = 2;
      }
    }
  }

  private passoPredador(dt: number, j: JogadorPerigo, q: ConsultasPerigo, r: ResultadoPerigo): void {
    const p = this.predador;
    if (!p) return;
    const d = this.defs.predador;
    if (p.empurrao) {
      const e = p.empurrao;
      p.empurrao = undefined;
      const l = Math.hypot(e.x, e.z);
      if (l > 1e-6) mover(p, e.x, e.z, l, q);
    }
    const dx = j.x - p.x, dz = j.z - p.z;
    const dist = Math.hypot(dx, dz);
    const desistir = (motivo: string): void => {
      p.estado = 'indo';
      r.eventos.push(`predador:desistiu:${motivo}`);
    };
    if (p.estado === 'indo') {
      if (dist > d.some_m) {
        this.predador = null;
        return;
      }
      mover(p, -dx, -dz, d.velocidade_fuga * dt, q);
      return;
    }
    p.perseguido += dt;
    p.mordidaT = Math.max(0, p.mordidaT - dt);
    if (q.queimando(p.x, p.z)) return desistir('fogo');
    if (p.perseguido > d.perseguicao_max_s) return desistir('cansou');
    if (dist < d.desiste_m) p.perto = true;
    else if (p.perto) return desistir('longe');
    if (j.escondido) {
      p.escondidoT += dt;
      if (p.escondidoT > d.desiste_escondido_s) return desistir('agua');
    } else p.escondidoT = 0;
    // O pulo perto: perde o rastro (e no ar não se morde).
    if (j.noAr && dist < d.raio_pulo_m && p.estado === 'perseguindo') {
      p.estado = 'pausado';
      p.t = d.pausa_pulo_s;
      r.eventos.push('predador:perdeu');
    }
    if (p.estado === 'pausado') {
      p.t -= dt;
      if (p.t <= 0) p.estado = 'perseguindo';
      return;
    }
    // Persegue até a boca encostar (não atravessa o lobo).
    // B43 (c): um pouco mais lento que a corrida máxima dela.
    const passo = Math.min(velocidadeDoPredador(d, j.corridaMax) * dt, Math.max(0, dist - d.raio_mordida_m * 0.7));
    if (passo > 0) mover(p, dx, dz, passo, q);
    else p.rumo = Math.atan2(dz, dx);
    const dist2 = Math.hypot(j.x - p.x, j.z - p.z);
    if (dist2 <= d.raio_mordida_m && !j.noAr && !j.escondido && p.mordidaT <= 0) {
      p.mordidaT = d.intervalo_mordida_s;
      r.dano += d.dano_mordida;
      r.causa = 'predador';
      r.eventos.push('predador:mordeu');
    }
  }

  private passoPresa(dt: number, j: JogadorPerigo, q: ConsultasPerigo, r: ResultadoPerigo): void {
    const s = this.presa;
    if (!s) return;
    const d = this.defs.presa;
    s.idade += dt;
    const dx = s.x - j.x, dz = s.z - j.z;
    const dist = Math.hypot(dx, dz);
    if (s.idade > d.vida_s || dist > d.some_m) {
      this.presa = null;
      return;
    }
    if (q.queimando(s.x, s.z)) {
      this.presa = null;
      r.eventos.push('presa:queimou');
      return;
    }
    if (dist <= d.raio_pegar_m) {
      this.presa = null;
      r.fome += d.fome;
      r.eventos.push('presa:comida');
      return;
    }
    const perto = dist < d.raio_susto_m;
    if (s.estado === 'vagando') {
      if (perto) {
        s.estado = 'fugindo';
        s.t = d.folego_s;
      } else {
        s.vagarT -= dt;
        if (s.vagarT <= 0) {
          s.vagarT = this.rng.range(1.5, 3.5);
          s.rumo = this.rng.range(0, Math.PI * 2);
        }
        if (!mover(s, Math.cos(s.rumo), Math.sin(s.rumo), d.velocidade_vagar * dt, q)) s.vagarT = 0;
        return;
      }
    }
    s.t -= dt;
    if (s.t <= 0) {
      if (s.estado === 'fugindo') {
        s.estado = 'cansada';
        s.t = d.cansada_s;
      } else if (perto) {
        s.estado = 'fugindo';
        s.t = d.folego_s;
      } else {
        s.estado = 'vagando';
        s.vagarT = 0;
        return;
      }
    }
    const v = s.estado === 'fugindo' ? d.velocidade_fuga : d.velocidade_cansada;
    mover(s, dx, dz, v * dt, q);
  }
}

/**
 * O passo do quadro com a opção SOBREVIVÊNCIA: desligada (ou morto), nada
 * aparece, nada morde e o que havia some.
 */
export function passoDoPerigo(
  ligada: boolean, perigo: Perigo, dt: number, relogio: number, j: JogadorPerigo, q: ConsultasPerigo,
): ResultadoPerigo {
  if (!ligada) {
    perigo.limpar();
    return vazio();
  }
  return perigo.passo(dt, relogio, j, q);
}
