/**
 * BEIRA VIVA (R7, opção D do operador, 2026-12-14) — lógica pura.
 *
 * A linha d'água da água fixa é desenhada pelo contorno (`agua_margem`, A5c):
 * segue o macro-contorno do rio e fica parada. Aqui moram as duas regras que
 * a fazem viver, as MESMAS para a lâmina, o chão molhado, a lama e a flora:
 *
 * - **Micro-relevo** (`microRelevoEm`): um campo de alturas pequeno (±1–3 cm,
 *   ondas de ~0,3 a ~1,7 u) na faixa da margem. A linha d'água entra nas
 *   reentrâncias e recua nas pontas: anda `−micro ÷ inclinação` na
 *   horizontal. Amplitude e grão pela receita da margem (`receitaDaBeira`):
 *   o banco de cascalho é o mais forte e de grão fino, o brejo tem lóbulos
 *   largos, o gramado e a beira comum são fracos.
 * - **Mini-maré** (`mareEm`): o nível desenhado sobe e desce `MARE_AMP`
 *   (2 cm) num ciclo de `MARE_PERIODO` (11 s), com a fase andando ao longo
 *   da margem (~`MARE_ONDA` u) e uma segunda onda mais curta: trechos
 *   vizinhos não sobem juntos. Vale em toda a água, menor quanto mais parada
 *   (`fatorMare`: rio correndo > remanso/lago > brejo > poça = 0).
 *
 * O deslocamento horizontal da linha é `beiraAnda(subida, inclinação)`, com
 * teto. A maré alta (`avancoDaMareAlta`) é até onde a água chega: a planta de
 * terra nasce além dela.
 *
 * O ruído é o de valor com o hash inteiro da água (`aguaHash` do shader):
 * soma e conversão de inteiros são exatas, então o shader (GLSL em
 * `beira_viva_view.ts`) e esta conta dão o mesmo campo. Sem `Math.random`.
 * Só desenho e flora: nível, travessia, respingos e hidráulica não mudam.
 */

/** Amplitude da mini-maré (u) com fator 1 (rio correndo). Operador: ~2 cm. */
export const MARE_AMP = 0.02;
/** Ciclo da mini-maré (s). Operador: ~11 s. */
export const MARE_PERIODO = 11;
/** Comprimento (u) em que a fase da maré dá uma volta ao longo da margem. */
export const MARE_ONDA = 25;
/** Peso da onda principal e da curta (somam 1: o pico é `MARE_AMP × fator`). */
export const MARE_PESOS: readonly [number, number] = [0.72, 0.28];
/** Razão de frequência da onda curta (não comensurável: o padrão não se repete). */
export const MARE_RAZAO = 1.618;

/**
 * Inclinação mínima (subida por u) usada na conta da linha: no chão quase
 * plano 1 cm já andaria metros. Com 0,08, 1 cm anda 12,5 cm.
 */
export const INCL_MIN = 0.08;
/** Teto do avanço da linha terra adentro (u): a lâmina só vai até o anel seco. */
export const AVANCO_MAX = 0.4;
/**
 * Teto do recuo da linha água adentro (u). Mais baixo que o avanço: o fio
 * d'água estreito (garganta da laje) não pode secar no meio quando a maré
 * baixa recua as duas beiras (com 0,45 o fio de ~0,8 u se partia).
 */
export const RECUO_MAX = 0.2;

/** Micro-relevo: amplitude (u) da beira comum e os extremos. */
export const MICRO_COMUM = 0.012;
export const MICRO_MIN = 0.006;
export const MICRO_MAX = 0.03;
/** Ganho da soma das oitavas (−1..1 → ~P95 na amplitude) antes do grampo. */
export const MICRO_GANHO = 2.4;

/** Fator da maré: lago e remanso (água parada) e o resto do rio correndo. */
export const FATOR_LAGO = 0.5;
export const FATOR_REMANSO = 0.55;
/** Quanto o brejo (várzea / banhado) e a laje tiram da maré. */
export const BREJO_TIRA = 0.55;
export const LAJE_TIRA = 0.5;

const M = 1103515245;

/** Hash inteiro do canto `(ix, iz)` em [0, 1): o mesmo `aguaHash` do shader. */
export function beiraHash(ix: number, iz: number): number {
  const qx = (ix + 1048576) >>> 0, qz = (iz + 1048576) >>> 0;
  const ax = Math.imul(M, (qx >>> 1) ^ qz) >>> 0;
  const az = Math.imul(M, (qz >>> 1) ^ qx) >>> 0;
  const n = Math.imul(M, ax ^ (az >>> 3)) >>> 0;
  return (n >>> 8) / 16777216;
}

