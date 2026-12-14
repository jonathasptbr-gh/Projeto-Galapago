/**
 * PÊNDULO DAS CORTINAS DO SALGUEIRO (T2b, operador 2026-12-14) — LÓGICA PURA.
 *
 * As cortinas de raminhos do salgueiro pendem do arco do galho e balançam
 * como pêndulo, mais soltas que a copa comum (que anda como peça única,
 * `world.makeLeafMaterial`). A conta usa o vento por porte do V1
 * (`sim/vento_porte.totalDoVento`: o sopro de brisa e a rajada que passam
 * pela árvore — os mesmos da grama, V2/V2b —, vento forte e tremor) com o
 * porte da cortina: a ponta de uma cortina de comprimento `ℓ` anda
 * `flexivel · ℓ · total` (até `teto`), com o ritmo do pêndulo
 * (`ritmo / √ℓ`: cortina longa é mais lenta). Cada ponto da cortina gira em
 * volta de onde ela pende: anda em proporção à queda `d` abaixo dele
 * (`d / ℓ`) e sobe `x² / 2d` (o arco do pêndulo).
 *
 * Unidades: as da malha (a instância escala depois). A queda, o comprimento
 * e a fase de cada vértice vêm do asset (`p` da malha, gerado pela oficina,
 * `tools/flora/geometry.mjs`), atributo `aPendulo` no jogo.
 */
import { GLSL_VENTO_PORTE, totalDoVento, type Porte } from './vento_porte';

/** O porte da cortina: bem mais solta que a copa e que o capim, ritmo de pêndulo. */
export const PORTE_CORTINA: Porte = { flexivel: 0.15, teto: 0.8, ritmo: 1.6 };

/** Deslocamento horizontal (no rumo do vento) e subida de um ponto da cortina. */
export function balancoDaCortina(
  queda: number,
  comprimento: number,
  forca: number,
  tempo: number,
  ao: number,
  fase: number,
  rajada = 0,
  brisa = 0,
): { x: number; y: number } {
  if (!(queda > 0)) return { x: 0, y: 0 };
  const l = Math.max(comprimento, 0.1);
  const total = totalDoVento(forca, tempo, ao, fase, PORTE_CORTINA.ritmo / Math.sqrt(l), rajada, brisa);
  const ponta = Math.max(-PORTE_CORTINA.teto, Math.min(PORTE_CORTINA.teto, PORTE_CORTINA.flexivel * l * total));
  const x = (ponta * Math.min(queda, l)) / l;
  return { x, y: (x * x) / (2 * Math.max(queda, 0.05)) };
}

const f3 = (n: number): string => n.toFixed(3);

/**
 * Declarações do topo do vertex shader (uniformes do vento por porte, a função
 * dele com os sopros de brisa e as bandas de rajada do V2/V2b — os mesmos
 * que deitam a grama — e o atributo).
 */
export const GLSL_PENDULO_TOPO = `uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform float uVentoForca;
attribute vec3 aPendulo;
${GLSL_VENTO_PORTE}`;

/**
 * O trecho do corpo (depois do balanço rígido da copa): `dirCopa` é o rumo do
 * vento no espaço local, já calculado pela copa.
 */
export const GLSL_PENDULO_CORPO = `
      #ifdef USE_INSTANCING
      if (aPendulo.x > 0.0) {
        float pendL = max(aPendulo.y, 0.1);
        vec3 pendBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        float pendFase = aPendulo.z + pendBase.x * 0.5 + pendBase.z * 0.37;
        float pendTotal = ventoPorte(pendBase.xz, pendFase, ${f3(PORTE_CORTINA.ritmo)} / sqrt(pendL));
        float pendPonta = clamp(${f3(PORTE_CORTINA.flexivel)} * pendL * pendTotal, -${f3(PORTE_CORTINA.teto)}, ${f3(PORTE_CORTINA.teto)});
        float pendX = pendPonta * min(aPendulo.x, pendL) / pendL;
        transformed.xz += dirCopa * pendX;
        transformed.y += pendX * pendX / (2.0 * max(aPendulo.x, 0.05));
      }
      #endif`;
