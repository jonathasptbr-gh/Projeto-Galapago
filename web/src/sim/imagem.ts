/**
 * OPÇÃO DE IMAGEM (decisão do operador, 2026-12-14) —
 * lógica pura, sem DOM nem `three`.
 *
 * - **Normal**: o padrão; o quadro de sempre.
 * - **Pixel 1/3**: a cena num alvo de 1/3 da resolução, ampliada sem
 *   suavização (`estilo_imagem.ts`). Fora do menu; os testes a ligam por
 *   `__GALAPAGO__.imagem.aplicar`.
 */

export type NomeImagem = 'normal' | 'pixel3';

/** Escala do alvo do pixel (% do buffer do perfil). */
export const ESCALA_PIXEL = 100 / 3;

/**
 * Degraus da câmera do pixel (cintilação no giro e no zoom). O alvo pequeno é
 * desenhado com o giro, a inclinação e a altura da vista em degraus; o passe
 * final leva a imagem até a câmera de verdade por uma transformação afim (a
 * do plano do chão), então o movimento na tela continua liso e os texels só
 * trocam de conteúdo no degrau.
 */
export const DEGRAUS_PIXEL = {
  /** Giro (yaw), em radianos: 1,5°. */
  giro: (1.5 * Math.PI) / 180,
  /** Inclinação (pitch), em radianos: 1°. */
  inclinacao: (1 * Math.PI) / 180,
  /** Altura da vista: degraus geométricos de 10%. */
  zoom: 1.1,
  /** Só troca de degrau quando o valor passa desta fração do degrau (histerese). */
  folga: 0.75,
} as const;

/** Diferença de ângulos em (−π, π]. */
export function difAngulo(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/** O ângulo `de` a caminho de `para` pelo lado mais curto, em `dt` s, com constante de tempo `tau` (s). */
export function virarPara(de: number, para: number, dt: number, tau: number): number {
  return de + difAngulo(para, de) * (1 - Math.exp(-dt / tau));
}

/**
 * Ângulo em degraus de `passo`, com histerese: fica no degrau `atual` até o
 * valor se afastar mais de `folga × passo` dele. `atual = null`: o degrau mais perto.
 */
export function anguloEmDegrau(valor: number, atual: number | null, passo: number, folga: number = DEGRAUS_PIXEL.folga): number {
  if (atual !== null && Math.abs(difAngulo(valor, atual)) <= folga * passo) return atual;
  return Math.round(valor / passo) * passo;
}

/**
 * Altura da vista em degraus geométricos (`razao`), sempre ≥ `altura` (o alvo
 * cobre a tela toda). Fica no degrau `atual` enquanto ele cobre a altura e não
 * passa de `razao^(1+folga)` vezes ela.
 */
export function alturaEmDegrau(altura: number, atual: number | null, razao: number = DEGRAUS_PIXEL.zoom, folga: number = DEGRAUS_PIXEL.folga): number {
  if (atual !== null && atual >= altura && atual <= altura * Math.pow(razao, 1 + folga)) return atual;
  const k = Math.ceil(Math.log(altura) / Math.log(razao) - 1e-9);
  return Math.pow(razao, k);
}

/**
 * Trava uma coordenada na grade de texels: o índice inteiro do texel, a
 * posição travada e o quanto ela andou para trás em texels (0–1).
 */
export function travarNaGrade(pos: number, texel: number): { travada: number; resto: number; indice: number } {
  const t = pos / texel;
  const indice = Math.floor(t);
  const resto = t - indice;
  return { travada: indice * texel, resto, indice };
}

/**
 * Afim 2D que leva três pontos `de` em três pontos `para`: `para = M·de + t`,
 * com `M = [a, b; c, d]` (linhas). `null` se os pontos de origem são colineares.
 */
export function afimDeTresPontos(
  de: readonly [number, number][],
  para: readonly [number, number][]
): { a: number; b: number; c: number; d: number; tx: number; ty: number } | null {
  const [s0, s1, s2] = de;
  const [r0, r1, r2] = para;
  const sx1 = s1[0] - s0[0], sy1 = s1[1] - s0[1];
  const sx2 = s2[0] - s0[0], sy2 = s2[1] - s0[1];
  const det = sx1 * sy2 - sx2 * sy1;
  if (Math.abs(det) < 1e-12) return null;
  const rx1 = r1[0] - r0[0], ry1 = r1[1] - r0[1];
  const rx2 = r2[0] - r0[0], ry2 = r2[1] - r0[1];
  // M · [s1−s0, s2−s0] = [r1−r0, r2−r0]  ⇒  M = R · S⁻¹
  const i00 = sy2 / det, i01 = -sx2 / det, i10 = -sy1 / det, i11 = sx1 / det;
  const a = rx1 * i00 + rx2 * i10;
  const b = rx1 * i01 + rx2 * i11;
  const c = ry1 * i00 + ry2 * i10;
  const d = ry1 * i01 + ry2 * i11;
  return { a, b, c, d, tx: r0[0] - (a * s0[0] + b * s0[1]), ty: r0[1] - (c * s0[0] + d * s0[1]) };
}
