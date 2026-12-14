/**
 * VENTO POR PORTE (V1; V2 e V2b do operador, 2026-12-14) — LÓGICA PURA.
 *
 * Quanto a ponta de uma planta da grama e da beira anda com o vento, em
 * unidades de MUNDO. Entram: a força de FUNDO do vento (`uVentoBase`: brisa +
 * vento forte × o clima, SEM a rajada; ~0,2 no limpo a ~2 na tempestade,
 * `sim/vento.ts`), a BRISA NO PONTO (`brisaEm`: os sopros espaçados de
 * `sim/brisas.ts`) e a RAJADA NO PONTO (`rajadaEm`: as bandas de rajada do
 * `Vento`). O shader da grama (`grama_view.ts`) e o da flora
 * (`flora_vento.ts`) repetem esta conta com os MESMOS números (gerados
 * daqui); a versão em TS é a que os testes medem.
 *
 * V2b: o vaivém contínuo do V2 (o campo inteiro indo e voltando, com
 * ondinhas e cristas correndo) lia como água. Agora, fora de uma brisa ou
 * rajada, a planta fica quase parada (só uma inclinação mínima, fixa).
 *
 * - **brisa** (`brisaEm`, 0..1): um sopro que passa por uma área e some; a
 *   planta ali deita de leve no rumo do vento, com um balanço lento, e volta;
 * - **rajada** (`rajadaEm`): a banda do clima — a MESMA que empurra as
 *   árvores quando passa pelo animal — deita mais que a brisa, sem ondinhas;
 * - **vento forte** (frente e tempestade, força de fundo acima de
 *   `FORTE_FAIXA`): inclinação e balanço em todo o campo — só nesse clima;
 * - **tremor**: o tremido rápido das folhas, só dentro de um sopro ou no
 *   vento forte.
 *
 * Cada porte tem a sua força (`PORTES`): a ponta anda `flexivel` × a altura da
 * planta × o total, até `teto` u, e o ritmo cai com a altura (planta alta é
 * mais lenta). O capim é o mais solto, o junco e a ciperácea um pouco mais
 * firmes, o arbusto quase parado. A grama baixa anda pouco em distância (a
 * altura multiplica), a alta mais.
 */

import { BRISAS_MAX } from './brisas';

/** Força de fundo em que os sopros já estão inteiros (a brisa comum é ~0,2). */
export const BRISA_CHEIA = 0.2;
/** Inclinação mínima e fixa fora dos sopros (fração do total). */
export const BRISA_REPOUSO = 0.04;
/** Dentro de um sopro: quanto deita e quanto balança (lento). */
export const BRISA_DEITA = 0.5;
export const BRISA_BALANCO = 0.2;
/** Faixa da força de fundo em que o vento forte (frente, tempestade) entra. */
export const FORTE_FAIXA: readonly [number, number] = [0.8, 2.0];
/** Quantas bandas de rajada o shader lê (as mais perto do animal). */
export const RAJADAS_MAX = 4;
/** A rajada no ponto: quanto deita, quanto balança e o teto do somatório. */
export const RAJADA_DEITA = 1.5;
export const RAJADA_BALANCO = 0.15;
export const RAJADA_TETO = 1.2;
export { BRISAS_MAX };

/** Um porte: quanto a ponta anda por unidade de altura, o teto (u) e o ritmo. */
export interface Porte {
  /** Ponta / altura com o total 1 (adimensional). */
  flexivel: number;
  /** Teto do deslocamento da ponta (u). */
  teto: number;
  /** Ritmo do vaivém (rad/s numa planta de 1 u). */
  ritmo: number;
}

