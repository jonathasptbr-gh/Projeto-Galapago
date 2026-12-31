/**
 * A POSE de um corpo: quanto cada junta anda, gira e cresce a partir do descanso, e onde cada pé pousa. As poses são
 * contas da fase (0 a 1), e a fase da marcha é a distância andada: o pé no apoio recua tanto quanto o corpo avança.
 */
import type { V3 } from '../sim/v3';

/** As poses que o jogo pede. Quem voa tem também `voar`; `golpe` é o gesto principal do animal. */
export type NomePose = 'parado' | 'andar' | 'correr' | 'abaixado' | 'golpe' | 'voar';

export interface Junta {
  /** Quanto anda (m), nos eixos do pai. */
  readonly d?: V3;
  /** O giro (rad) em x, y e z, na ordem YXZ: x positivo abaixa a frente. */
  readonly g?: V3;
  /** Quanto cresce em cada eixo. */
  readonly e?: V3;
}

export interface Pe {
  /** Onde ele pousa, no espaço do corpo (m). */
  readonly em: V3;
  /** A ponta do pé: positivo abaixa (rad). */
  readonly giro?: number;
}

export interface Pose {
  readonly juntas: Readonly<Record<string, Junta>>;
  readonly pes?: Readonly<Record<string, Pe>>;
}

export const TAU = Math.PI * 2;
const ZERO: V3 = [0, 0, 0], UM: V3 = [1, 1, 1];

export const onda = (fase: number, desvio = 0): number => Math.sin((fase + desvio) * TAU);
/** De 0 a 1 entre `a` e `b`, macio nas duas pontas. */
export const sobe = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mistura = (a: number, b: number, t: number): number => a + (b - a) * t;
const misturaV = (a: V3, b: V3, t: number): V3 => [mistura(a[0], b[0], t), mistura(a[1], b[1], t), mistura(a[2], b[2], t)];

/** Da pose `a` à `b`. A junta ou o pé que só uma tem vem do descanso, ou de onde está. */
export function misturarPoses(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const juntas: Record<string, Junta> = {};
  for (const n of new Set([...Object.keys(a.juntas), ...Object.keys(b.juntas)])) {
    const p = a.juntas[n] ?? {}, q = b.juntas[n] ?? {};
    juntas[n] = { d: misturaV(p.d ?? ZERO, q.d ?? ZERO, t), g: misturaV(p.g ?? ZERO, q.g ?? ZERO, t), e: misturaV(p.e ?? UM, q.e ?? UM, t) };
  }
  const pes: Record<string, Pe> = {};
  for (const n of new Set([...Object.keys(a.pes ?? {}), ...Object.keys(b.pes ?? {})])) {
    const p = a.pes?.[n] ?? b.pes![n], q = b.pes?.[n] ?? p;
    pes[n] = { em: misturaV(p.em, q.em, t), giro: mistura(p.giro ?? 0, q.giro ?? 0, t) };
  }
  return { juntas, pes };
}

/** A pose entre as chaves [instante, pose], macia de uma a outra. */
export function porChaves(chaves: readonly (readonly [number, Pose])[], fase: number): Pose {
  let i = 0;
  while (i + 2 < chaves.length && fase > chaves[i + 1][0]) i++;
  const [t0, a] = chaves[i], [t1, b] = chaves[i + 1];
  return misturarPoses(a, b, sobe(t0, t1, fase));
}

/** Os giros de uma cadeia de juntas (de `nomes[0]` à ponta) a partir do ângulo (graus) de cada uma com o corpo. */
export function cadeia(nomes: readonly string[], graus: readonly number[]): Record<string, Junta> {
  return Object.fromEntries(nomes.map((n, i): [string, Junta] => [n, { g: [((graus[i] - (i > 0 ? graus[i - 1] : 0)) * Math.PI) / 180, 0, 0] }]));
}

/** A marcha de um pé: `apoio` é a parte do ciclo no chão, `passada` o que o corpo anda num ciclo (m). */
export interface Marcha {
  readonly passada: number;
  readonly apoio: number;
  /** Quanto o pé sobe no ar (m). */
  readonly alto: number;
}

/** Onde o pé está, à frente (`z`) e acima (`y`) do lugar dele: no apoio, recua em linha reta e na velocidade do corpo. */
export function pisada(fase: number, { passada, apoio, alto }: Marcha): { z: number; y: number; noChao: boolean } {
  const f = fase - Math.floor(fase), alcance = passada * apoio;
  if (f < apoio) return { z: alcance / 2 - passada * f, y: 0, noChao: true };
  const u = (f - apoio) / (1 - apoio);
  return { z: -alcance / 2 + alcance * sobe(0, 1, u), y: alto * Math.sin(Math.PI * u), noChao: false };
}
