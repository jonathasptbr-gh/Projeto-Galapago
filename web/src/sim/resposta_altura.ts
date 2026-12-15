/**
 * RESPOSTA À BRISA PELA ALTURA (V2c, operador, 2026-12-14) — LÓGICA PURA.
 *
 * No V2b a planta acompanhava o envelope do sopro (`sin²` de 6 s): a grama
 * ficava deitada o sopro inteiro. Agora cada planta responde como um PÊNDULO
 * AMORTECIDO, e tudo sai de UMA lei contínua pela altura `h` (u do mundo),
 * sem tabela por espécie:
 *
 * - **período** `T(h) = BRISA_PERIODO_REF · √h` (como pêndulo): grama de
 *   0,4 u ~0,6 s, junco de 1,2 u ~1 s, planta de 3 u ~1,6 s;
 * - **amortecimento**: constante de tempo `τ(h) = BRISA_AMORTECE · h` (até
 *   `BRISA_TAU_MAX`) — a grama assenta em ~1,5 s, o alto oscila algumas vezes;
 * - **amplitude** `A(h) = BRISA_GANHO · h^BRISA_GANHO_EXPOENTE` (entre os
 *   limites): o alto inclina mais em ângulo, não só em distância (a ponta
 *   ainda anda `flexivel × h × total`, `sim/vento_porte`). V3 (operador,
 *   2026-12-14: a brisa quase não se via nas plantas pequenas): ganho 0,8 →
 *   0,93 e expoente ½ → 0,3 — a grama de 0,2–0,4 u ganha ~1,4–1,6×, o junco
 *   de 1,2 u ~1,1×, a taboa ~1,05× e de ~2 u para cima fica como estava
 *   (±5%); a forma (período, amortecimento) não mudou;
 * - **deitada** `L(h) = BRISA_DEITA_MAX · h²/(h² + BRISA_DEITA_H²)`: a fração
 *   da resposta que acompanha o envelope do sopro; quase nada na grama, um
 *   tanto no alto.
 *
 * O sopro dá um TRANCO `BRISA_TRANCO` s depois de começar (a força subindo);
 * a planta responde `A·[L·env(s) + (1−L)·e^(−u/τ)·sin(2πu/T)]`, u = s −
 * tranco. Depois do fim do sopro o alto ainda oscila: a brisa fica viva por
 * `BRISA_CAUDA` s a mais (`sim/brisas`), e o balanço some suave no último
 * `BRISA_SOME` s (o peso `pico × some` vai pronto ao shader).
 *
 * O shader (`GLSL_RESPOSTA_ALTURA`, usado por `sim/vento_porte`) repete esta
 * conta com os MESMOS números (gerados daqui); a versão em TS é a que os
 * testes medem.
 */

import { BRISA_CAUDA, BRISA_DURACAO, BRISA_RAIO, BRISA_SOME, BRISA_TRANCO, BRISAS_MAX } from './brisas';

/** Período por √altura (s/√u): o do pêndulo. */
export const BRISA_PERIODO_REF = 0.9;
export const BRISA_PERIODO: readonly [number, number] = [0.3, 3.5];
/** Constante de tempo do amortecimento por altura (s/u) e o teto (s). */
export const BRISA_AMORTECE = 1.2;
export const BRISA_TAU: readonly [number, number] = [0.15, 3.0];
/** Amplitude por altura^expoente e os limites (V3: era 0,8·√h). */
export const BRISA_GANHO = 0.93;
export const BRISA_GANHO_EXPOENTE = 0.3;
export const BRISA_GANHO_LIM: readonly [number, number] = [0.3, 2.0];
/** Quanto da resposta acompanha o envelope (deitada), saturando com a altura. */
export const BRISA_DEITA_MAX = 0.6;
export const BRISA_DEITA_H = 1.5;

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}

/** A lei de uma planta de altura `h` (u). */
export interface LeiDaAltura {
  /** Período do balanço (s). */
  periodo: number;
  /** Constante de tempo do amortecimento (s). */
  tau: number;
  /** Amplitude (adimensional, multiplica `flexivel × h` na ponta). */
  amplitude: number;
  /** Fração deitada com o envelope (0..1). */
  deita: number;
}