export const PORTES = {
  capim: { flexivel: 0.35, teto: 0.36, ritmo: 1.5 },
  junco: { flexivel: 0.2, teto: 0.34, ritmo: 1.2 },
  ciperacea: { flexivel: 0.26, teto: 0.32, ritmo: 1.35 },
  arbusto: { flexivel: 0.07, teto: 0.1, ritmo: 0.9 },
  // L13 (B24): as malhas da flora com o material do sub-bosque
  // (`flora_vento.ts`). A taboa é firme como o junco (haste grossa, mais
  // alta); a fronde da samambaia é solta mas curta (teto baixo); a planta
  // do sub-bosque fica entre o arbusto e a ciperácea.
  taboa: { flexivel: 0.17, teto: 0.34, ritmo: 1.1 },
  samambaia: { flexivel: 0.2, teto: 0.16, ritmo: 1.7 },
  sub_bosque: { flexivel: 0.09, teto: 0.12, ritmo: 1.0 },
} as const satisfies Record<string, Porte>;

export type NomePorte = keyof typeof PORTES;

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}


/** O fundo (0..1: os sopros cabem nele) e o vento forte (0..1) de uma força de fundo. */
export function partesDoVento(forca: number): { brisa: number; forte: number } {
  const f = Number.isFinite(forca) ? Math.max(0, forca) : 0;
  return {
    brisa: clamp01(f / BRISA_CHEIA),
    forte: clamp01((f - FORTE_FAIXA[0]) / (FORTE_FAIXA[1] - FORTE_FAIXA[0])),
  };
}

/**
 * A rajada (0..`RAJADA_TETO`) no ponto (x, z) do mundo: a soma das bandas.
 * `bandas` tem `RAJADAS_MAX` × 4 números por banda — `[s, forca, dx, dz]`,
 * com (dx, dz) o rumo da banda DIVIDIDO pela largura e `s` a posição da linha
 * central no mesmo rumo (também ÷ largura): o peso é `forca·exp(-(p·d - s)²)`,
 * a gaussiana da banda do `Vento` (`banda`). Forca 0: banda vazia.
 */
export function rajadaEm(bandas: ArrayLike<number>, x: number, z: number): number {
  let soma = 0;
  for (let i = 0; i < RAJADAS_MAX; i++) {
    const forca = bandas[i * 4 + 1];
    if (!(forca > 0)) continue;
    const q = x * bandas[i * 4 + 2] + z * bandas[i * 4 + 3] - bandas[i * 4];
    soma += forca * Math.exp(-q * q);
  }
  return Math.min(RAJADA_TETO, soma);
}

/**
 * A brisa (0..1) no ponto (x, z): a soma dos sopros que o `Vento` entregou
 * (`brisasPerto`: `[x, z, forca, 1/R²]` por sopro, `BRISAS_MAX` deles; peso
 * `forca·(1 - d²/R²)²`, zero além do raio — `sim/brisas`, `pesoDaBrisa`).
 */
export function brisaEm(brisas: ArrayLike<number>, x: number, z: number): number {
  let soma = 0;
  for (let i = 0; i < BRISAS_MAX; i++) {
    const forca = brisas[i * 4 + 2];
    if (!(forca > 0)) continue;
    const dx = x - brisas[i * 4];
    const dz = z - brisas[i * 4 + 1];
    const q = Math.max(0, 1 - (dx * dx + dz * dz) * brisas[i * 4 + 3]);
    soma += forca * q * q;
  }
  return Math.min(1, soma);
}

/**
 * O total (adimensional, ~0..2) do vento numa planta: `forca` é a força de
 * fundo (sem rajada), `fase` um sorteio por planta, `ritmo` o do porte já
 * dividido pela altura, `rajada` a do ponto (`rajadaEm`) e `brisa` a do
 * ponto (`brisaEm`); 0 sem banda nem sopro. `ao` (a posição no rumo do
 * vento) ficou sem uso no V2b — não há mais cristas correndo —, mantido na
 * assinatura.
 */
