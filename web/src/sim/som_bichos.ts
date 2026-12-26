/**
 * SM3 — A VOZ DOS BICHOS, a parte pura: cada som sai de UM bicho que existe,
 * do lugar onde ele está agora, e o acompanha enquanto soa.
 *
 * - **Número:** cada bicho canta uma frase e faz a pausa dele; muitos se ouvem
 *   como vários, até `vozes_max` ao mesmo tempo, e o conjunto não passa de `soma_max`.
 * - **Distância:** o volume cai do bicho até a criatura e some antes do fim da lista.
 * - **Silêncio:** quem se esconde, foge, se abriga ou some cala no meio da frase.
 */
import { ganhoPorDistancia, type Distancia, type MixAmbiente } from './som';
import { clamp01 } from './rng';
import { alturaNoVoo, type VooAve } from './microfauna';

export interface BichoQueSoa {
  esp: string;
  x: number;
  z: number;
  estado: string;
  alfa: number;
  /** O sorteio fixo dele (0..1): o timbre e o tom, sempre os mesmos. */
  fase?: number;
  /** O voo em curso e, pousado no alto, a altura do poleiro (u, mundo). */
  trajeto?: VooAve | null;
  poleiroY?: number | null;
}

/** Quem canta, e o som de cada um em `dados/audio.json`, `ambiente`. */
const VOZ_DE = { passaro: 'passaros', insetos: 'insetos', cigarra: 'cigarra', sapo: 'sapos' } as const;
export type TipoVoz = (typeof VOZ_DE)[keyof typeof VOZ_DE];

export interface DefVoz {
  volume: number;
  cortes: readonly number[];
  /** A duração (s) de todo corte, ou a de cada um. */
  golpe?: number;
  golpes?: readonly number[];
  /** Os cortes de cada timbre: um bicho só usa os do dele. Sem isto, todos. */
  timbres?: readonly (readonly number[])[];
  /** A pausa (s) entre duas frases do mesmo bicho. */
  pausa_s: readonly number[];
  vozes_max: number;
}

export interface DefsBichos {
  distancia: Distancia;
  /** A soma das vozes (em potência), em vezes a de um bicho ao lado. */
  soma_max: number;
  /** A cigarra canta de dia a esta fração da noite. */
  cigarra_dia: number;
}

/** Uma frase no ar: quem canta, o que, e de onde e quanto agora. */
export interface VozDeBicho {
  readonly tipo: TipoVoz;
  readonly bicho: BichoQueSoa;
  readonly corte: number;
  readonly taxa: number;
  x: number;
  y: number;
  z: number;
  volume: number;
  restaS: number;
  /** `calou`: parou antes do fim da frase. */
  estado: 'soa' | 'acabou' | 'calou';
}

/** Abaixo disto (0..1) a frase nem começa. */
const INAUDIVEL = 0.05;
/** Sem lugar entre as vozes, o bicho espera isto (s) mais um sorteio do mesmo tamanho. */
const ESPERA_S = 1;
/** Quanto o tom muda de um bicho a outro, para cada lado. */
const TOM = 0.06;

export class VozesDosBichos {
  /** As frases no ar; o que saiu da lista tem o motivo no `estado`. */
  readonly vozes: VozDeBicho[] = [];
  private readonly quem = new WeakMap<BichoQueSoa, { faltaS: number; visto: number; voz: VozDeBicho | null }>();
  private readonly mix: Record<TipoVoz, number> = { passaros: 0, insetos: 0, cigarra: 0, sapos: 0 };
  private n = 0;

  constructor(private readonly d: Readonly<DefsBichos>, private readonly defs: Readonly<Record<TipoVoz, DefVoz>>) {}

