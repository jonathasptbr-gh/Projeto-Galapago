/**
 * VENTO POR PORTE (V1, operador 2026-12-14) — LÓGICA PURA.
 *
 * Quanto a ponta de uma planta da grama e da beira anda com o vento, em
 * unidades de MUNDO, a partir da força visual do vento (`world.wind.force`:
 * brisa + vento forte + rajada em volta do animal, × o clima; ~0,1 no limpo a
 * ~2,3 na tempestade, `sim/vento.ts`). O shader da grama (`grama_view.ts`)
 * repete esta conta com os MESMOS números (gerados daqui); a versão em TS é a
 * que os testes medem.
 *
 * Três partes, todas na direção do vento:
 *
 * - **brisa**: um vaivém lento em volta de uma inclinação pequena, já no
 *   vento fraco (antes a grama só começava a se mexer com força 0,35);
 * - **rajada e frente**: cristas que VIAJAM pelo campo no rumo do vento
 *   (`CRISTA_ONDA` u entre cristas, `CRISTA_VELOCIDADE` u/s), só com vento
 *   forte — é a onda que corre pelo capim;
 * - **tremor**: o tremido rápido das folhas, maior com vento forte.
 *
 * Cada porte tem a sua força (`PORTES`): a ponta anda `flexivel` × a altura da
 * planta × o total, até `teto` u, e o ritmo cai com a altura (planta alta é
 * mais lenta). O capim é o mais solto, o junco e a ciperácea um pouco mais
 * firmes, o arbusto quase parado.
 */

/** Força visual em que a brisa já está inteira. */
export const BRISA_CHEIA = 0.5;
/** Faixa da força visual em que a rajada/frente entra (de, até). */
export const FORTE_FAIXA: readonly [number, number] = [0.45, 1.85];
/** Distância entre cristas da rajada (u) e a velocidade delas (u/s). */
export const CRISTA_ONDA = 14;
export const CRISTA_VELOCIDADE = 5;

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

/** A brisa (0..1) e o vento forte (0..1) de uma força visual. */
export function partesDoVento(forca: number): { brisa: number; forte: number } {
  const f = Number.isFinite(forca) ? Math.max(0, forca) : 0;
  return {
    brisa: clamp01(f / BRISA_CHEIA),
    forte: clamp01((f - FORTE_FAIXA[0]) / (FORTE_FAIXA[1] - FORTE_FAIXA[0])),
  };
}

/**
 * O total (adimensional, ~0..1,2) do vento numa planta: `ao` é a posição da
 * base projetada no rumo do vento (u), `fase` um sorteio por planta e
 * `ritmo` o do porte já dividido pela altura.
 */
export function totalDoVento(forca: number, tempo: number, ao: number, fase: number, ritmo: number): number {
  const { brisa, forte } = partesDoVento(forca);
  const crista = Math.pow(0.5 + 0.5 * Math.sin((ao * 2 * Math.PI) / CRISTA_ONDA - (tempo * 2 * Math.PI * CRISTA_VELOCIDADE) / CRISTA_ONDA), 4);
  const vaivem = 0.5 + 0.5 * Math.sin(tempo * ritmo + fase);
  const tremor = Math.sin(tempo * 7.3 + fase * 3.1);
  return (
    brisa * (0.12 + 0.18 * vaivem) +
    forte * (0.3 + 0.55 * crista + 0.15 * vaivem) +
    (0.02 + 0.06 * forte) * tremor
  );
}

/** Deslocamento da ponta (u) de uma planta do `porte` com `altura` u. */
export function balancoDaPonta(
  porte: Porte,
  altura: number,
  forca: number,
  tempo: number,
  ao: number,
  fase: number
): number {
  const h = Math.max(0.05, altura);
  const ritmo = porte.ritmo / Math.sqrt(h);
  const d = porte.flexivel * h * totalDoVento(forca, tempo, ao, fase, ritmo);
  return Math.max(-porte.teto, Math.min(porte.teto, d));
}

/**
 * O mesmo em GLSL: `ventoPorte(ao, fase, ritmo)` devolve o total, e
 * `uVentoForca`/`uVentoTime` são os uniformes do vento das árvores.
 */
export const GLSL_VENTO_PORTE = `float ventoPorte(float ao, float fase, float ritmo) {
  float vBrisa = clamp(uVentoForca / ${BRISA_CHEIA.toFixed(3)}, 0.0, 1.0);
  float vForte = clamp((uVentoForca - ${FORTE_FAIXA[0].toFixed(3)}) / ${(FORTE_FAIXA[1] - FORTE_FAIXA[0]).toFixed(3)}, 0.0, 1.0);
  float vCrista = pow(0.5 + 0.5 * sin(ao * ${((2 * Math.PI) / CRISTA_ONDA).toFixed(6)} - uVentoTime * ${((2 * Math.PI * CRISTA_VELOCIDADE) / CRISTA_ONDA).toFixed(6)}), 4.0);
  float vVaivem = 0.5 + 0.5 * sin(uVentoTime * ritmo + fase);
  float vTremor = sin(uVentoTime * 7.3 + fase * 3.1);
  return vBrisa * (0.12 + 0.18 * vVaivem) + vForte * (0.3 + 0.55 * vCrista + 0.15 * vVaivem) + (0.02 + 0.06 * vForte) * vTremor;
}
`;
