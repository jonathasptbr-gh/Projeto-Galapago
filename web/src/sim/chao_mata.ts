/**
 * FL1 — SUB-BOSQUE: A MATA COM CHÃO VIVO (operador, 2026-12-18; guia em
 * `docs/guias/flora.md#chão-da-mata`).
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
 * densidade do sub-bosque do jogo (0,5; segue a densidade). Com a mistura
 * da R27, cada camada soma, com a moita da mata, ~1,6 vez o chão do 1× nas
 * células de floresta (`tests/fl1_chao_mata`).
 */
export const CHANCE_EXTRA_CELULA = 0.075;

/**
 * O que a camada põe, em peso (somam 1): as plantas que já existem. `f2` são
 * as moitas que o chunk já tem (`especiesDoBloco`); `mirtilo` e `morango`, as
 * plantas pequenas de chão da F2. FL1c (operador, 2026-12-18): a samambaia e
 * a folha larga (`sub_bosque`) ficam com METADE do que o FL1 somou (0,26 e
 * 0,30 → 0,13 e 0,15); a parte que sobra (`livre`) não põe planta nesta
 * grade — a principal da camada passa a ser a moita de esconder em touceiras
 * (`MOITA_MATA`, cartões da moita da beira). R27: a samambaia e a folha larga
 * caem de novo à metade, e as moitas pequenas ganham um pouco; B87: caem mais
 * um terço, que é da moita de esconder.
 */
export const MISTURA_EXTRA: ReadonlyArray<readonly ['samambaia' | 'sub_bosque' | 'f2' | 'mirtilo' | 'morango' | 'livre', number]> = [
  ['samambaia', 0.04],
  ['sub_bosque', 0.045],
  ['f2', 0.17],
  ['mirtilo', 0.16],
  ['morango', 0.14],
  ['livre', 0.445],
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

// --- FL1c, B87: a moita de esconder longe da água (`beira_plantas.moitasDaMata`) ------

/**
 * FL1c (operador, 2026-12-18, sobre a 0.1.180: "eu queria aqueles que se pode
 * esconder, aqueles que já eram nativos da beira dos rios, que tem o miolo
 * mais denso e folhas mais esparsas nas margens"): a moita da beira do RT2
 * (cartões da grama, miolo cheio e borda vazada; esconderijo) é a PRINCIPAL
 * da camada a mais da mata. Vem em TOUCEIRAS de 3 a 6, com clareiras entre
 * elas: uma grade de mundo de `grade` u, por camada; cada célula tem uma
 * touceira com chance `chance`, o centro sorteado no meio da célula (folga
 * `centro` de cada lado, então duas touceiras vizinhas ficam a ≥ 2 × folga ×
 * grade uma da outra) e as moitas num anel de até `anel` u em volta dele.
 * Tamanho de 0,45 a 1,25 (a do meio da touceira tende à maior): muitas cabem
 * a criatura. B87 (operador, 2026-12-23): também no campo, na borda da mata e
 * no pântano, em touceiras menores e mais esparsas, no lugar de parte das
 * samambaias e folhas largas. Fora da serra e longe da água (a beira tem as
 * suas). A camada 2 (3×) usa a grade deslocada de meia
 * célula. Abrigo (`mancha_contato`, espécie `moita_beira`) e sombra do sol
 * como as da beira.
 */
export const MOITA_MATA = {
  /** Lado da célula da grade das touceiras (u). */
  grade: 7,
  /** Chance de uma touceira por célula e por camada, na mata. */
  chance: 0.95,
  /** B87: a chance no campo, na borda da mata e no pântano aberto. */
  chanceAberto: 0.75,
  /** Folga do centro em cada lado da célula (fração): o centro cai em [folga, 1 − folga]. */
  centro: 0.3,
  /** Moitas por touceira na mata [mín, máx]. */
  porTouceira: [3, 6] as const,
  /** B87: e fora dela. */
  porTouceiraAberto: [2, 5] as const,
  /** Distância das moitas ao centro da touceira [mín, máx] (u, × o tamanho). */
  anel: [0.75, 1.55] as const,
  /** Tamanho (escala da moita da beira: raio 0,75 × escala; cartões 1,0–1,4 u × escala). */
  escala: [0.45, 1.25] as const,
  /** A do meio da touceira: no terço de cima. */
  escalaMeio: [0.85, 1.25] as const,
  /** Clima de mata (`mataEm`) no centro da touceira a partir do qual valem os números da mata. */
  mataMin: 0.5,
  /** Serra máxima: a moita não sobe a serra. */
  serraMax: 0.4,
  /** Distância mínima da linha d'água (u): fora da faixa das moitas da beira (`ALCANCE_ARBUSTO`). */
  longeAgua: 3.4,
} as const;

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
