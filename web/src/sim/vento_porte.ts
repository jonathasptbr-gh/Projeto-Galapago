/**
 * VENTO POR PORTE (V1; V2 do operador, 2026-12-14) — LÓGICA PURA.
 *
 * Quanto a ponta de uma planta da grama e da beira anda com o vento, em
 * unidades de MUNDO, a partir da força visual do vento (`world.wind.force`:
 * brisa + vento forte + rajada em volta do animal, × o clima; ~0,2 no limpo a
 * ~2,3 na tempestade, `sim/vento.ts`) e da RAJADA NO PONTO (as bandas de
 * rajada do `Vento` que passam pela planta, `rajadaEm`). O shader da grama
 * (`grama_view.ts`) e o da flora (`flora_vento.ts`) repetem esta conta com os
 * MESMOS números (gerados daqui); a versão em TS é a que os testes medem.
 *
 * Quatro partes, todas na direção do vento:
 *
 * - **brisa**: um vaivém lento em volta de uma inclinação pequena, já no
 *   vento fraco. V2: o vaivém do V1 movia a ponta do capim ~1 cm (menos de
 *   1 px na câmera de 25 u) — agora o vaivém é ~5× maior e a brisa comum
 *   (força ~0,2) já está perto de cheia (`BRISA_CHEIA` 0,35);
 * - **rajada no ponto** (V2): cada banda de rajada do clima — a MESMA que
 *   empurra as árvores quando passa pelo animal — atravessa o campo no rumo
 *   do vento e deita a grama por onde passa, com ondinhas que correm dentro
 *   dela (`RAJADA_ONDA` u entre elas, `RAJADA_VELOCIDADE` u/s);
 * - **vento forte** (frente e tempestade, força acima de `FORTE_FAIXA`):
 *   cristas que viajam pelo campo inteiro (`CRISTA_ONDA`, `CRISTA_VELOCIDADE`);
 * - **tremor**: o tremido rápido das folhas, maior com vento forte.
 *
 * Cada porte tem a sua força (`PORTES`): a ponta anda `flexivel` × a altura da
 * planta × o total, até `teto` u, e o ritmo cai com a altura (planta alta é
 * mais lenta). O capim é o mais solto, o junco e a ciperácea um pouco mais
 * firmes, o arbusto quase parado. A grama baixa anda pouco em distância (a
 * altura multiplica), a alta mais.
 */

/** Força visual em que a brisa já está inteira (a brisa comum é ~0,2). */
export const BRISA_CHEIA = 0.35;
/** A brisa: inclinação de repouso e o vaivém (fração do total). */
export const BRISA_BASE = 0.1;
export const BRISA_VAIVEM = 0.9;
/**
 * Faixa da força visual em que o vento forte (frente, tempestade) entra.
 * V2: começa acima da rajada comum (que somada à brisa chega a ~0,85); a
 * rajada comum entra pela banda local (`rajadaEm`), não pela força global.
 */
export const FORTE_FAIXA: readonly [number, number] = [0.8, 2.0];
/** Distância entre cristas do vento forte (u) e a velocidade delas (u/s). */
export const CRISTA_ONDA = 14;
export const CRISTA_VELOCIDADE = 5;
/** Quantas bandas de rajada o shader lê (as mais perto do animal). */
export const RAJADAS_MAX = 4;
/** A rajada no ponto: o quanto deita (base + ondinhas) e o teto do somatório. */
export const RAJADA_BASE = 0.55;
export const RAJADA_ONDINHA = 0.6;
export const RAJADA_TETO = 1.2;
/** Ondinhas dentro da banda: distância entre elas (u) e a velocidade (u/s). */
export const RAJADA_ONDA = 3.5;
export const RAJADA_VELOCIDADE = 4.2;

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
 * O total (adimensional, ~0..2,3) do vento numa planta: `ao` é a posição da
 * base projetada no rumo do vento (u), `fase` um sorteio por planta,
 * `ritmo` o do porte já dividido pela altura e `rajada` a do ponto
 * (`rajadaEm`; 0 sem banda).
 */
