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
 * - **brisa**: um sopro que passa por uma área e some. V2c: a planta ali
 *   responde como pêndulo amortecido pela ALTURA (`sim/resposta_altura`,
 *   `brisaResposta`): a grama dá um tremido rápido e curto no tranco e
 *   assenta; a planta alta inclina mais e oscila devagar algumas vezes;
 * - **rajada** (`rajadaEm`): a banda do clima — a MESMA que empurra as
 *   árvores quando passa pelo animal — deita mais que a brisa, sem ondinhas;
 * - **vento forte** (frente e tempestade, força de fundo acima de
 *   `FORTE_FAIXA`): inclinação e balanço em todo o campo — só nesse clima.
 *   V3 (parte 4): o balanço vem de ondas que correm no rumo do vento, em
 *   camadas e com variação ao longo da frente (`sim/vento_forte`), filtradas
 *   pela altura — o campo se move inteiro, mas nunca em uníssono;
 * - **tremor**: o tremido rápido das folhas, só dentro de um sopro ou no
 *   vento forte.
 *
 * Cada porte tem a sua força (`PORTES`): a ponta anda `flexivel` × a altura da
 * planta × o total, até `teto` u, e o ritmo cai com a altura (planta alta é
 * mais lenta). O capim é o mais solto, o junco e a ciperácea um pouco mais
 * firmes, o arbusto quase parado. A grama baixa anda pouco em distância (a
 * altura multiplica), a alta mais.
 */

import { BRISAS_MAX, BRISA_RAIO } from './brisas';
import { GLSL_RESPOSTA_ALTURA, envelopeDoSopro } from './resposta_altura';
import { GLSL_VENTO_FORTE, ondasDoForte } from './vento_forte';
import { GLSL_SOPRO } from './sopro';
import { GLSL_SOPRO_BAIXO } from './sopro_baixo';

/** Força de fundo em que os sopros já estão inteiros (a brisa comum é ~0,2). */
export const BRISA_CHEIA = 0.2;
/** Inclinação mínima e fixa fora dos sopros (fração do total). */
export const BRISA_REPOUSO = 0.04;
/**
 * V2c: a altura equivalente de quem ainda passa só o ritmo (o `ventoPorte`
 * de 3 argumentos, as cortinas do salgueiro): o ritmo cai com √altura, então
 * `h = (BRISA_RITMO_REF / ritmo)²`.
 */
export const BRISA_RITMO_REF = 1.5;
/** Teto da resposta ao sopro (adimensional), para os dois lados. */
export const BRISA_RESPOSTA_TETO = 2.0;
/** Faixa da força de fundo em que o vento forte (frente, tempestade) entra. */
export const FORTE_FAIXA: readonly [number, number] = [0.8, 2.0];
/** Quantas bandas de rajada o shader lê (as mais perto do animal). */
export const RAJADAS_MAX = 4;
/** A rajada no ponto: quanto deita, quanto balança e o teto do somatório. */
export const RAJADA_DEITA = 1.5;
export const RAJADA_BALANCO = 0.15;
export const RAJADA_TETO = 1.2;
/**
 * V3 (parte 4): o vento forte = inclinação fixa + as ondas que correm
 * (`sim/vento_forte`) + um pouco do balanço próprio da planta. Era
 * `0,35 + 0,25 × vaivém` (o campo todo em fase); a média e o máximo ficam
 * perto dos de antes.
 */
export const FORTE_INCLINA = 0.32;
export const FORTE_ONDAS = 0.22;
export const FORTE_PROPRIO = 0.06;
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
 * A força da brisa (0..1) no ponto (x, z): a soma dos sopros que o `Vento`
 * entregou (`brisasPerto`: `[x, z, pico × some, s]` por sopro, `BRISAS_MAX`
 * deles; força `pico·env(s)·(1 - d²/R²)²`, zero além do raio e na cauda —
 * `sim/brisas`, `pesoDaBrisa`). É o SOPRO; o que a planta faz com ele é a
 * resposta pela altura (`sim/resposta_altura`, `respostaBrisaEm`).
 */