export function totalDoVento(forca: number, tempo: number, ao: number, fase: number, ritmo: number, rajada = 0, brisa = 0): number {
  void ao;
  const { brisa: fundo, forte } = partesDoVento(forca);
  const r = Number.isFinite(rajada) ? Math.min(RAJADA_TETO, Math.max(0, rajada)) : 0;
  const b = Number.isFinite(brisa) ? clamp01(brisa) * fundo : 0;
  const vaivem = 0.5 + 0.5 * Math.sin(tempo * ritmo + fase);
  const tremor = Math.sin(tempo * 7.3 + fase * 3.1);
  return (
    fundo * BRISA_REPOUSO +
    b * (BRISA_DEITA + BRISA_BALANCO * vaivem) +
    r * (RAJADA_DEITA + RAJADA_BALANCO * vaivem) +
    forte * (0.35 + 0.25 * vaivem) +
    (0.015 * (b + r) + 0.05 * forte) * tremor
  );
}

/** Deslocamento da ponta (u) de uma planta do `porte` com `altura` u. */
export function balancoDaPonta(
  porte: Porte,
  altura: number,
  forca: number,
  tempo: number,
  ao: number,
  fase: number,
  rajada = 0,
  brisa = 0
): number {
  const h = Math.max(0.05, altura);
  const ritmo = porte.ritmo / Math.sqrt(h);
  const d = porte.flexivel * h * totalDoVento(forca, tempo, ao, fase, ritmo, rajada, brisa);
  return Math.max(-porte.teto, Math.min(porte.teto, d));
}

/**
 * O mesmo em GLSL: `ventoPorte(p, fase, ritmo)` devolve o total no ponto `p`
 * (xz do mundo). `uVentoTime`/`uVentoDir` são os uniformes do vento das
 * árvores (declarados por quem inclui; o `uVentoForca` das árvores tem a
 * rajada dentro e não entra aqui). Declarados aqui: `uVentoBase` (a força de
 * fundo, sem rajada), `uRajadas` (as bandas) e `uBrisas` (os sopros), que o
 * `main` copia do `Vento` a cada quadro.
 */
export const GLSL_VENTO_PORTE = `uniform float uVentoBase;
uniform vec4 uRajadas[${RAJADAS_MAX}];
uniform vec4 uBrisas[${BRISAS_MAX}];
float rajadaEm(vec2 p) {
  float soma = 0.0;
  for (int i = 0; i < ${RAJADAS_MAX}; i++) {
    vec4 b = uRajadas[i];
    float q = dot(p, b.zw) - b.x;
    soma += b.y * exp(-q * q);
  }
  return min(soma, ${RAJADA_TETO.toFixed(3)});
}
float brisaEm(vec2 p) {
  float soma = 0.0;
  for (int i = 0; i < ${BRISAS_MAX}; i++) {
    vec4 b = uBrisas[i];
    vec2 d = p - b.xy;
    float q = max(0.0, 1.0 - dot(d, d) * b.w);
    soma += b.z * q * q;
  }
  return min(soma, 1.0);
}
float ventoPorte(vec2 p, float fase, float ritmo) {
  float vFundo = clamp(uVentoBase / ${BRISA_CHEIA.toFixed(3)}, 0.0, 1.0);
  float vForte = clamp((uVentoBase - ${FORTE_FAIXA[0].toFixed(3)}) / ${(FORTE_FAIXA[1] - FORTE_FAIXA[0]).toFixed(3)}, 0.0, 1.0);
  float vBrisa = brisaEm(p) * vFundo;
  float vRajada = rajadaEm(p);
  float vVaivem = 0.5 + 0.5 * sin(uVentoTime * ritmo + fase);
  float vTremor = sin(uVentoTime * 7.3 + fase * 3.1);
  return vFundo * ${BRISA_REPOUSO.toFixed(3)}
    + vBrisa * (${BRISA_DEITA.toFixed(3)} + ${BRISA_BALANCO.toFixed(3)} * vVaivem)
    + vRajada * (${RAJADA_DEITA.toFixed(3)} + ${RAJADA_BALANCO.toFixed(3)} * vVaivem)
    + vForte * (0.35 + 0.25 * vVaivem) + (0.015 * (vBrisa + vRajada) + 0.05 * vForte) * vTremor;
}
`;