export function totalDoVento(forca: number, tempo: number, ao: number, fase: number, ritmo: number, rajada = 0): number {
  const { brisa, forte } = partesDoVento(forca);
  const r = Number.isFinite(rajada) ? Math.min(RAJADA_TETO, Math.max(0, rajada)) : 0;
  const crista = Math.pow(0.5 + 0.5 * Math.sin((ao * 2 * Math.PI) / CRISTA_ONDA - (tempo * 2 * Math.PI * CRISTA_VELOCIDADE) / CRISTA_ONDA), 4);
  const ondinha = Math.pow(0.5 + 0.5 * Math.sin((ao * 2 * Math.PI) / RAJADA_ONDA - (tempo * 2 * Math.PI * RAJADA_VELOCIDADE) / RAJADA_ONDA), 2);
  const vaivem = 0.5 + 0.5 * Math.sin(tempo * ritmo + fase);
  const tremor = Math.sin(tempo * 7.3 + fase * 3.1);
  return (
    brisa * (BRISA_BASE + BRISA_VAIVEM * vaivem) +
    r * (RAJADA_BASE + RAJADA_ONDINHA * ondinha) +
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
  fase: number,
  rajada = 0
): number {
  const h = Math.max(0.05, altura);
  const ritmo = porte.ritmo / Math.sqrt(h);
  const d = porte.flexivel * h * totalDoVento(forca, tempo, ao, fase, ritmo, rajada);
  return Math.max(-porte.teto, Math.min(porte.teto, d));
}

const g6 = (n: number): string => n.toFixed(6);

/**
 * O mesmo em GLSL: `ventoPorte(p, fase, ritmo)` devolve o total no ponto `p`
 * (xz do mundo). `uVentoForca`/`uVentoTime`/`uVentoDir` são os uniformes do
 * vento das árvores (declarados por quem inclui); `uRajadas` (declarado aqui)
 * são as bandas que o `main` copia do `Vento` a cada quadro.
 */
export const GLSL_VENTO_PORTE = `uniform vec4 uRajadas[${RAJADAS_MAX}];
float rajadaEm(vec2 p) {
  float soma = 0.0;
  for (int i = 0; i < ${RAJADAS_MAX}; i++) {
    vec4 b = uRajadas[i];
    float q = dot(p, b.zw) - b.x;
    soma += b.y * exp(-q * q);
  }
  return min(soma, ${RAJADA_TETO.toFixed(3)});
}
float ventoPorte(vec2 p, float fase, float ritmo) {
  float ao = dot(p, uVentoDir);
  float vBrisa = clamp(uVentoForca / ${BRISA_CHEIA.toFixed(3)}, 0.0, 1.0);
  float vForte = clamp((uVentoForca - ${FORTE_FAIXA[0].toFixed(3)}) / ${(FORTE_FAIXA[1] - FORTE_FAIXA[0]).toFixed(3)}, 0.0, 1.0);
  float vCrista = pow(0.5 + 0.5 * sin(ao * ${g6((2 * Math.PI) / CRISTA_ONDA)} - uVentoTime * ${g6((2 * Math.PI * CRISTA_VELOCIDADE) / CRISTA_ONDA)}), 4.0);
  float vOndinha = 0.5 + 0.5 * sin(ao * ${g6((2 * Math.PI) / RAJADA_ONDA)} - uVentoTime * ${g6((2 * Math.PI * RAJADA_VELOCIDADE) / RAJADA_ONDA)});
  float vVaivem = 0.5 + 0.5 * sin(uVentoTime * ritmo + fase);
  float vTremor = sin(uVentoTime * 7.3 + fase * 3.1);
  return vBrisa * (${BRISA_BASE.toFixed(3)} + ${BRISA_VAIVEM.toFixed(3)} * vVaivem)
    + rajadaEm(p) * (${RAJADA_BASE.toFixed(3)} + ${RAJADA_ONDINHA.toFixed(3)} * vOndinha * vOndinha)
    + vForte * (0.3 + 0.55 * vCrista + 0.15 * vVaivem) + (0.02 + 0.06 * vForte) * vTremor;
}
`;
