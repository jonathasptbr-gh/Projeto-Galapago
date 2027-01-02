/**
 * A POSE de um corpo: quanto cada junta anda, gira e cresce a partir do descanso. As poses são contas da fase (0 a 1), e a
 * fase da marcha é a distância andada: no apoio, o que toca o chão recua tanto quanto o corpo avança.
 */
import { smoothstep } from '../sim/rng';
import { mul, soma, sub, type V3 } from '../sim/v3';
import { GRAU, TAU } from '../sim/vec';

/** As poses que o jogo pede. `pular` vai da saída do chão ao pouso, e `pousar`, do pouso ao repouso: não se repetem. */
export type NomePose = 'parado' | 'andar' | 'correr' | 'pular' | 'pousar' | 'nadar' | 'comer' | 'dormir';
/** Uma respirada de quem dorme (s). */
export const RESPIRA_S = 4.2;

export interface Junta {
  /** Quanto anda (m), nos eixos do pai. */
  readonly d?: V3;
  /** O giro (rad) em x, y e z, na ordem YXZ: x positivo abaixa a frente. */
  readonly g?: V3;
  /** Quanto cresce em cada eixo. */
  readonly e?: V3;
}
export type Pose = Readonly<Record<string, Junta>>;

const ZERO: V3 = [0, 0, 0], UM: V3 = [1, 1, 1];

export const onda = (fase: number, desvio = 0): number => Math.sin((fase + desvio) * TAU);
export const entre = (a: number, b: number, t: number): number => a + (b - a) * t;
const mistura = (a: V3, b: V3, t: number): V3 => soma(a, mul(sub(b, a), t));

/** Da pose `a` à `b`. A junta que só uma tem vem do descanso. */
export function misturarPoses(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const saida: Record<string, Junta> = {};
  for (const n of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const p = a[n] ?? {}, q = b[n] ?? {};
    saida[n] = { d: mistura(p.d ?? ZERO, q.d ?? ZERO, t), g: mistura(p.g ?? ZERO, q.g ?? ZERO, t), e: mistura(p.e ?? UM, q.e ?? UM, t) };
  }
  return saida;
}

/** A pose `p` com mais `quanto` da `q`, que só anda e gira. */
export function somarPose(p: Pose, q: Pose, quanto: number): Pose {
  if (!quanto) return p;
  return { ...p, ...Object.fromEntries(Object.entries(q).map(([n, { d = ZERO, g = ZERO }]): [string, Junta] => [n, { ...p[n], d: soma(p[n]?.d ?? ZERO, mul(d, quanto)), g: soma(p[n]?.g ?? ZERO, mul(g, quanto)) }])) };
}

/** A mesma pose com os giros a um passo do descanso: quem passou de um quarto de volta à frente segue para a frente, em vez de desvirar tudo. */
export function desvirada(p: Pose): Pose {
  return Object.fromEntries(Object.entries(p).map(([n, j]) => [n, j.g ? { ...j, g: [j.g[0] - TAU * Math.ceil(j.g[0] / TAU - 0.25), j.g[1], j.g[2]] as V3 } : j]));
}

/** A pose entre as chaves [instante, pose], macia de uma a outra. */
export function porChaves(chaves: readonly (readonly [number, Pose])[], fase: number): Pose {
  let i = 0;
  while (i + 2 < chaves.length && fase > chaves[i + 1][0]) i++;
  const [t0, a] = chaves[i], [t1, b] = chaves[i + 1];
  return misturarPoses(a, b, smoothstep(t0, t1, fase));
}

/** Os giros de uma cadeia de juntas (da primeira à ponta) a partir do ângulo (graus) de cada uma com o corpo. */
export function cadeia(nomes: readonly string[], graus: readonly number[]): Record<string, Junta> {
  return Object.fromEntries(nomes.map((n, i): [string, Junta] => [n, { g: [(graus[i] - (i > 0 ? graus[i - 1] : 0)) * GRAU, 0, 0] }]));
}

/** Onde o pé está, à frente (`z`) e acima (`y`) do lugar dele: no apoio, recua em linha reta e na velocidade do corpo. */
export function pisada(fase: number, { passada, apoio, alto }: Marcha): { z: number; y: number; noChao: boolean } {
  const f = fase - Math.floor(fase), alcance = passada * apoio;
  if (f < apoio) return { z: alcance / 2 - passada * f, y: 0, noChao: true };
  const u = (f - apoio) / (1 - apoio);
  return { z: -alcance / 2 + alcance * smoothstep(0, 1, u), y: alto * Math.sin(Math.PI * u), noChao: false };
}

/** A marcha: `apoio` é a parte do ciclo no chão, `passada` o que o corpo anda num ciclo e `alto` quanto ele sobe (m do molde). */
export interface Marcha {
  readonly passada: number;
  readonly apoio: number;
  readonly alto: number;
}
