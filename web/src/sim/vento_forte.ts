/**
 * VENTO FORTE EM ONDAS (V3 parte 4, operador, 2026-12-14) — LÓGICA PURA.
 *
 * No vento forte (força de fundo acima de `FORTE_FAIXA`, frente, tempestade,
 * ventania) o campo inteiro balançava em uníssono. O operador: "pode fazer o
 * campo todo balançar, mas não de forma sincronizada; deve haver camadas,
 * ondas e variações, mesmo que haja coerência entre eles".
 *
 * - **Camadas** (`CAMADAS_FORTE`): três ondas que CORREM no rumo do vento,
 *   cada uma com o seu comprimento e a sua velocidade (uma longa e rápida,
 *   uma média, uma curta e lenta), com um desvio pequeno de rumo — todas a
 *   favor do vento (coerência), nunca em fase no campo todo.
 * - **Variação**: uma modulação lenta ao longo da frente (atravessando o
 *   vento) dá faixas mais e menos fortes que mudam devagar.
 * - **Pela altura** (lei do V2c, `sim/resposta_altura`): a planta só
 *   acompanha a onda que o período dela deixa — `g = 1 / (1 + (T(h)/P)⁴)`,
 *   com `P` o período da onda no ponto. A grama (T ~0,6 s) segue as três; o
 *   alto (T ≥ 1,5 s) quase só a longa: pendular e lento.
 *
 * `ondasDoForte` devolve 0..1 (a média ponderada das ondas no ponto); o
 * `sim/vento_porte` a usa só multiplicada pela parte forte, então no dia
 * limpo (força ≤ 0,8) nada muda. O shader (`GLSL_VENTO_FORTE`) repete a conta
 * com os MESMOS números.
 *
 * - **Fase corrida** (`FasesDoForte`): a posição entra a partir de um ponto
 *   junto do animal, e a fase desse ponto se acumula quadro a quadro. Com a
 *   posição a partir da origem do mundo, o giro lento do rumo multiplicava a
 *   distância: longe, as ondas disparavam e corriam contra o vento.
 */

import { BRISA_PERIODO, BRISA_PERIODO_REF } from './resposta_altura';
import { clamp } from './rng';

export interface CamadaForte {
  /** Comprimento da onda (u). */
  comprimento: number;
  /** Velocidade (u/s) no rumo do vento. */
  velocidade: number;
  /** Desvio do rumo (rad). */
  desvio: number;
  /** Peso na média. */
  peso: number;
  /** Fase inicial (rad). */
  fase: number;
}

export const CAMADAS_FORTE: readonly CamadaForte[] = [
  { comprimento: 20, velocidade: 4.0, desvio: 0, peso: 0.5, fase: 0 },
  { comprimento: 7, velocidade: 3.0, desvio: 0.35, peso: 0.3, fase: 1.7 },
  { comprimento: 2.4, velocidade: 2.0, desvio: -0.5, peso: 0.2, fase: 4.1 },
];
/** A modulação ao longo da frente: número de onda (rad/u) atravessando e no rumo, e ritmo (rad/s). */
export const FORTE_VARIA = { atravessa: 0.23, rumo: 0.07, ritmo: 0.3, fundo: 0.7 } as const;

/** O período (s) de uma planta de altura `h` (o do V2c). */
function periodoDaPlanta(h: number): number {
  const p = BRISA_PERIODO_REF * Math.sqrt(Math.max(0.05, h));
  return clamp(p, BRISA_PERIODO[0], BRISA_PERIODO[1]);
}

/** Quanto uma planta de período `t` acompanha uma onda de período `p` (0..1). */
export function acompanha(t: number, p: number): number {
  const r = (t / p) ** 2;
  return 1 / (1 + r * r);
}

/** As camadas vistas por uma planta de altura fixa: o que não depende do ponto nem do tempo. */
export interface OndasNaAltura {
  camadas: readonly { k: number; cos: number; sin: number; fase: number; peso: number }[];
  /** A soma dos pesos. */
  pesos: number;
}

/** Prepara `ondasDoForteEm` para plantas de `altura` u (a copa: uma vez, em vez de por célula). */
export function ondasNaAltura(altura: number): OndasNaAltura {
  const t = periodoDaPlanta(altura);
  const camadas = CAMADAS_FORTE.map((c) => ({
    k: (2 * Math.PI) / c.comprimento,
    cos: Math.cos(c.desvio),
    sin: Math.sin(c.desvio),
    fase: c.fase,
    peso: c.peso * acompanha(t, c.comprimento / c.velocidade),
  }));
  return { camadas, pesos: camadas.reduce((s, c) => s + c.peso, 0) };
}

/**
 * As ondas do vento forte (0..1) com a referência parada na origem: `ao` a posição no rumo do vento,
 * `atravessa` a posição atravessando (u), `tempo` (s) e a `altura` da planta (u).
 * Espelho do GLSL de `ondasDoForte`.
 */
