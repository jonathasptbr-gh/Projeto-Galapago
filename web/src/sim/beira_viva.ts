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
 * - **Ondulação da margem** (`ondulacaoEm`; operador, 2026-12-14: "não é
 *   uma maré, é uma ondulação natural da margem"): o nível desenhado sobe e
 *   desce até `ONDA_AMP` (2 cm) em **três trens de ondas** de comprimentos
 *   `ONDA_COMP`, ½ e ⅓ dele, que **correm rio abaixo** ao longo da margem
 *   (a fase anda com a coordenada ao longo do rio, `aoLongo`; no lago, uma
 *   deriva lenta numa direção fixa). A corrente governa a amplitude
 *   (`fatorOndulacao`: rio correndo > remanso > lago > brejo > poça = 0) e
 *   o **ritmo** (`ritmoDaOndulacao`): água rápida sobe, desce e espera em
 *   metade do tempo da parada, e a espera nos extremos encurta. O peso e a
 *   fase de cada trem variam devagar ao longo da margem: trechos vizinhos
 *   nunca sobem em uníssono.
 *
 * O deslocamento horizontal da linha é `beiraAnda(subida, inclinação)`, com
 * teto. A crista (`avancoDaOndaAlta`, a envoltória máxima da ondulação) é até
 * onde a água chega: a planta de terra nasce além dela.
 *
 * O ruído é o de valor com o hash inteiro da água (`aguaHash` do shader):
 * soma e conversão de inteiros são exatas, então o shader (GLSL em
 * `beira_viva_view.ts`) e esta conta dão o mesmo campo. Sem `Math.random`.
 * Só desenho e flora: nível, travessia, respingos e hidráulica não mudam.
 */
import { clamp01 } from './rng';

/** Amplitude da ondulação (u) com fator 1 (rio correndo). Operador: ~2 cm. */
export const ONDA_AMP = 0.02;
/**
 * Comprimento (u) do trem mais longo ao longo da margem; os outros dois têm
 * ½ e ⅓ dele (harmônicos: o desenho os tira do mesmo par cos/sen por vértice).
 */
export const ONDA_COMP = 24;
/**
 * Período (s) de cada trem na água parada (ritmo 0). Na água mais rápida
 * (ritmo 1) cada período cai à metade: o trem mais longo passa de 22 s a
 * 11 s (o ciclo de ~11 s do operador é o do rio correndo). A razão 2 exata
 * entre os dois extremos evita o batimento lento quando o desenho mistura
 * os dois (ver `ondulacaoEm`). Os três não são comensuráveis.
 */
export const ONDA_PERIODOS: readonly [number, number, number] = [22, 14, 10];
/** Peso de cada trem (somam 1: o pico nunca passa de `ONDA_AMP × fator`). */
export const ONDA_PESOS: readonly [number, number, number] = [0.5, 0.3, 0.2];
/**
 * Espera nos extremos: a soma dos trens passa por `|s|^p` com `p` de
 * `ONDA_ESPERA` (água parada: a linha fica mais tempo no alto e no baixo) a
 * 1 (água rápida: sobe e desce sem parar).
 */
export const ONDA_ESPERA = 0.6;
/** Direção (unitária) da deriva lenta do lago, sem corrente. */
export const DERIVA_LAGO: readonly [number, number] = [0.6, 0.8];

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

/**
 * Fator da ondulação: lago e remanso (água parada) e o resto do rio
 * correndo. A hidrografia não dá velocidade em u/s: a corrente é a energia
 * do rio (`hidrografia.energiaDoRio`: declive e tamanho, 0..1).
 */
export const FATOR_LAGO = 0.4;
export const FATOR_REMANSO = 0.5;
/** Quanto o brejo (várzea / banhado) tira do ritmo (a água ali quase não anda). */
export const BREJO_RITMO = 0.6;
/** Quanto o brejo (várzea / banhado) e a laje tiram da ondulação. */
export const BREJO_TIRA = 0.55;
export const LAJE_TIRA = 0.5;

const M = 1103515245;

/** Hash inteiro do canto `(ix, iz)` em [0, 1). Espelho do GLSL de `aguaHash`. */
export function beiraHash(ix: number, iz: number): number {
  const qx = (ix + 1048576) >>> 0, qz = (iz + 1048576) >>> 0;
  const ax = Math.imul(M, (qx >>> 1) ^ qz) >>> 0;
  const az = Math.imul(M, (qz >>> 1) ^ qx) >>> 0;
  const n = Math.imul(M, ax ^ (az >>> 3)) >>> 0;
  return (n >>> 8) / 16777216;
}

/** Ruído de valor (cúbico) com o hash da água. Espelho do GLSL de `aguaRuido`. */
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
 * Espelho do GLSL de `beiraForma`.
 */
export function formaMicro(x: number, z: number, grao: number): number {
  const [e1, e2, e3] = MICRO_ESCALAS;
  const o1 = beiraRuido(x * e1, z * e1);
  // mat2(0.8, 0.6, -0.6, 0.8) * p no GLSL (colunas): (0,8x − 0,6z, 0,6x + 0,8z).
  const rx = 0.8 * x - 0.6 * z, rz = 0.6 * x + 0.8 * z;
  const o2 = beiraRuido(rx * e2 + 3.1, rz * e2 + 3.1);
  const o3 = beiraRuido(rz * e3 + 7.7, -rx * e3 + 7.7);
  const g = clamp01(grao);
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
  /** Fator (amplitude) da ondulação 0..1 (0 = parada). */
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
 * Fator (amplitude) da ondulação pela água (decisão 3 do operador): quanto
 * mais parada, menor. Rio correndo 1 → remanso `FATOR_REMANSO` → lago
 * `FATOR_LAGO` → brejo (várzea, banhado) ~0,18 → poça 0 (a poça é a água de
 * grade, que não chama isto: o desenho dela não ondula). A laje é rocha:
 * ondulação fraca.
 */
export function fatorOndulacao(t: Pick<TipoBeira, 'lago' | 'corrente' | 'varzea' | 'banhado' | 'laje'>): number {
  const c = clamp01(t.corrente);
  const l = clamp01(t.lago);
  const agitacao = (FATOR_REMANSO + (1 - FATOR_REMANSO) * c) * (1 - l) + FATOR_LAGO * l;
  const brejo = clamp01(Math.max(t.varzea, t.banhado));
  const laje = clamp01(t.laje);
  return agitacao * (1 - BREJO_TIRA * brejo) * (1 - LAJE_TIRA * laje);
}

/**
 * Receita da beira: micro-relevo mais forte e fino no
 * banco de cascalho, lóbulos largos no brejo, médio no lago, fraco no
 * gramado e na beira comum; no barranco a inclinação alta já segura a linha.
 */
export function receitaDaBeira(t: TipoBeira, inclinacao: number): ReceitaBeira {
  const brejo = clamp01(Math.max(t.varzea, t.banhado));
  const amp = MICRO_COMUM + 0.018 * t.cascalho + 0.01 * brejo + 0.006 * t.lago - 0.004 * t.gramado - 0.004 * t.laje;
  const grao = clamp01(0.5 + 0.5 * t.cascalho - 0.5 * brejo);
  return {
    incl: Math.max(INCL_MIN, Number.isFinite(inclinacao) ? inclinacao : INCL_MIN),
    fator: fatorOndulacao(t),
    amp: Math.min(MICRO_MAX, Math.max(MICRO_MIN, amp)),
    grao,
  };
}

/** Micro-relevo (u) em `(x, z)` com a receita do ponto. */
export function microRelevoEm(x: number, z: number, r: Pick<ReceitaBeira, 'amp' | 'grao'>): number {
  return r.amp * formaMicro(x, z, r.grao);
}

const DOIS_PI = Math.PI * 2;

/**
 * O que a ondulação de um ponto pede, por vértice (o desenho interpola):
 * a posição ao longo da corrente como o par `(c, s)` = cos/sen de
 * `2π·aoLongo / ONDA_COMP` e o ritmo 0..1. O par, e não `aoLongo` cru:
 * onde a água mais perto troca (a boca do afluente, o rio que entra no
 * lago) `aoLongo` salta, e o par interpolado só encolhe (a ondulação some
 * suave ali) em vez de enfiar dezenas de ondas num triângulo.
 */
export interface OndaBeira {
  c: number;
  s: number;
  /** 0 água parada (lago, brejo), 1 corredeira. */
  ritmo: number;
}

/** O que conta para a ondulação de um ponto (campos de `MargemViva`). */
export type TipoOnda = Pick<TipoBeira, 'lago' | 'corrente' | 'varzea' | 'banhado'> & {
  /**
   * Coordenada ao longo da corrente (u): o caminho rio abaixo no rio; no
   * lago, a projeção na `DERIVA_LAGO`.
   */
  aoLongo: number;
};

/** Ritmo da ondulação 0..1 pela corrente: 0 no lago e no remanso, 1 na corredeira; o brejo freia. */
export function ritmoDaOndulacao(t: Pick<TipoBeira, 'lago' | 'corrente' | 'varzea' | 'banhado'>): number {
  const c = clamp01(t.corrente);
  const l = clamp01(t.lago);
  const brejo = clamp01(Math.max(t.varzea, t.banhado));
  return c * (1 - l) * (1 - BREJO_RITMO * brejo);
}

/** A ondulação do ponto (ver `OndaBeira`). */
export function ondaDaBeira(t: TipoOnda): OndaBeira {
  const a = Number.isFinite(t.aoLongo) ? t.aoLongo : 0;
  // O resto da divisão antes do cos/sen: a conta não perde dígitos longe da origem.
  const th = (DOIS_PI * (a - ONDA_COMP * Math.floor(a / ONDA_COMP))) / ONDA_COMP;
  return { c: Math.cos(th), s: Math.sin(th), ritmo: ritmoDaOndulacao(t) };
}

/**
 * Peso e fase de cada trem em `(x, z)`: variam devagar ao longo da margem
 * (ruído de ~11–20 u), então grupos de ondas maiores e menores passam e
 * trechos vizinhos não repetem o mesmo desenho. O peso nunca passa de
 * `ONDA_PESOS[i]`. Espelho do GLSL de `beiraTrem`.
 */
function tremEm(x: number, z: number): { pesos: [number, number, number]; fases: [number, number, number] } {
  const n1 = beiraRuido(x * 0.05 + 2.3, z * 0.05 + 8.1);
  const n2 = beiraRuido(x * 0.09 + 4.7, z * 0.09 + 1.9);
  return {
    pesos: [ONDA_PESOS[0] * (0.55 + 0.45 * n1), ONDA_PESOS[1] * (0.55 + 0.45 * n2), ONDA_PESOS[2] * (1 - 0.45 * n1)],
    fases: [DOIS_PI * 1.3 * n1, DOIS_PI * 1.1 * n2, DOIS_PI * 0.7 * (n1 + n2)],
  };
}

/**
 * Subida (u) da ondulação da margem em `(x, z)` no tempo `t` (s), com o
 * fator (amplitude) da água e a onda do ponto. Três trens de comprimentos
 * `ONDA_COMP`/k (k = 1, 2, 3), cada um `sen(kθ + fase − ωt)`: a crista anda
 * para `aoLongo` maior, rio abaixo. A frequência é a da água parada
 * (`ONDA_PERIODOS`) e o dobro dela, misturadas pelo ritmo — misturar em vez
 * de interpolar a frequência: `ω(x)·t` com `ω` variando ao longo da margem
 * apertaria as ondas sem fim com o relógio. Média zero; nunca passa de
 * `ONDA_AMP × fator` (a crista, `avancoDaOndaAlta`). Espelho do GLSL de
 * `beiraOndulacao`, com a cheia (`uBeiraOnda`) em 1.
 */
export function ondulacaoEm(x: number, z: number, t: number, fator: number, onda: OndaBeira): number {
  if (!(fator > 0)) return 0;
  const m = Math.hypot(onda.c, onda.s);
  if (m < 1e-4) return 0;
  const sumico = clamp01((m - 0.2) / 0.6);
  const c1 = onda.c / m, s1 = onda.s / m;
  // Harmônicos: (cos kθ, sen kθ) pelo produto complexo.
  const c2 = c1 * c1 - s1 * s1, s2 = 2 * c1 * s1;
  const c3 = c2 * c1 - s2 * s1, s3 = c2 * s1 + s2 * c1;
  const zs: ReadonlyArray<readonly [number, number]> = [[c1, s1], [c2, s2], [c3, s3]];
  const r = clamp01(onda.ritmo);
  const { pesos, fases } = tremEm(x, z);
  let soma = 0;
  for (let i = 0; i < 3; i++) {
    const w = DOIS_PI / ONDA_PERIODOS[i];
    const aL = fases[i] - w * t, aR = fases[i] - 2 * w * t;
    // sen(kθ + a) = sen kθ · cos a + cos kθ · sen a
    const lento = zs[i][1] * Math.cos(aL) + zs[i][0] * Math.sin(aL);
    const rapido = zs[i][1] * Math.cos(aR) + zs[i][0] * Math.sin(aR);
    soma += pesos[i] * (lento + (rapido - lento) * r);
  }
  const p = ONDA_ESPERA + (1 - ONDA_ESPERA) * r;
  const g = Math.sign(soma) * Math.pow(Math.min(1, Math.abs(soma)), p);
  return ONDA_AMP * fator * sumico * g;
}

/**
 * Quanto a linha d'água anda na horizontal (u; positivo = terra adentro) com
 * o nível `subida` acima do chão de referência e a inclinação do chão. Com
 * teto: `AVANCO_MAX` terra adentro, `RECUO_MAX` água adentro. Espelho do GLSL
 * de `beiraAnda`.
 */
export function beiraAnda(subida: number, inclinacao: number): number {
  const d = subida / Math.max(INCL_MIN, inclinacao);
  return Math.max(-RECUO_MAX, Math.min(AVANCO_MAX, d));
}

/**
 * Deslocamento da linha no ponto e no tempo: ondulação menos micro-relevo,
 * pela inclinação. `t` ou `onda` indefinidos = nível médio (só o micro-relevo).
 * Espelho do GLSL de `agua_relevo_view` (`bvAnda`).
 * @soTeste cópia em TS da conta do shader: o teste mede a cópia; comparar com o shader é o LR2.
 */
export function deslocamentoDaBeira(x: number, z: number, r: ReceitaBeira, t?: number, onda?: OndaBeira): number {
  const sobe = t === undefined || !onda ? 0 : ondulacaoEm(x, z, t, r.fator, onda);
  return beiraAnda(sobe - microRelevoEm(x, z, r), r.incl);
}

/**
 * Até onde a crista da ondulação leva a linha no ponto (u; positivo = terra
 * adentro): a envoltória máxima (`ONDA_AMP × fator`) menos o micro-relevo. A
 * planta de terra nasce além disto; o que é da água (junco, o que boia), aquém.
 */
export function avancoDaOndaAlta(x: number, z: number, r: ReceitaBeira): number {
  return beiraAnda(ONDA_AMP * r.fator - microRelevoEm(x, z, r), r.incl);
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
