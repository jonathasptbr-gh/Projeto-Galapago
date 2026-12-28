/**
 * PERIGO MÍNIMO (E4 do esqueleto, 2026-12-16): uma presa pequena que foge e
 * pode ser comida e o fogo que queima quem está nele (quem caça são os
 * caçadores do E4b, `sim/cacadores.ts`). Regra pura (sem DOM, `three` nem
 * `Math.random`): quem chama passa o corpo do lobo e duas consultas do
 * mundo. Posições em coordenada de MUNDO (células = metros), então a troca de
 * janela não mexe aqui. Números em `dados/perigo.json`.
 */

import { difAngulo } from './angulos';
import { Rng } from './rng';

export interface DefsPerigo {
  /** E4b-1: os caçadores (`sim/cacadores.ts`). */
  cacadores?: import('./cacadores').DefsCacadores;
  /** A corrida e o rosnado do carnívoro dos caçadores (`velocidadeDoPredador`). */
  predador: {
    /** Sem a corrida dela (`JogadorPerigo.corridaMax`): a velocidade fixa (m/s). */
    velocidade: number;
    /**
     * B43 (c): a corrida dele é esta fração da corrida MÁXIMA dela (sprint
     * cheio × fase × traço de velocidade do E5): um pouco mais lento.
     */
    fracao_da_corrida_dela: number;
    /** E2b: o rosnado faz hesitar a até este raio (m), por este tempo (s). */
    raio_rosnado_m?: number;
    pausa_rosnado_s?: number;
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
  /** Na água funda (onde não dá pé): os caçadores não alcançam. */
  escondido: boolean;
  /**
   * B43 (c): a corrida máxima dela agora (m/s; `corridaMaxima`). Sem ela o
   * carnívoro usa `velocidade` fixa.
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
 * B43 (c): a velocidade do carnívoro na perseguição: `fracao_da_corrida_dela`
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
  /** MA4: parede íngreme: `livre` já a recusa; quem ficou em cima de uma sai descendo. */
  parede?(x: number, z: number): boolean;
  /** Altura do chão onde o corpo pisa (u). */
  altura?(x: number, z: number): number;
  /** Quanto da marcha sobra na encosta do ponto (`Mundo.fatorInclinacao`): a dela vale para os bichos. */
  encosta?(x: number, z: number): number;
  /** Célula queimando agora. */
  queimando(x: number, z: number): boolean;
  /** A célula em chamas a fere (a habilidade FOGO a deixa imune; os bichos, não). */
  chamasAFerem(x: number, z: number): boolean;
}

/** O perigo só fere pelo fogo (o dano dos caçadores vem de `sim/cacadores.ts`). */
export type CausaDano = 'fogo';

/** `rumo`: para onde olha (rad, no plano x-z: `atan2(dz, dx)`). */
export interface Bicho extends Andante {
  /** Tempo restante no estado (pausa, fôlego, cansaço). */
  t: number;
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

/** Quem anda contornando: `desvio` guarda por que lado (±1) contorna, em que rumo e quanto (m) ainda anda antes de esquecê-lo. */
export interface Andante {
  x: number;
  z: number;
  rumo: number;
  desvio?: { lado: 1 | -1; rumo: number; resta: number };
}

/** Quanto se afasta da reta, de um lado, quando ela está fechada (água funda, rocha), em rad. */
const DESVIOS = [0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4];
/** Até onde (m) olha à frente, até onde precisa estar aberto para endireitar e quanto anda na reta antes de esquecer o lado. */
const OLHA_M = 0.6, ENDIREITA_M = 1.2, ESQUECE_M = 1;

/**
 * Anda `passo` m na direção (dx, dz), contornando o que não é livre (a presa e os caçadores). Olha um pouco à
 * frente e contorna sempre pelo mesmo lado até a reta abrir: escolher de novo a cada quadro o fazia tremer na quina.
 * A encosta o freia; `lancado` (o golpe, o empurrão), não.
 */
export function moverContornando(b: Andante, dx: number, dz: number, passo: number, q: Pick<ConsultasPerigo, 'livre' | 'parede' | 'altura' | 'encosta'>, lancado = false): boolean {
  if (!lancado) passo *= q.encosta?.(b.x, b.z) ?? 1;
  const dist = Math.hypot(dx, dz);
  if (!(passo > 0) || dist < 1e-9) return false;
  const base = Math.atan2(dz, dx);
  const olha = Math.min(OLHA_M, dist);
  const naParede = q.parede?.(b.x, b.z) ? q.altura?.(b.x, b.z) ?? 0 : null;
  const livre = (a: number, r: number): boolean => {
    const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
    return q.livre(x, z) || (naParede !== null && q.parede!(x, z) && (q.altura?.(x, z) ?? 0) <= naParede + 1e-6);
  };
  const folgado = (a: number, ate = olha): boolean => {
    if (!livre(a, passo)) return false;
    for (let r = 0.3; r < ate + 0.3; r += 0.3) if (!livre(a, Math.min(r, ate))) return false;
    return true;
  };
  const lado = b.desvio?.lado;
  const angulos = lado
    ? [0, ...DESVIOS.map((d) => d * lado), ...DESVIOS.map((d) => -d * lado)]
    : [0, ...DESVIOS.flatMap((d) => [d, -d])];
  // Sem nenhum rumo com folga à frente, serve o que dá o passo.
  let d = angulos.find((v) => folgado(base + v)) ?? angulos.find((v) => livre(base + v, passo));
  if (d === undefined) return false;
  if (b.desvio && lado) {
    // Rente à quina a abertura vai e volta: segue no rumo em que está até haver folga de verdade para endireitar.
    const atual = difAngulo(b.desvio.rumo, base);
    const melhora = d * lado >= 0 && Math.abs(d) < Math.abs(atual) && folgado(base + d, Math.min(ENDIREITA_M, dist));
    if (atual * lado > 0 && !melhora && atual * lado <= DESVIOS[DESVIOS.length - 1] && folgado(base + atual)) d = atual;
  }
  b.rumo = base + d;
  if (d !== 0) b.desvio = { lado: d > 0 ? 1 : -1, rumo: b.rumo, resta: ESQUECE_M };
  else if (b.desvio) {
    b.desvio.rumo = b.rumo;
    if ((b.desvio.resta -= passo) <= 0) b.desvio = undefined;
  }
  b.x += Math.cos(b.rumo) * passo;
  b.z += Math.sin(b.rumo) * passo;
  return true;
}

export class Perigo {
  presa: Presa | null = null;
  /** Segundos (× relógio de teste) até a próxima presa aparecer. */
  proxPresa: number;
  private readonly rng: Rng;