/**
 * V3b (operador, 2026-12-14): árvores são mais rígidas que a vegetação fina.
 * A rigidez `r` (0 = haste fina, 1 = lenhoso) é um fator CONTÍNUO da mesma
 * lei, sem tabela por espécie: a amplitude cai `1 − RIGIDEZ_AMPLITUDE·r`, a
 * constante de tempo `1 − RIGIDEZ_AMORTECE·r` (assenta mais rápido) e o
 * período `1 − RIGIDEZ_PERIODO·r` (o rijo volta mais depressa).
 */
export const RIGIDEZ_AMPLITUDE = 0.75;
export const RIGIDEZ_AMORTECE = 0.6;
export const RIGIDEZ_PERIODO = 0.3;

export function leiDaAltura(altura: number, rigidez = 0): LeiDaAltura {
  const h = Math.max(0.05, Number.isFinite(altura) ? altura : 0.05);
  const r = Number.isFinite(rigidez) ? clamp(rigidez, 0, 1) : 0;
  const h2 = h * h;
  return {
    periodo: clamp(BRISA_PERIODO_REF * Math.sqrt(h), BRISA_PERIODO[0], BRISA_PERIODO[1]) * (1 - RIGIDEZ_PERIODO * r),
    tau: clamp(BRISA_AMORTECE * h, BRISA_TAU[0], BRISA_TAU[1]) * (1 - RIGIDEZ_AMORTECE * r),
    amplitude: BRISA_GANHO * clamp(Math.pow(h, BRISA_GANHO_EXPOENTE), BRISA_GANHO_LIM[0], BRISA_GANHO_LIM[1]) * (1 - RIGIDEZ_AMPLITUDE * r),
    deita: (BRISA_DEITA_MAX * h2) / (h2 + BRISA_DEITA_H * BRISA_DEITA_H),
  };
}

/** O envelope do sopro (0..1) `s` s depois de começar: `sin²`, zero fora. */
export function envelopeDoSopro(s: number): number {
  if (!(s > 0 && s < BRISA_DURACAO)) return 0;
  const e = Math.sin((Math.PI * s) / BRISA_DURACAO);
  return e * e;
}

/** O fim suave da cauda (1 → 0 no último `BRISA_SOME` s da vida da brisa). */
export function someDoSopro(s: number): number {
  const fim = BRISA_DURACAO + BRISA_CAUDA;
  const x = clamp((s - (fim - BRISA_SOME)) / BRISA_SOME, 0, 1);
  return 1 - x * x * (3 - 2 * x);
}

/**
 * A resposta (adimensional; negativa no balanço de volta) de uma planta de
 * altura `altura` a um sopro de força 1, `s` s depois do começo dele.
 */
export function respostaDaBrisa(s: number, altura: number): number {
  if (!(s > 0 && s < BRISA_DURACAO + BRISA_CAUDA)) return 0;
  const lei = leiDaAltura(altura);
  const u = Math.max(0, s - BRISA_TRANCO);
  const k = Math.exp(-u / lei.tau) * Math.sin((2 * Math.PI * u) / lei.periodo);
  return lei.amplitude * (lei.deita * envelopeDoSopro(s) + (1 - lei.deita) * k) * someDoSopro(s);
}

/** O pico (para o lado do vento) da resposta a um sopro de força 1, amostrado a cada 10 ms. */
export function picoDaResposta(altura: number): number {
  let p = 0;
  for (let s = 0; s < BRISA_DURACAO + BRISA_CAUDA; s += 0.01) p = Math.max(p, respostaDaBrisa(s, altura));
  return p;
}

/**
 * A resposta no ponto (x, z) de uma planta de altura `altura`, somando os
 * sopros do uniforme (`brisasPerto`: `[x, z, pico × some, s]` por sopro;
 * peso no espaço `(1 − d²/R²)²`). Um ponto só cai num sopro por vez (o disco
 * fica inteiro na célula).
 */