export function brisaEm(brisas: ArrayLike<number>, x: number, z: number): number {
  const r2 = 1 / (BRISA_RAIO * BRISA_RAIO);
  let soma = 0;
  for (let i = 0; i < BRISAS_MAX; i++) {
    const peso = brisas[i * 4 + 2];
    if (!(peso > 0)) continue;
    const dx = x - brisas[i * 4];
    const dz = z - brisas[i * 4 + 1];
    const q = Math.max(0, 1 - (dx * dx + dz * dz) * r2);
    soma += peso * envelopeDoSopro(brisas[i * 4 + 3]) * q * q;
  }
  return Math.min(1, soma);
}

/**
 * O total (adimensional, ~0..2) do vento numa planta: `forca` é a força de
 * fundo (sem rajada), `fase` um sorteio por planta, `ritmo` o do porte já
 * dividido pela altura, `rajada` a do ponto (`rajadaEm`) e `brisa` a
 * RESPOSTA da planta ao sopro no ponto (V2c: `respostaBrisaEm`, já com a lei
 * da altura; negativa no balanço de volta); 0 sem banda nem sopro. `ao` e
 * `atravessa` (a posição no rumo do vento e de través, u) e `altura` (u)
 * só valem no vento forte (V3 parte 4, as ondas de `sim/vento_forte`).
 */
export function totalDoVento(
  forca: number,
  tempo: number,
  ao: number,
  fase: number,
  ritmo: number,
  rajada = 0,
  brisa = 0,
  atravessa = 0,
  altura = NaN
): number {
  const { brisa: fundo, forte } = partesDoVento(forca);
  // V3 (parte 4): `ao` e `atravessa` (posição no rumo do vento e de través)
  // e a altura entram nas ondas do vento forte; sem altura, ela sai do ritmo.
  const h = Number.isFinite(altura) ? altura : (BRISA_RITMO_REF / Math.max(ritmo, 0.01)) ** 2;
  const ondas = forte > 0 ? ondasDoForte(ao, atravessa, tempo, h) : 0;
  const r = Number.isFinite(rajada) ? Math.min(RAJADA_TETO, Math.max(0, rajada)) : 0;
  const b = Number.isFinite(brisa) ? Math.max(-BRISA_RESPOSTA_TETO, Math.min(BRISA_RESPOSTA_TETO, brisa)) * fundo : 0;
  const vaivem = 0.5 + 0.5 * Math.sin(tempo * ritmo + fase);
  const tremor = Math.sin(tempo * 7.3 + fase * 3.1);
  return (
    fundo * BRISA_REPOUSO +
    b +
    r * (RAJADA_DEITA + RAJADA_BALANCO * vaivem) +
    forte * (FORTE_INCLINA + FORTE_ONDAS * ondas + FORTE_PROPRIO * vaivem) +
    (0.015 * (Math.abs(b) + r) + 0.05 * forte) * tremor
  );
}

/**
 * Deslocamento da ponta (u) de uma planta do `porte` com `altura` u; `brisa`
 * é a resposta ao sopro (`respostaBrisaEm` com a MESMA altura).
 */
export function balancoDaPonta(
  porte: Porte,
  altura: number,
  forca: number,
  tempo: number,
  ao: number,
  fase: number,
  rajada = 0,
  brisa = 0,
  atravessa = 0
): number {
  const h = Math.max(0.05, altura);
  const ritmo = porte.ritmo / Math.sqrt(h);
  const d = porte.flexivel * h * totalDoVento(forca, tempo, ao, fase, ritmo, rajada, brisa, atravessa, h);
  return Math.max(-porte.teto, Math.min(porte.teto, d));
}

