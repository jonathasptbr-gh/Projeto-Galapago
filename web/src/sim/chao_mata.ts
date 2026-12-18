/**
 * FL1 — SUB-BOSQUE: A MATA COM CHÃO VIVO (operador, 2026-12-18; conceito em
 * `docs/conceito/mundo.md#sub-bosque-fl1--conceito-fechado-2026-12-18`).
 *
 * O chão da mata ganha uma camada A MAIS por cima do de hoje, com as plantas
 * que já existem (samambaia, planta do sub-bosque, moitas da F2, mirtilo,
 * morango, a moita da beira e as flores e a folhagem rasteira do cenário
 * vivo), em mais tamanhos (também menores) e **espalhada por igual** (sem
 * colônia nem mancha: escolha do operador). Na beira dos rios, mais moitas, e
 * menores.
 *
 * O fator é a quantidade do chão em relação ao de hoje: 1× é o de hoje,
 * idêntico (a camada a mais não existe); 2× (o padrão) e 3× somam 1 e 2 vezes
 * a camada. Troca pelo botão SUB-BOSQUE em ⚙ › TESTES DA VERSÃO (recarrega o
 * jogo), pelo `?subBosque=1|2|3` ou pela preferência guardada. O Worker do
 * preparo recebe o mesmo valor numa mensagem (`{ fatorChaoMata }`) logo que
 * nasce, então o plano dele e o da thread principal batem.
 *
 * Puro: um valor de módulo, lido por `flora_plano`, `beira_plantas` e
 * `cenario_vivo`. Quem troca o valor depois de a flora planejada precisa
 * recarregar (as memórias de chunk e da beira não sabem do fator).
 */

/** Os fatores do botão (1× = o chão de antes do FL1). */
export const FATORES_CHAO_MATA = [1, 2, 3] as const;
/** O padrão do FL1: ~2× o chão de hoje. */
export const FATOR_CHAO_MATA_PADRAO = 2;
/** Parâmetro da URL e chave da preferência. */
export const PARAM_CHAO_MATA = 'subBosque';
export const CHAVE_CHAO_MATA = 'galapago-teste-sub-bosque';

/** O fator vigente (lido no planejamento). */
export const CHAO_MATA = { fator: FATOR_CHAO_MATA_PADRAO as number };

/** Um fator válido (1 a 3, inteiro) ou `null`. */
export function lerFatorChaoMata(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.').replace(/x$/i, '')) : Number.NaN;
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= 1 && r <= 3 ? r : null;
}

export function definirFatorChaoMata(v: unknown): void {
  CHAO_MATA.fator = lerFatorChaoMata(v) ?? FATOR_CHAO_MATA_PADRAO;
}

/** URL vence a preferência; senão o padrão. */
export function fatorChaoMataInicial(busca: string, salvo: string | null): number {
  return lerFatorChaoMata(new URLSearchParams(busca).get(PARAM_CHAO_MATA)) ?? lerFatorChaoMata(salvo) ?? FATOR_CHAO_MATA_PADRAO;
}

/** 1 → 2 → 3 → 1. */
export function proximoFatorChaoMata(f: number): number {
  const i = FATORES_CHAO_MATA.indexOf((lerFatorChaoMata(f) ?? FATOR_CHAO_MATA_PADRAO) as 1 | 2 | 3);
  return FATORES_CHAO_MATA[(i + 1) % FATORES_CHAO_MATA.length];
}

/** Quantas camadas a mais o fator pede (0 no 1×). */
export function camadasExtras(fator = CHAO_MATA.fator): number {
  return Math.max(0, (lerFatorChaoMata(fator) ?? FATOR_CHAO_MATA_PADRAO) - 1);
}

// --- a camada a mais da flora (`flora_plano`) ----------------------------------

/**
 * Chance por célula de 1 u da mata, POR CAMADA, de uma planta a mais, na
 * densidade do sub-bosque do jogo (0,5; segue a densidade). Medida para a
 * camada somar ~o chão de hoje nas células de floresta (~0,07 planta por
 * célula: samambaia, sub-bosque e moitas da F2; `tests/fl1_chao_mata`).
 */
export const CHANCE_EXTRA_CELULA = 0.075;

/**
 * O que a camada põe, em peso: as plantas que já existem. `f2` são as moitas
 * que o chunk já tem (`especiesDoBloco`); `mirtilo` e `morango`, as plantas
 * pequenas de chão da F2.
 */
export const MISTURA_EXTRA: ReadonlyArray<readonly ['samambaia' | 'sub_bosque' | 'f2' | 'mirtilo' | 'morango', number]> = [
  ['samambaia', 0.26],
  ['sub_bosque', 0.3],
  ['f2', 0.14],
  ['mirtilo', 0.16],
  ['morango', 0.14],
];

/**
 * Escala da camada a mais: o mesmo teto de hoje, o piso mais baixo (plantas
 * menores, as novas no chão da mata) e a altura variando à parte da largura.
 */
export const ESCALA_EXTRA: Readonly<Record<'samambaia' | 'sub_bosque', readonly [number, number]>> = {
  samambaia: [0.3, 1.0],
  sub_bosque: [0.3, 1.15],
};
/** Moitas da F2 na camada a mais: × esta faixa da escala da espécie. */
export const ESCALA_EXTRA_F2: readonly [number, number] = [0.5, 1.0];
/** Altura ÷ largura da planta a mais: [mín, máx]. */
export const ALTURA_EXTRA: readonly [number, number] = [0.8, 1.25];

/** Os biomas de mata (o chão vegetado de baixo das árvores). */
export const BIOMAS_MATA: ReadonlySet<string> = new Set(['floresta', 'margem', 'pantano']);
/** A margem e o pântano só contam como mata com o clima de mata (`mataEm`) a partir disto. */
export const MATA_MINIMA = 0.5;

// --- a beira dos rios (`beira_plantas`) -----------------------------------------

/**
 * Moita da beira a mais, POR CAMADA: chance no ponto da grade da beira que não
 * teve planta, numa colônia mais larga que a de hoje (a moita aparece em mais
 * trechos do rio), no campo e também na mata (hoje só no campo aberto).
 */
export const BEIRA_EXTRA = {
  /** Chance-base por ponto e por camada (× colônia × faixa). */
  chance: 0.13,
  /** Colônia larga: a rampa do ruído de ~5 u (a de hoje é 0,26–0,42). */
  colonia: [0.1, 0.3] as const,
  /** Na mata a moita a mais fica um pouco mais rara que no campo. */
  naMata: 0.7,
  /** Escala das moitas a mais (as de hoje: 0,8–1,25): menores. */
  escala: [0.45, 0.85] as const,
};

// --- flores e folhagem rasteira (`cenario_vivo`) ----------------------------------

/**
 * Plantas rasteiras a mais por célula de mata do cenário vivo (5 m), POR
 * CAMADA, × `plantas_x` da estação: espalhadas na célula inteira (não em
 * mancha), menores que as da mancha.
 */
export const RASTEIRA_EXTRA = {
  porCelula: 2.2,
  /** Tamanho da flor e da folhagem (as da mancha: 0,07–0,11 e 0,14–0,26). */
  flor: [0.05, 0.1] as const,
  folhagem: [0.08, 0.22] as const,
};