/** Ruído de valor (cúbico) com o hash da água: o mesmo `aguaRuido` do shader. */
export function beiraRuido(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = beiraHash(ix, iz), b = beiraHash(ix + 1, iz);
  const c = beiraHash(ix, iz + 1), d = beiraHash(ix + 1, iz + 1);
  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uz;
}

/** Escalas (1/u) das três oitavas do micro-relevo: ~1,7 u, ~0,7 u e ~0,33 u. */
export const MICRO_ESCALAS: readonly [number, number, number] = [0.6, 1.4, 3.0];
/** Pesos das oitavas no grão largo (brejo) e no fino (cascalho). */
export const MICRO_PESOS_LARGO: readonly [number, number, number] = [0.65, 0.25, 0.1];
export const MICRO_PESOS_FINO: readonly [number, number, number] = [0.2, 0.4, 0.4];

/**
 * Forma do micro-relevo em `(x, z)`, −1..1 (média zero), entre o grão largo
 * (`grao` 0) e o fino (1). As oitavas 2 e 3 giram (quebra a grade do ruído).
 */
export function formaMicro(x: number, z: number, grao: number): number {
  const [e1, e2, e3] = MICRO_ESCALAS;
  const o1 = beiraRuido(x * e1, z * e1);
  // mat2(0.8, 0.6, -0.6, 0.8) * p no GLSL (colunas): (0,8x − 0,6z, 0,6x + 0,8z).
  const rx = 0.8 * x - 0.6 * z, rz = 0.6 * x + 0.8 * z;
  const o2 = beiraRuido(rx * e2 + 3.1, rz * e2 + 3.1);
  const o3 = beiraRuido(rz * e3 + 7.7, -rx * e3 + 7.7);
  const g = Math.min(1, Math.max(0, grao));
  const w1 = MICRO_PESOS_LARGO[0] + (MICRO_PESOS_FINO[0] - MICRO_PESOS_LARGO[0]) * g;
  const w2 = MICRO_PESOS_LARGO[1] + (MICRO_PESOS_FINO[1] - MICRO_PESOS_LARGO[1]) * g;
  const w3 = MICRO_PESOS_LARGO[2] + (MICRO_PESOS_FINO[2] - MICRO_PESOS_LARGO[2]) * g;
  const s = w1 * (2 * o1 - 1) + w2 * (2 * o2 - 1) + w3 * (2 * o3 - 1);
  return Math.max(-1, Math.min(1, MICRO_GANHO * s));
}

/** O que a beira de um ponto pede, por vértice (o desenho interpola). */
export interface ReceitaBeira {
  /** Inclinação do chão (subida por u), já com o piso `INCL_MIN`. */
  incl: number;
  /** Fator da maré 0..1 (0 = sem maré). */
  fator: number;
  /** Amplitude do micro-relevo (u). */
  amp: number;
  /** Grão do micro-relevo: 0 lóbulos largos, 1 grão fino. */
  grao: number;
}

/** O tipo de água e de margem de um ponto (os campos de `MargemViva` que contam). */
export interface TipoBeira {
  /** 1 se a água mais perto é lago (parada), 0 se rio; contínuo entre eles. */
  lago: number;
  /** Energia do rio (0 remanso / água parada, 1 corredeira). */
  corrente: number;
  cascalho: number;
  varzea: number;
  banhado: number;
  gramado: number;
  laje: number;
}

/**
 * Fator da mini-maré pela água (decisão 3 do operador): quanto mais parada,
 * menor. Rio correndo 1 → remanso `FATOR_REMANSO` → lago `FATOR_LAGO` → brejo
 * (várzea, banhado) ~0,23 → poça 0 (a poça é a água de grade, que não chama
 * isto: o desenho dela usa fator 0). A laje é rocha: maré fraca.
 */
export function fatorMare(t: Pick<TipoBeira, 'lago' | 'corrente' | 'varzea' | 'banhado' | 'laje'>): number {
  const c = Math.min(1, Math.max(0, t.corrente));
  const l = Math.min(1, Math.max(0, t.lago));
  const agitacao = (FATOR_REMANSO + (1 - FATOR_REMANSO) * c) * (1 - l) + FATOR_LAGO * l;
  const brejo = Math.min(1, Math.max(0, Math.max(t.varzea, t.banhado)));
  const laje = Math.min(1, Math.max(0, t.laje));
  return agitacao * (1 - BREJO_TIRA * brejo) * (1 - LAJE_TIRA * laje);
}