export function respostaBrisaEm(brisas: ArrayLike<number>, x: number, z: number, altura: number, rigidez = 0): number {
  const lei = leiDaAltura(altura, rigidez);
  const r2 = 1 / (BRISA_RAIO * BRISA_RAIO);
  let soma = 0;
  for (let i = 0; i < BRISAS_MAX; i++) {
    const peso = brisas[i * 4 + 2];
    if (!(peso > 0)) continue;
    const dx = x - brisas[i * 4];
    const dz = z - brisas[i * 4 + 1];
    const q = Math.max(0, 1 - (dx * dx + dz * dz) * r2);
    if (!(q > 0)) continue;
    const s = brisas[i * 4 + 3];
    const u = Math.max(0, s - BRISA_TRANCO);
    const k = Math.exp(-u / lei.tau) * Math.sin((2 * Math.PI * u) / lei.periodo);
    soma += peso * q * q * (lei.deita * envelopeDoSopro(s) + (1 - lei.deita) * k);
  }
  return lei.amplitude * soma;
}

const f4 = (n: number): string => n.toFixed(4);

/**
 * O corpo GLSL da resposta: sem rigidez (a grama e a flora fina, as contas de
 * antes) ou com o fator `rigidez` (V3b, as copas), que entra nas três
 * grandezas como em `leiDaAltura`.
 */
function glslResposta(assinatura: string, rigida: boolean): string {
  const ri = (k: number): string => (rigida ? ` * (1.0 - ${f4(k)} * rR)` : "");
  // L1.12b: os sopros vivos vêm juntos no começo (sim/vagas): sem nenhum, a
  // lei da altura nem é calculada (soma fica 0), e o laço para no primeiro
  // vazio. As contas e a ordem da soma são as mesmas.
  return `float brisaResposta(${assinatura}) {
  float rH = max(altura, 0.05);${rigida ? "\n  float rR = clamp(rigidez, 0.0, 1.0);" : ""}
  float soma = 0.0;
  if (uBrisas[0].z > 0.0) {
  float rW = 6.2832 / (clamp(${f4(BRISA_PERIODO_REF)} * sqrt(rH), ${f4(BRISA_PERIODO[0])}, ${f4(BRISA_PERIODO[1])})${ri(RIGIDEZ_PERIODO)});
  float rITau = 1.0 / (clamp(${f4(BRISA_AMORTECE)} * rH, ${f4(BRISA_TAU[0])}, ${f4(BRISA_TAU[1])})${ri(RIGIDEZ_AMORTECE)});
  float rH2 = rH * rH;
  float rDeita = ${f4(BRISA_DEITA_MAX)} * rH2 / (rH2 + ${f4(BRISA_DEITA_H * BRISA_DEITA_H)});
  for (int i = 0; i < ${BRISAS_MAX}; i++) {
    vec4 b = uBrisas[i];
    if (!(b.z > 0.0)) break;
    vec2 d = p - b.xy;
    float q = max(0.0, 1.0 - dot(d, d) * ${f4(1 / (BRISA_RAIO * BRISA_RAIO))});
    if (q > 0.0) {
      float e = sin(clamp(b.w, 0.0, ${f4(BRISA_DURACAO)}) * ${f4(Math.PI / BRISA_DURACAO)});
      float u = max(b.w - ${f4(BRISA_TRANCO)}, 0.0);
      float k = exp(-u * rITau) * sin(rW * u);
      soma += b.z * q * q * (rDeita * e * e + (1.0 - rDeita) * k);
    }
  }
  }
  return ${f4(BRISA_GANHO)} * clamp(pow(rH, ${f4(BRISA_GANHO_EXPOENTE)}), ${f4(BRISA_GANHO_LIM[0])}, ${f4(BRISA_GANHO_LIM[1])})${ri(RIGIDEZ_AMPLITUDE)} * soma;
}
`;
}

/**
 * O mesmo em GLSL: `brisaResposta(p, altura)` lê `uBrisas` (declarado por
 * `GLSL_VENTO_PORTE`). A lei da altura sai uma vez por vértice; por sopro,
 * dois `sin` e um `exp`, só dentro do disco. V3b: a sobrecarga
 * `brisaResposta(p, altura, rigidez)` é a das copas (a de 2 argumentos fica
 * idêntica, sem custo a mais na grama).
 */
export const GLSL_RESPOSTA_ALTURA = glslResposta("vec2 p, float altura", false) + glslResposta("vec2 p, float altura, float rigidez", true);