  /** `ela`: a criatura. `chaoEm`: a altura do chão (só lida por quem canta). `escuro`: o ambiente deste clima à noite (a cigarra de dia sai dele). */
  quadro(
    dt: number, ela: { x: number; y: number; z: number }, chaoEm: (x: number, z: number) => number, bichos: Iterable<BichoQueSoa>,
    agora: Readonly<MixAmbiente>, escuro: Readonly<MixAmbiente>, sorteio: () => number,
  ): void {
    const n = ++this.n, { mix } = this;
    mix.passaros = agora.passaros;
    mix.insetos = agora.insetos;
    mix.cigarra = agora.insetos + (escuro.insetos - agora.insetos) * this.d.cigarra_dia;
    mix.sapos = agora.sapos;
    for (const b of bichos) {
      const tipo = (VOZ_DE as Record<string, TipoVoz | undefined>)[b.esp];
      if (!tipo) continue;
      const def = this.defs[tipo], [menor, maior] = def.pausa_s;
      let q = this.quem.get(b);
      // Quem chega à lista entra num ponto qualquer da pausa: o bando não começa junto.
      if (!q) this.quem.set(b, q = { faltaS: sorteio() * maior, visto: n, voz: null });
      q.visto = n;
      if (q.voz) continue;
      if (b.estado !== 'livre' || b.alfa < 0.5) {
        // O que volta do susto não canta na hora.
        q.faltaS = Math.max(q.faltaS, menor);
        continue;
      }
      q.faltaS -= dt;
      if (q.faltaS > 0) continue;
      const y = alturaDe(b, chaoEm);
      if (this.ganho(b, y, ela) * mix[tipo] < INAUDIVEL || this.soando(tipo) >= def.vozes_max) {
        q.faltaS = ESPERA_S * (1 + sorteio());
        continue;
      }
      const fase = clamp01(b.fase ?? 0), T = def.timbres;
      const cortes = T ? T[Math.min(T.length - 1, Math.floor(fase * T.length))] : null;
      const k = Math.floor(sorteio() * (cortes ?? def.cortes).length), corte = cortes ? cortes[k] : k;
      const taxa = 1 + TOM * (2 * ((fase * 97) % 1) - 1);
      q.voz = { tipo, bicho: b, corte, taxa, x: b.x, y, z: b.z, volume: 0, restaS: (def.golpes?.[corte] ?? def.golpe ?? 1) / taxa, estado: 'soa' };
      this.vozes.push(q.voz);
    }
    let soma = 0;
    for (let i = this.vozes.length - 1; i >= 0; i--) {
      const v = this.vozes[i], b = v.bicho, q = this.quem.get(b)!;
      const y = alturaDe(b, chaoEm), g = this.ganho(b, y, ela) * mix[v.tipo] * clamp01(b.alfa);
      if (v.volume > 0) v.restaS -= dt;
      if (q.visto !== n || b.estado !== 'livre' || !(g > 0)) v.estado = 'calou';
      else if (v.restaS <= 0) v.estado = 'acabou';
      if (v.estado !== 'soa') {
        const [menor, maior] = this.defs[v.tipo].pausa_s;
        q.voz = null;
        q.faltaS = menor + (maior - menor) * sorteio();
        this.vozes.splice(i, 1);
        continue;
      }
      v.x = b.x;
      v.y = y;
      v.z = b.z;
      v.volume = this.defs[v.tipo].volume * g;
      soma += g * g;
    }
    const cabe = this.d.soma_max / Math.sqrt(soma);
    if (cabe < 1) for (const v of this.vozes) v.volume *= cabe;
  }

  /** Todas calam já (teleporte, som desligado, teste dos sons). */
  calar(): void {
    for (const v of this.vozes) {
      v.estado = 'calou';
      const q = this.quem.get(v.bicho)!;
      q.voz = null;
      q.faltaS = this.defs[v.tipo].pausa_s[0];
    }
    this.vozes.length = 0;
  }

  private soando(tipo: TipoVoz): number {
    let n = 0;
    for (const v of this.vozes) if (v.tipo === tipo) n++;
    return n;
  }

  private ganho(b: Readonly<BichoQueSoa>, y: number, ela: { x: number; y: number; z: number }): number {
    return ganhoPorDistancia(Math.hypot(b.x - ela.x, y - ela.y, b.z - ela.z), this.d.distancia);
  }
}

/** A altura (u, mundo) do bicho: no voo, no poleiro ou no chão. */
const alturaDe = (b: Readonly<BichoQueSoa>, chaoEm: (x: number, z: number) => number): number =>
  b.trajeto ? alturaNoVoo(b.trajeto, chaoEm(b.x, b.z)) : b.poleiroY ?? chaoEm(b.x, b.z);