export function ondasDoForte(ao: number, atravessa: number, tempo: number, altura: number): number {
  return ondasDoForteEm(ondasNaAltura(altura), ao, atravessa, fasesNoTempo(tempo));
}

/** Radianos por segundo de cada camada e da modulação no ponto de referência. */
const RITMOS = [...CAMADAS_FORTE.map((c) => ((2 * Math.PI) / c.comprimento) * c.velocidade), FORTE_VARIA.ritmo];

/** As fases (rad) das camadas e da modulação `tempo` s depois de partirem de zero num ponto parado. */
export function fasesNoTempo(tempo: number): number[] {
  return RITMOS.map((r) => -r * tempo);
}

/**
 * O ponto de referência das ondas e a fase de cada camada nele: anda com o
 * animal e com o tempo, sem salto no que já se vê.
 */
export class FasesDoForte {
  /** O ponto de referência (mundo, xz). */
  readonly ref = { x: 0, y: 0 };
  /** Fase (rad) das três camadas e da modulação na referência. */
  readonly fases: [number, number, number, number] = [0, 0, 0, 0];
  private tempo = 0;

  /** `tempo` (s) do vento, `dir` o rumo (unitário) e o novo ponto de referência. */
  passo(tempo: number, dir: { x: number; y: number }, x: number, z: number): void {
    const dt = tempo - this.tempo;
    this.tempo = tempo;
    const mx = x - this.ref.x, mz = z - this.ref.y;
    const ao = mx * dir.x + mz * dir.y, atravessa = -mx * dir.y + mz * dir.x;
    this.ref.x = x;
    this.ref.y = z;
    CAMADAS_FORTE.forEach((c, i) => {
      this.somar(i, ((2 * Math.PI) / c.comprimento) * (ao * Math.cos(c.desvio) + atravessa * Math.sin(c.desvio)) - RITMOS[i] * dt);
    });
    this.somar(3, atravessa * FORTE_VARIA.atravessa + ao * FORTE_VARIA.rumo - RITMOS[3] * dt);
  }

  private somar(i: number, d: number): void {
    this.fases[i] = (this.fases[i] + d) % (2 * Math.PI);
  }
}

/** `ondasDoForte` com a altura preparada (`ondasNaAltura`), a posição a partir da referência e as `fases` nela. */
export function ondasDoForteEm(o: OndasNaAltura, ao: number, atravessa: number, fases: ArrayLike<number>): number {
  let soma = 0;
  for (let i = 0; i < o.camadas.length; i++) {
    const c = o.camadas[i];
    const x = ao * c.cos + atravessa * c.sin;
    soma += c.peso * (0.5 + 0.5 * Math.sin(c.k * x + fases[i] + c.fase));
  }
  const v = FORTE_VARIA;
  const m = v.fundo + (1 - v.fundo) * (0.5 + 0.5 * Math.sin(atravessa * v.atravessa + ao * v.rumo + fases[3]));
  return (m * soma) / o.pesos;
}

const f4 = (n: number): string => n.toFixed(4);

/** O mesmo em GLSL: `ondasDoForte(p, altura)` (usa `uVentoDir`; a referência e as fases são as de `FasesDoForte`). */
export const GLSL_VENTO_FORTE = `uniform vec2 uForteRef;
uniform vec4 uForteFases;
float ondasDoForte(vec2 p, float altura) {
  float fT = clamp(${f4(BRISA_PERIODO_REF)} * sqrt(max(altura, 0.05)), ${f4(BRISA_PERIODO[0])}, ${f4(BRISA_PERIODO[1])});
  vec2 fD = length(uVentoDir) > 1e-4 ? normalize(uVentoDir) : vec2(1.0, 0.0);
  vec2 fP = p - uForteRef;
  float fAo = dot(fP, fD);
  float fAt = dot(fP, vec2(-fD.y, fD.x));
  float soma = 0.0;
  float pesos = 0.0;
${CAMADAS_FORTE.map((c, i) => {
  const p = c.comprimento / c.velocidade;
  return `  {
    float r = fT / ${f4(p)};
    r *= r;
    float w = ${f4(c.peso)} / (1.0 + r * r);
    float x = fAo * ${f4(Math.cos(c.desvio))} + fAt * ${f4(Math.sin(c.desvio))};
    soma += w * (0.5 + 0.5 * sin(${f4((2 * Math.PI) / c.comprimento)} * x + uForteFases[${i}] + ${f4(c.fase)}));
    pesos += w;
  }`;
}).join('\n')}
  float m = ${f4(FORTE_VARIA.fundo)} + ${f4(1 - FORTE_VARIA.fundo)} * (0.5 + 0.5 * sin(fAt * ${f4(FORTE_VARIA.atravessa)} + fAo * ${f4(FORTE_VARIA.rumo)} + uForteFases[3]));
  return m * soma / pesos;
}
`;
