/**
 * PÊNDULO DAS CORTINAS DO SALGUEIRO (T2b, operador 2026-12-14) — LÓGICA PURA.
 *
 * As cortinas de raminhos do salgueiro pendem do arco do galho e balançam
 * como pêndulo, mais soltas que a copa comum (que anda como peça única,
 * `world.makeLeafMaterial`). O vento das mechas vem do campo das árvores
 * (`sim/vento_arvores`, `dobraCortina`: rajada + parte forte + brisa,
 * acumulado) com o porte da cortina: a ponta de uma cortina de comprimento
 * `ℓ` anda `flexivel · ℓ · vento` (até `teto`), com o ritmo do pêndulo
 * (`ritmo / √ℓ`: cortina longa é mais lenta). Cada ponto da cortina gira em
 * volta de onde ela pende: anda pelo peso `(d / ℓ)^PENDULO_EXPOENTE` da queda
 * `d` abaixo do galho e sobe `⅔ · x² / d` (o arco do pêndulo).
 *
 * AC12 (operador, 2026-12-17: "as folhas penduradas reagem muito pouco"):
 * - **vaivém sempre vivo**: por cima da inclinação, a
 *   ponta vai e VOLTA no ritmo do pêndulo com a amplitude
 *   `PENDULO_CALMA + PENDULO_GANHO × vento` (fração de ℓ), em que o vento é o
 *   da cortina + o sopro do bote. Devagar e
 *   curto na brisa; largo, e com um segundo harmônico mais rápido, na rajada
 *   e no sopro. Cada mecha tem a sua fase (atraso entre elas);
 * - **sopro do bote** (`pendSopro`): a mecha é empurrada para FORA da
 *   linha do bote (o rumo do sopro, não o do vento), com a onda do B38
 *   (crista e balanço de volta) ATRASADA por mecha, então
 *   as cortinas não andam juntas.
 * O deslocamento todo (vento + sopro) fica no `teto` (a folga do recorte,
 * `recorte_flora`). A conta mora só no shader (`GLSL_PENDULO_FUNCOES` e
 * `GLSL_PENDULO_CORPO`), gerada destas constantes.
 *
 * Unidades: as da malha (a instância escala depois). A queda, o comprimento
 * e a fase de cada vértice vêm do asset (`p` da malha, gerado pela oficina,
 * `tools/flora/geometry.mjs`), atributo `aPendulo` no jogo.
 */
import type { Porte } from './vento_porte';
import { SOPROS_ANTES_CORTINA } from './vento_arvores';
import {
  SOPRO_ARRANQUE, SOPRO_CRISTA, SOPRO_FIM, SOPRO_FREIO, SOPRO_VIDA, SOPRO_VOLTA, SOPRO_VOLTA_ATRAS,
} from './sopro';

/**
 * O porte da cortina: bem mais solta que a copa e que o capim, ritmo de
 * pêndulo. B50c (TG1: "pêndulo mais longo, mais leve e menos duro"): mais
 * solta (0,15 → 0,18) e mais lenta (ritmo 1,6 → 1,15: pêndulo longo).
 */
export const PORTE_CORTINA: Porte = { flexivel: 0.18, teto: 0.8, ritmo: 1.15 };

/** AC12: amplitude do vaivém (fração de ℓ) na calmaria e o ganho por vento. */
export const PENDULO_CALMA = 0.045;
export const PENDULO_GANHO = 0.2;
/** O vento do vaivém tem teto (rajada + forte + sopro). */
export const PENDULO_VENTO_TETO = 1.8;
/** Peso do sopro do bote no vento do vaivém. */
export const PENDULO_PESO_SOPRO = 0.6;
/** Segundo harmônico (mais rápido), só com vento: fração da amplitude por vento. */
export const PENDULO_HARMONICO = 0.15;
/** Sopro do bote na mecha: ponta (fração de ℓ) por força. */
export const PENDULO_SOPRO = 0.12;
/** Atraso (s) da onda do sopro entre as mechas: de `[0]` a `[0] + [1]`. */
export const PENDULO_ATRASO: readonly [number, number] = [0.05, 0.3];
/** B50: o atraso de fase (rad) do vaivém do galho até a ponta da mecha. */
export const PENDULO_ATRASO_PONTA = 0.9;
/**
 * B50c: o expoente do peso ao longo da mecha (`t^e`): 2 era a parábola, que
 * deixava o terço de cima quase parado; 1,4 leva o balanço do galho até a
 * ponta fina, crescendo para baixo.
 */
export const PENDULO_EXPOENTE = 1.4;

const f3 = (n: number): string => n.toFixed(3);
const f4 = (n: number): string => n.toFixed(4);

/**
 * AC12: o sopro do bote com a idade ATRASADA (a mesma conta de `soproEm`,
 * `sim/sopro`, com `idade − atraso`). Vai junto do corpo do pêndulo, uma
 * vez por programa (o `pendulo_view` põe antes do `main`).
 */