  constructor(private readonly defs: DefsPerigo, semente: number) {
    this.rng = new Rng((semente ^ 0x5e4f1a) >>> 0);
    // O 1º sorteio era o relógio do predador genérico do E4 (que saiu):
    // descartado, para a presa nascer igual por semente.
    this.rng.next();
    this.proxPresa = this.rng.range(...defs.presa.intervalo_s);
  }

  /** Avança `dt` segundos reais; `relogio` (RELÓGIO DE TESTE) só acelera o aparecer. */
  passo(dt: number, relogio: number, j: JogadorPerigo, q: ConsultasPerigo): ResultadoPerigo {
    const r = vazio();
    if (!(dt > 0)) return r;
    this.aparecer(dt * Math.max(1, relogio), j, q, r);
    this.passoPresa(dt, j, q, r);
    if (q.chamasAFerem(j.x, j.z)) {
      r.dano += this.defs.fogo.dano_por_s * dt;
      r.causa ??= 'fogo';
    }
    return r;
  }

  /**
   * E2b — o bote acerta a presa: ela é pega (o bote em cima dela a come).
   * Devolve o que aconteceu ('' = nada).
   */
  pegarPresa(): string {
    if (this.presa) {
      this.presa = null;
      return 'presa:pega';
    }
    return '';
  }

  /** Some com tudo (opção desligada, morte). O relógio de aparecer continua onde estava. */
  limpar(): void {
    this.presa = null;
  }

  /** Para o registro. */
  estado(): Record<string, unknown> {
    const s = this.presa;
    const r1 = (v: number) => Number(v.toFixed(1));
    return {
      presa: s ? { estado: s.estado, x: r1(s.x), z: r1(s.z) } : null,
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
    const ds = this.defs.presa;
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
        if (!moverContornando(s, Math.cos(s.rumo), Math.sin(s.rumo), d.velocidade_vagar * dt, q)) s.vagarT = 0;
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
    moverContornando(s, dx, dz, v * dt, q);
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
