/**
 * INCLINAÇÃO DA PLANTA BAIXA NO VENTO (R21, R2) — LÓGICA PURA.
 *
 * Antes, o vento empurrava cada vértice de lado, na horizontal: a planta
 * esticava de um lado e encolhia do outro, como borracha. Agora ela tomba em
 * volta do pé, como a árvore se inclina: o ângulo é o deslocamento da ponta
 * dividido pelo alcance da planta (a maior medida dela), e o alto gira um
 * pouco mais que o pé (`TOMBA_PE`), o que dá a curva da haste. Nenhum ponto
 * muda de distância ao pé.
 *
 * O fruto da moita usa a mesma conta com a mesma medida (`PLANTAS_F2`), no
 * ponto em que está preso: anda com o galho.
 */
import type { FormaF2 } from './flora_f2';
import { PORTES, type Porte } from './vento_porte';

/** A parte do ângulo que já vale no pé; o resto entra com a altura. */
export const TOMBA_PE = 0.6;

const f3 = (n: number): string => n.toFixed(3);

/** A medida de uma malha (escala 1, u) e o porte do vento dela. */
export interface MedidaPlanta {
  porte: Porte;
  altura: number;
  raio: number;
}

/**
 * As formas das moitas de fruto, medidas nas malhas da oficina: arbusto
 * (amora, framboesa, rosa-mosqueta; até ~1,6 × 1,0 u), perene (o azevinho, em
 * cone de ~1,8 × 0,75 u), baixo (mirtilo, ~0,45 × 0,35) e erva (haste fina).
 */
export const PLANTAS_F2: Readonly<Record<FormaF2, MedidaPlanta>> = {
  arbusto: { porte: PORTES.arbusto, altura: 1.45, raio: 1.0 },
  perene: { porte: PORTES.arbusto, altura: 1.6, raio: 0.75 },
  baixo: { porte: PORTES.sub_bosque, altura: 0.42, raio: 0.35 },
  erva: { porte: PORTES.ciperacea, altura: 0.9, raio: 0.3 },
};
const FORMAS: readonly FormaF2[] = ['arbusto', 'perene', 'baixo', 'erva'];

/** A maior escala vertical que o código do fruto guarda. */
const ESCALA_CHEIA = 8;

/**
 * O que o fruto da moita leva em `aBase.w`: negativo (positivo é a rigidez da
 * árvore, 0 é o fruto parado), com a forma na parte inteira e a escala
 * vertical da planta na fração.
 */
export function codigoDaPlanta(forma: FormaF2, escalaY: number): number {
  return -(FORMAS.indexOf(forma) + 1 + Math.min(Math.max(escalaY, 0) / ESCALA_CHEIA, 0.999));
}

/**
 * GLSL do vento da planta: declara `plantaFase` e `plantaVento` (o quanto a
 * ponta anda, u) a partir de `plantaBaseMundo` e `plantaAltura`.
 */
export function glslVentoDaPlanta(flexivel: string, teto: string, ritmo: string): string {
  return `float plantaFase = plantaBaseMundo.x * 0.5 + plantaBaseMundo.z * 0.37;
        float plantaVento = clamp(${flexivel} * plantaAltura * ventoPorte(plantaBaseMundo.xz, plantaFase, ${ritmo} / sqrt(plantaAltura), plantaAltura), -${teto}, ${teto});`;
}

/**
 * GLSL: `tombarPlanta(m, empurra, altura, alcance)` dá o deslocamento (mundo)
 * de um ponto `m` (relativo ao pé) da planta cuja ponta anda `empurra`.
 */
export const GLSL_TOMBA_PLANTA = `
vec3 tombarPlanta(vec3 m, vec2 empurra, float altura, float alcance) {
  float d = length(empurra);
  if (d < 1e-5) return vec3(0.0);
  float ang = d / alcance * (${f3(TOMBA_PE)} + ${f3(1 - TOMBA_PE)} * clamp(m.y / altura, 0.0, 1.0));
  vec3 k = vec3(empurra.y, 0.0, -empurra.x) / d;
  float c = 1.0 - cos(ang);
  return cross(k, m) * sin(ang) + (k * dot(k, m) - m) * c;
}
`;

const escolha = (de: (p: MedidaPlanta) => string): string =>
  FORMAS.slice(0, -1).map((f, i) => `plantaForma < ${f3(i + 1.5)} ? ${de(PLANTAS_F2[f])} : `).join('') + de(PLANTAS_F2[FORMAS[FORMAS.length - 1]]);

/**
 * GLSL (depois do `GLSL_VENTO_PORTE` e do `GLSL_TOMBA_PLANTA`):
 * `frutoDaPlanta(ponto, base, codigo)` é o deslocamento (mundo) do fruto preso
 * à moita de pé em `base`; `codigo` é o de `codigoDaPlanta`.
 */
export const GLSL_FRUTO_DA_PLANTA = `
vec3 frutoDaPlanta(vec3 ponto, vec3 plantaBaseMundo, float codigo) {
  float plantaForma = floor(-codigo);
  float plantaEscala = (-codigo - plantaForma) * ${f3(ESCALA_CHEIA)};
  // Porte (flexível, teto, ritmo) e medida (altura, alcance) da forma.
  vec3 plantaPorte = ${escolha((p) => `vec3(${f3(p.porte.flexivel)}, ${f3(p.porte.teto)}, ${f3(p.porte.ritmo)})`)};
  vec2 plantaMedida = ${escolha((p) => `vec2(${f3(p.altura)}, ${f3(Math.max(p.altura, p.raio))})`)};
  float plantaAltura = max(plantaMedida.x * plantaEscala, 0.05);
  ${glslVentoDaPlanta('plantaPorte.x', 'plantaPorte.y', 'plantaPorte.z')}
  vec2 plantaEmpurra = uVentoDir * plantaVento + soproPonta(plantaBaseMundo.xz, plantaAltura);
  return tombarPlanta(ponto - plantaBaseMundo, plantaEmpurra, plantaAltura, max(plantaMedida.y * plantaEscala, 0.05));
}
`;
