/**
 * OPÇÃO DE IMAGEM (decisão do operador, 2026-12-14, sobre o estudo PX) —
 * lógica pura, sem DOM nem `three`.
 *
 * - **Normal**: o padrão; o quadro de sempre.
 * - **Pixel 1/3**: a cena num alvo de 1/3 da resolução, ampliada sem
 *   suavização (`estilo_imagem.ts`).
 * - **Automática** (D-L2 do RV-D): DPR com teto no `devicePixelRatio` da tela
 *   e a escala de render baixando quando o FPS médio fica abaixo de ~45 por
 *   alguns segundos, até a meia resolução suavizada, e voltando quando sobra.
 *   Não troca ALTA/MÉDIA/BAIXA nem a densidade da grama: só a escala.
 *
 * A escolha fica no aparelho (`galapago-imagem`); sem escolha, Normal.
 */

export type NomeImagem = 'normal' | 'pixel3' | 'auto';

export const CHAVE_IMAGEM = 'galapago-imagem';

export const ROTULO_IMAGEM: Readonly<Record<NomeImagem, string>> = {
  normal: 'NORMAL',
  pixel3: 'PIXEL 1/3',
  auto: 'AUTOMÁTICA',
};

const ORDEM: readonly NomeImagem[] = ['normal', 'pixel3', 'auto'];

/** A escolha salva; qualquer outra coisa (ou nada) é Normal. */
export function imagemInicial(salvo: string | null): NomeImagem {
  return salvo === 'pixel3' || salvo === 'auto' ? salvo : 'normal';
}

/** O botão das opções: NORMAL → PIXEL 1/3 → AUTOMÁTICA → NORMAL. */
export function proximaImagem(n: NomeImagem): NomeImagem {
  return ORDEM[(ORDEM.indexOf(n) + 1) % ORDEM.length];
}

/** Escala do alvo do pixel (% do buffer do perfil). */
export const ESCALA_PIXEL = 100 / 3;

/**
 * DPR da Automática: o do perfil, com teto no da tela (desenhar 2 pixels por
 * pixel CSS numa tela de DPR 1 é trabalho que não aparece). Nunca abaixo de 1.
 */
export function dprAuto(dprPerfil: number, dprTela: number): number {
  const tela = Number.isFinite(dprTela) && dprTela > 0 ? dprTela : 1;
  return Math.max(1, Math.min(dprPerfil, tela));
}

/** Degraus da escala de render da Automática (%): do cheio à meia resolução. */
export const ESCALAS_AUTO: readonly number[] = [100, 85, 70, 50];

export const AUTO = {
  /** Abaixo disto o quadro está pesado. */
  fpsBaixo: 45,
  /** A partir disto sobra (perto do teto de 60 da tela). */
  fpsSobra: 56,
  /** Segundos seguidos abaixo de `fpsBaixo` para descer um degrau. */
  segundosBaixo: 3,
  /** Segundos seguidos com sobra para tentar subir um degrau. */
  segundosSobra: 8,
  /** Depois de cada troca, segundos ignorando o FPS (o alvo é refeito). */
  assentar: 2,
  /** Subiu e caiu de volta em menos que isto: a próxima subida espera o dobro. */
  recaida: 12,
  /** Teto da espera para subir, com as recaídas. */
  sobraMax: 64,
} as const;

export interface EstadoAuto {
  /** Índice em `ESCALAS_AUTO`. */
  degrau: number;
  /** Segundos seguidos abaixo de `fpsBaixo`. */
  abaixo: number;
  /** Segundos seguidos com sobra. */
  sobra: number;
  /** Segundos que ainda faltam para voltar a ouvir o FPS. */
  assentar: number;
  /** Espera atual para subir (cresce com as recaídas). */
  esperaSubir: number;
  /** Segundos desde a última subida (`Infinity` se não subiu). */
  desdeSubida: number;
}

export function estadoAutoInicial(): EstadoAuto {
  return { degrau: 0, abaixo: 0, sobra: 0, assentar: AUTO.assentar, esperaSubir: AUTO.segundosSobra, desdeSubida: Infinity };
}

export function escalaAuto(e: EstadoAuto): number {
  return ESCALAS_AUTO[e.degrau];
}

/**
 * Um passo da Automática: `fps` é o FPS médio de uma janela de `dt` segundos.
 * Devolve o estado novo (não muda o de entrada). Determinística.
 *
 * Histerese: desce com `segundosBaixo` seguidos abaixo de 45 e sobe só com
 * `esperaSubir` seguidos de sobra (≥ 56); entre 45 e 56 fica onde está. Se
 * subir e cair de volta logo (`recaida`), a próxima subida espera o dobro —
 * o aparelho que não aguenta o degrau de cima não fica pulando.
 */
export function passoAuto(e: EstadoAuto, fps: number, dt: number): EstadoAuto {
  const s = { ...e };
  if (!(dt > 0) || !Number.isFinite(fps)) return s;
  s.desdeSubida += dt;
  if (s.assentar > 0) {
    s.assentar = Math.max(0, s.assentar - dt);
    return s;
  }
  s.abaixo = fps < AUTO.fpsBaixo ? s.abaixo + dt : 0;
  s.sobra = fps >= AUTO.fpsSobra ? s.sobra + dt : 0;
  const ultimo = ESCALAS_AUTO.length - 1;
  if (s.abaixo >= AUTO.segundosBaixo && s.degrau < ultimo) {
    if (s.desdeSubida < AUTO.recaida) s.esperaSubir = Math.min(AUTO.sobraMax, s.esperaSubir * 2);
    s.degrau++;
    s.abaixo = 0;
    s.sobra = 0;
    s.assentar = AUTO.assentar;
    s.desdeSubida = Infinity;
  } else if (s.sobra >= s.esperaSubir && s.degrau > 0) {
    s.degrau--;
    s.abaixo = 0;
    s.sobra = 0;
    s.assentar = AUTO.assentar;
    s.desdeSubida = 0;
  } else if (Number.isFinite(s.desdeSubida) && s.desdeSubida >= AUTO.recaida && s.esperaSubir > AUTO.segundosSobra && s.abaixo === 0 && s.sobra > 0) {
    // Ficou de pé no degrau de cima: a espera volta ao normal aos poucos.
    s.esperaSubir = Math.max(AUTO.segundosSobra, s.esperaSubir / 2);
    s.desdeSubida = Infinity;
  }
  return s;
}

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
function difAngulo(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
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