export const GLSL_PENDULO_FUNCOES = `
uniform vec4 uSoproAntes[${2 * SOPROS_ANTES_CORTINA}];
vec2 pendSoproDe(vec4 s0, vec4 s1, vec2 p, float atraso) {
  float idade = s1.x - atraso;
  if (s1.y <= 0.0 || idade < 0.0 || idade >= ${f4(SOPRO_VIDA)}) return vec2(0.0);
  vec2 sa = s0.xy;
  vec2 sab = s0.zw - sa;
  float st = clamp(dot(p - sa, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);
  vec2 sd = p - (sa + sab * st);
  float sr = length(sd);
  if (sr > s1.z || sr < 1e-3) return vec2(0.0);
  float sf = ${f4(SOPRO_FREIO)} * log(max(1.0 + ${(SOPRO_ARRANQUE / SOPRO_FREIO).toFixed(6)} * idade, 1.0));
  float sq = (sr - sf) / ${f4(SOPRO_CRISTA)};
  float sq2 = (sr - sf + ${f4(SOPRO_VOLTA_ATRAS)}) / ${f4(SOPRO_CRISTA)};
  float sOnda = exp(-sq * sq) - ${f4(SOPRO_VOLTA)} * exp(-sq2 * sq2);
  float sk = s1.y * sOnda * (1.0 - smoothstep(${f4(0.35 * SOPRO_FIM)}, ${f4(SOPRO_FIM)}, sf))
    * (1.0 - smoothstep(0.55 * s1.z, s1.z, sr));
  return sd / sr * sk;
}
// B50e: o sopro novo soma aos que perderam a vaga (sim/vento_arvores, herdar): a onda deles não some no meio.
vec2 pendSopro(vec2 p, float atraso) {
  vec2 s = pendSoproDe(uSopro[0], uSopro[1], p, atraso);
${Array.from({ length: SOPROS_ANTES_CORTINA }, (_, k) => `  if (uSoproAntes[${2 * k + 1}].y > 0.0) s += pendSoproDe(uSoproAntes[${2 * k}], uSoproAntes[${2 * k + 1}], p, atraso);`).join('\n')}
  return s;
}
`;

/**
 * O trecho do corpo (depois do balanço rígido da copa): `dirCopa` é o rumo do
 * vento no espaço local e `rotCopa` a rotação × escala da instância, já
 * calculados pela copa.
 */
export const GLSL_PENDULO_CORPO = `
      #ifdef USE_INSTANCING
      if (aPendulo.x > 0.0) {
        float pendL = max(aPendulo.y, 0.1);
        vec3 pendBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        float pendFase = aPendulo.z + pendBase.x * 0.5 + pendBase.z * 0.37;
        float pendW = ${f3(PORTE_CORTINA.ritmo)} / sqrt(pendL);
        // B50c: o vento das mechas vem do campo (sim/vento_arvores): a mesma
        // leitura da copa (dobraDaArvore, logo acima), acumulado — sobe com a
        // rajada e volta devagar (a resistência do ar na mecha leve).
        float pendTotal = dobraCortina;
        // AC12: o vaivém sempre vivo, com amplitude pelo vento (rajada + forte + sopro).
        float pendAtraso = ${f4(PENDULO_ATRASO[0])} + ${f4(PENDULO_ATRASO[1])} * fract(aPendulo.z * 0.15915);
        vec2 pendSoproW = pendSopro(pendBase.xz, pendAtraso);
        float pendV = min(${f3(PENDULO_VENTO_TETO)}, dobraCortina + ${f3(PENDULO_PESO_SOPRO)} * length(pendSoproW));
        float pendAmp = ${f4(PENDULO_CALMA)} + ${f4(PENDULO_GANHO)} * pendV;
        float pendH = ${f3(PENDULO_HARMONICO)} * min(1.0, pendV);
        // B50: a fase que atrasa até a ponta; B50c: o peso t^${PENDULO_EXPOENTE} (era t²) leva o balanço à ponta fina.
        float pendT = min(aPendulo.x, pendL) / pendL;
        float pendFaseV = pendFase - ${f4(PENDULO_ATRASO_PONTA)} * pendT;
        float pendVai = pendAmp * (sin(uVentoTime * pendW + pendFaseV) + pendH * sin(uVentoTime * pendW * 2.7 + pendFaseV * 1.7)) / (1.0 + pendH);
        float pendPonta = ${f3(PORTE_CORTINA.flexivel)} * pendL * pendTotal + pendL * pendVai;
        // O sopro: para fora da linha do bote (mundo → local da instância).
        vec3 pendSoproM = vec3(pendSoproW.x, 0.0, pendSoproW.y) * (${f4(PENDULO_SOPRO)} * pendL);
        vec2 pendSoproL = vec2(dot(rotCopa[0], pendSoproM) / max(dot(rotCopa[0], rotCopa[0]), 1e-6),
          dot(rotCopa[2], pendSoproM) / max(dot(rotCopa[2], rotCopa[2]), 1e-6));
        vec2 pendDesl = dirCopa * pendPonta + pendSoproL;
        float pendDl = length(pendDesl);
        if (pendDl > ${f3(PORTE_CORTINA.teto)}) pendDesl *= ${f3(PORTE_CORTINA.teto)} / pendDl;
        pendDesl *= pow(max(pendT, 0.0), ${f4(PENDULO_EXPOENTE)});
        transformed.xz += pendDesl;
        float pendX = length(pendDesl);
        transformed.y += 0.6667 * pendX * pendX / max(aPendulo.x, 0.05);
      }
      #endif`;