/**
 * Receita da beira (tabela do estudo): micro-relevo mais forte e fino no
 * banco de cascalho, lóbulos largos no brejo, médio no lago, fraco no
 * gramado e na beira comum; no barranco a inclinação alta já segura a linha.
 */
export function receitaDaBeira(t: TipoBeira, inclinacao: number): ReceitaBeira {
  const brejo = Math.min(1, Math.max(0, Math.max(t.varzea, t.banhado)));
  const amp = MICRO_COMUM + 0.018 * t.cascalho + 0.01 * brejo + 0.006 * t.lago - 0.004 * t.gramado - 0.004 * t.laje;
  const grao = Math.min(1, Math.max(0, 0.5 + 0.5 * t.cascalho - 0.5 * brejo));
  return {
    incl: Math.max(INCL_MIN, Number.isFinite(inclinacao) ? inclinacao : INCL_MIN),
    fator: fatorMare(t),
    amp: Math.min(MICRO_MAX, Math.max(MICRO_MIN, amp)),
    grao,
  };
}

/** Micro-relevo (u) em `(x, z)` com a receita do ponto. */
export function microRelevoEm(x: number, z: number, r: Pick<ReceitaBeira, 'amp' | 'grao'>): number {
  return r.amp * formaMicro(x, z, r.grao);
}

const DOIS_PI = Math.PI * 2;

/** Fases (rad) das duas ondas da maré em `(x, z)`: andam ao longo da margem. */
export function faseMare(x: number, z: number): [number, number] {
  const f1 = (0.6 * x + 0.8 * z) / MARE_ONDA + 1.2 * beiraRuido(x * 0.08, z * 0.08 + 5.3);
  const f2 = (-0.8 * x + 0.6 * z) / (0.55 * MARE_ONDA) + beiraRuido(x * 0.13 + 1.7, z * 0.13);
  return [DOIS_PI * f1, DOIS_PI * f2];
}

/** Subida (u) da mini-maré em `(x, z)` no tempo `t` (s), com o fator da água. */
export function mareEm(x: number, z: number, t: number, fator: number): number {
  const [f1, f2] = faseMare(x, z);
  const w = DOIS_PI / MARE_PERIODO;
  return MARE_AMP * fator * (MARE_PESOS[0] * Math.sin(w * t - f1) + MARE_PESOS[1] * Math.sin(MARE_RAZAO * w * t - f2));
}

/**
 * Quanto a linha d'água anda na horizontal (u; positivo = terra adentro) com
 * o nível `subida` acima do chão de referência e a inclinação do chão. Com
 * teto: `AVANCO_MAX` terra adentro, `RECUO_MAX` água adentro.
 */
export function beiraAnda(subida: number, inclinacao: number): number {
  const d = subida / Math.max(INCL_MIN, inclinacao);
  return Math.max(-RECUO_MAX, Math.min(AVANCO_MAX, d));
}

/**
 * Deslocamento da linha no ponto e no tempo: maré menos micro-relevo, pela
 * inclinação. `t` indefinido = nível médio (só o micro-relevo).
 */
export function deslocamentoDaBeira(x: number, z: number, r: ReceitaBeira, t?: number): number {
  const mare = t === undefined ? 0 : mareEm(x, z, t, r.fator);
  return beiraAnda(mare - microRelevoEm(x, z, r), r.incl);
}

/**
 * Até onde a maré alta leva a linha no ponto (u; positivo = terra adentro):
 * o pico da maré (`MARE_AMP × fator`) menos o micro-relevo. A planta de
 * terra nasce além disto; o que é da água (junco, o que boia), aquém.
 */
export function avancoDaMareAlta(x: number, z: number, r: ReceitaBeira): number {
  return beiraAnda(MARE_AMP * r.fator - microRelevoEm(x, z, r), r.incl);
}

/**
 * Inclinação do chão (subida por u) em `(x, z)` por diferenças centrais de
 * passo `passo` — a mesma conta nos vértices do chunk e na flora.
 */
export function inclinacaoEm(altura: (x: number, z: number) => number, x: number, z: number, passo = 0.5): number {
  const gx = (altura(x + passo, z) - altura(x - passo, z)) / (2 * passo);
  const gz = (altura(x, z + passo) - altura(x, z - passo)) / (2 * passo);
  return Math.hypot(gx, gz);
}