/**
 * O mesmo em GLSL: `ventoPorte(p, fase, ritmo, altura)` devolve o total no
 * ponto `p` (xz do mundo) de uma planta de `altura` u do mundo (V2c: a
 * resposta ao sopro, `brisaResposta`, sai da altura). A versão de 3
 * argumentos `ventoPorte(p, fase, ritmo)` continua (as cortinas do salgueiro,
 * `sim/pendulo`): a altura sai do ritmo (`BRISA_RITMO_REF`). `uVentoTime`/
 * `uVentoDir` são os uniformes do vento das árvores (declarados por quem
 * inclui; o `uVentoForca` das árvores tem a rajada dentro e não entra aqui).
 * Declarados aqui: `uVentoBase` (a força de fundo, sem rajada), `uRajadas`
 * (as bandas) e `uBrisas` (os sopros), que o `main` copia do `Vento` a cada
 * quadro. B38: também o sopro do bote (`uSopro`, `soproPonta`/`soproCopa`,
 * `sim/sopro`), que cada material soma ao seu empurrão. B50f: a ponta das
 * plantas baixas (`soproPonta`) lê os sopros somados (`uSoproBaixo`,
 * `sim/sopro_baixo`: onda e mola, sem tranco).
 */
export const GLSL_VENTO_PORTE = `${GLSL_SOPRO}${GLSL_SOPRO_BAIXO}uniform float uVentoBase;
uniform vec4 uRajadas[${RAJADAS_MAX}];
uniform vec4 uBrisas[${BRISAS_MAX}];
float rajadaEm(vec2 p) {
  float soma = 0.0;
  for (int i = 0; i < ${RAJADAS_MAX}; i++) {
    vec4 b = uRajadas[i];
    // D-L8: banda parada (força 0) não soma nada; pula o exp por vértice.
    // L1.12b: as vivas vêm juntas no começo (sim/vagas), então a primeira
    // vazia encerra o laço (as seguintes também são vazias).
    if (b.y <= 0.0) break;
    float q = dot(p, b.zw) - b.x;
    soma += b.y * exp(-q * q);
  }
  return min(soma, ${RAJADA_TETO.toFixed(3)});
}
${GLSL_RESPOSTA_ALTURA}${GLSL_VENTO_FORTE}float ventoPorte(vec2 p, float fase, float ritmo, float altura) {
  float vFundo = clamp(uVentoBase / ${BRISA_CHEIA.toFixed(3)}, 0.0, 1.0);
  float vForte = clamp((uVentoBase - ${FORTE_FAIXA[0].toFixed(3)}) / ${(FORTE_FAIXA[1] - FORTE_FAIXA[0]).toFixed(3)}, 0.0, 1.0);
  float vBrisa = clamp(brisaResposta(p, altura), -${BRISA_RESPOSTA_TETO.toFixed(3)}, ${BRISA_RESPOSTA_TETO.toFixed(3)}) * vFundo;
  float vRajada = rajadaEm(p);
  float vVaivem = 0.5 + 0.5 * sin(uVentoTime * ritmo + fase);
  float vTremor = sin(uVentoTime * 7.3 + fase * 3.1);
  return vFundo * ${BRISA_REPOUSO.toFixed(3)}
    + vBrisa
    + vRajada * (${RAJADA_DEITA.toFixed(3)} + ${RAJADA_BALANCO.toFixed(3)} * vVaivem)
    + (vForte > 0.0 ? vForte * (${FORTE_INCLINA.toFixed(3)} + ${FORTE_ONDAS.toFixed(3)} * ondasDoForte(p, altura) + ${FORTE_PROPRIO.toFixed(3)} * vVaivem) : 0.0)
    + (0.015 * (abs(vBrisa) + vRajada) + 0.05 * vForte) * vTremor;
}
float ventoPorte(vec2 p, float fase, float ritmo) {
  float vR = ${BRISA_RITMO_REF.toFixed(3)} / max(ritmo, 0.01);
  return ventoPorte(p, fase, ritmo, vR * vR);
}
`;
