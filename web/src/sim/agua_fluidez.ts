/**
 * FLUIDEZ DA ÁGUA (A5, parte 2) — regras puras do movimento que o desenho mostra.
 *
 * Nada aqui é simulação nova: a correnteza usa a `direcao` e o `declive` que a
 * água fixa já tem (`AguaFixa`, da hidrografia), a chuva usa a precipitação do
 * clima e os anéis usam posições que já existem (criatura, rochas e troncos
 * caídos da flora). Determinístico, sem DOM/`three`/sorteio.
 *
 * Números (calibrados na semente 42, rios num quadrado de 400 u): o declive do
 * nível tem mediana 0,004, p75 0,029, p90 0,064, p97 0,11 e máximo 0,22.
 */

/** Velocidade mínima da correnteza (u/s): rio plano ainda escorre. */
export const CORRENTEZA_MIN = 0.3;
/** Teto da velocidade desenhada (u/s): corredeira forte. */
export const CORRENTEZA_MAX = 1.6;
/** Ganho de Manning (v ∝ √declive). */
const GANHO_MANNING = 3.2;
/** Faixa de declive onde a água vira branca (≈ p88 → p97 da semente 42). */
export const CORREDEIRA_INICIO = 0.05;
export const CORREDEIRA_CHEIA = 0.12;

function suave(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Velocidade da correnteza (u/s) pelo declive do nível (queda por unidade de
 * caminho), como em Manning: v cresce com √declive. Lago (declive 0) → 0.
 * O mínimo 0,3 fica acima de `CORRENTE` (0,25) da grade: a célula de rio solta
 * continua contando como água corrente, igual ao 0,9 fixo de antes.
 */
export function velocidadeCorrenteza(declive: number, tipo: 'lago' | 'rio' = 'rio'): number {
  if (tipo === 'lago' || !Number.isFinite(declive)) return 0;
  return Math.min(CORRENTEZA_MAX, CORRENTEZA_MIN + GANHO_MANNING * Math.sqrt(Math.max(0, declive)));
}

/** Água branca 0..1: zero no rio calmo, cheia onde o nível cai rápido. */
export function corredeira(declive: number, tipo: 'lago' | 'rio' = 'rio'): number {
  if (tipo === 'lago' || !Number.isFinite(declive)) return 0;
  return suave(CORREDEIRA_INICIO, CORREDEIRA_CHEIA, declive);
}

/**
 * Densidade dos anéis de chuva na água (0..1, fração das células do desenho
 * com gota caindo). Só com precipitação de chuva > 0; garoa já mostra alguns.
 */
export function densidadeAneisChuva(chuva: number): number {
  if (!(chuva > 0)) return 0;
  return Math.min(1, 0.15 + 0.85 * chuva);
}

/** Profundidade (u) a partir da qual o corpo marca a água. */
export const PROF_RASTRO = 0.03;

/**
 * Rastro da criatura na água: `aneis` (contato, mesmo parada) e `esteira`
 * (o V atrás dela, cresce com a velocidade em u/s). Zero em seco.
 */
export function rastroCriatura(profundidade: number, velocidade: number): { aneis: number; esteira: number } {
  const molhado = suave(PROF_RASTRO, PROF_RASTRO + 0.12, profundidade);
  if (molhado <= 0) return { aneis: 0, esteira: 0 };
  return { aneis: molhado, esteira: molhado * suave(0.15, 1.6, Math.max(0, velocidade)) };
}

/** Obstáculo parado na água (rocha, tronco caído): centro e raio em u. */
export interface ObstaculoAgua {
  x: number;
  z: number;
  raio: number;
}

/** Item de flora (só o que a regra lê). */
export interface ItemObstaculo {
  tipo: string;
  x: number;
  z: number;
  escala: readonly number[];
}

/** Raio da pegada por tipo, por unidade de escala do item. */
const RAIO_OBSTACULO: Readonly<Record<string, number>> = { rocha: 0.55, tronco_caido: 0.6 };

/**
 * Rochas e troncos caídos que tocam a água fixa: o centro ou um dos quatro
 * pontos da pegada cai em lago/rio. `aguaEm` é a água fixa no ponto de mundo
 * (`aguaFixaEm`). A flora não nasce em célula de água, então quase todos ficam
 * na margem, meio dentro d'água.
 */
export function obstaculosNaAgua(
  itens: readonly ItemObstaculo[],
  aguaEm: (x: number, z: number) => unknown,
): ObstaculoAgua[] {
  const out: ObstaculoAgua[] = [];
  for (const it of itens) {
    const k = RAIO_OBSTACULO[it.tipo];
    if (k === undefined) continue;
    const raio = k * Math.max(...it.escala.map((v) => Math.abs(v)), 0);
    if (!(raio > 0)) continue;
    const toca = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) =>
      aguaEm(it.x + dx * raio, it.z + dz * raio) != null);
    if (toca) out.push({ x: it.x, z: it.z, raio });
  }
  return out;
}

/**
 * Os `max` obstáculos mais perto de `(x, z)` (empate pela ordem da lista), em
 * ordem de distância — o shader recebe só esses, por quadro.
 */
export function obstaculosPerto(lista: readonly ObstaculoAgua[], x: number, z: number, max: number): ObstaculoAgua[] {
  if (max <= 0) return [];
  return lista
    .map((o, i) => ({ o, i, d: Math.hypot(o.x - x, o.z - z) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, max)
    .map((e) => e.o);
}
