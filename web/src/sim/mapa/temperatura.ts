/**
 * TEMPERATURA MÉDIA POR LUGAR (GL1 do mapa global, 2026-12-14) — a porta única.
 *
 * Guia em `docs/guias/clima.md#temperatura`. Pelas
 * decisões do operador (GL0), a temperatura média de um lugar é um DESVIO em
 * °C, somado à temperatura do relógio e do clima, que é uma só para o mundo
 * inteiro:
 *
 *     Tmédia(x, z) = ΔT_lat(|z + desvio(x, z)| / DIST_POLO) + ΔT_alt(nível)
 *
 * - **Latitude:** o eixo é `z`. O equador ameno é `z = 0` (o início fica a
 *   ~1 bacia dali) e as DUAS direções esfriam até a calota. Na faixa amena
 *   (18,75% do caminho, ~18 750 células) a latitude não esfria nada: ΔT_lat é
 *   exatamente 0.
 * - **Escala proporcional ao real:** o polo fica a ~68% do ano de 12 h de
 *   trote, ~8,2 h ≈ 100 000 células ≈ ~390 bacias. As faixas são
 *   frações dessa distância (`PERFIL_LATITUDE`).
 * - **Calota infinita:** passado o polo, ΔT_lat fica em −30 para sempre (a
 *   ilusão de saída é o GL5).
 * - **Desvio** (domain warp): dois `fbm` de baixa frequência entortam a faixa —
 *   a escala do continente (±8 000 células) e a da região (±600) —, então a
 *   fronteira é uma língua, nunca uma régua.
 * - **Altitude (GL1b):** −1,5 °C por nível de jogo acima do fundo de bacia
 *   (nível 2) na faixa amena, e a TAXA cresce com o frio da latitude:
 *   `taxa = 1,5 × (1 + min(1, ΔT_lat / −25))`, até 2× (−3 °C/nível) do fim
 *   da tundra em diante. É linear no ΔT_lat, que já é contínuo, então não há
 *   degrau entre faixas; a soma fica monótona na altitude e na latitude.
 *   Por quê (operador, 2026-12-14): no frio a serra pesa mais — a linha de
 *   neve e a de árvore descem nas faixas frias e a serra fria fica bem mais
 *   nevada (o ar frio e seco esfria mais rápido ao subir; o úmido e ameno,
 *   menos). Na amena nada muda: o topo da serra continua 9 °C mais frio.
 *   A elevação entra por FUNÇÃO (`elevacao` por padrão, ou o `h` pronto): se o
 *   relevo mudar (montanha), a temperatura segue sem constante espalhada.
 *
 * Puro e determinístico: função de `(x, z, semente)`, sem `Math.random`, sem
 * estado, sem cache. Quem lê é a sobrevivência (`frio_sono`: o frio do lobo e
 * do sono); o clima (GL2), a flora (GL3) e o gelo (GL4) ainda não, e o mundo
 * desenhado é o mesmo em toda latitude.
 */

import { SEMENTE_MUNDO, elevacao, nivelContinuo, sal } from './campo';
import { pesoDaMontanha } from './montanha';
import { clamp01, fbm } from './ruido';

/** Distância (células) do equador ameno ao polo: ~8,2 h de trote (GL0). */
export const DIST_POLO = 100_000;

/**
 * Perfil de ΔT_lat (°C) pela fração `f` da distância ao polo: nós
 * `[f, ΔT]`, interpolação linear (contínua e monótona). O 2048 é só a
 * régua das frações (amena até 384, temperada fria até 896, boreal até 1408,
 * tundra até 1792, gelo no fim); a distância real é a fração × `DIST_POLO`.
 */
export const PERFIL_LATITUDE: ReadonlyArray<readonly [number, number]> = [
  [384 / 2048, 0],
  [896 / 2048, -9],
  [1408 / 2048, -17],
  [1792 / 2048, -25],
  [1, -30],
];

/**
 * Fim da faixa amena (fração do polo): até aqui ΔT_lat = 0 exatamente.
 * @soTeste o limite do perfil de latitude que os testes conferem.
 */
export const FIM_AMENA = PERFIL_LATITUDE[0][0];
/** ΔT da calota infinita (°C). */
export const DELTA_CALOTA = PERFIL_LATITUDE[PERFIL_LATITUDE.length - 1][1];

/** Esfriamento por nível de jogo acima do fundo de bacia na faixa amena (°C por nível). */
export const ESFRIA_POR_NIVEL = 1.5;
/** Fator máximo da taxa de altitude no frio (2× = −3 °C por nível). */
export const FATOR_ALTITUDE_MAX = 2;
/** ΔT de latitude em que o fator chega ao máximo (o fim da tundra). */
export const DELTA_FATOR_MAX = -25;
/** Nível de jogo do fundo de bacia: abaixo dele a altitude não esfria. */
export const NIVEL_FUNDO = 2;

/** Desvio da latitude: escala do continente e da região (células). */
const DESVIO_LONGO = { onda: 49_152, amplitude: 8_000 };
const DESVIO_REGIAO = { onda: 3_072, amplitude: 600 };
/**
 * Maior desvio possível (células): as duas amplitudes somadas.
 * @soTeste o teto do desvio de latitude que os testes conferem.
 */
export const DESVIO_MAX = DESVIO_LONGO.amplitude + DESVIO_REGIAO.amplitude;

// Sais próprios (fora da faixa dos de `campo.ts`); a semente desloca todos.
const S_DESVIO_LONGO = 9103;
const S_DESVIO_REGIAO = 9133;

/** As faixas do eixo frio, da amena à calota (pela latitude, não pela altitude). */
export const FAIXAS_CLIMA = ['amena', 'temperada_fria', 'boreal', 'tundra', 'calota'] as const;
export type FaixaClima = (typeof FAIXAS_CLIMA)[number];

/** Desvio (células) somado a `z` antes de medir a latitude. */
export function desvioLatitude(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  const longo = fbm(x / DESVIO_LONGO.onda + 11, z / DESVIO_LONGO.onda + 11, sal(S_DESVIO_LONGO, semente), 2);
  const regiao = fbm(x / DESVIO_REGIAO.onda + 23, z / DESVIO_REGIAO.onda + 23, sal(S_DESVIO_REGIAO, semente), 2);
  return (longo - 0.5) * 2 * DESVIO_LONGO.amplitude + (regiao - 0.5) * 2 * DESVIO_REGIAO.amplitude;
}

/** Latitude efetiva: fração da distância ao polo (0 no equador ameno, 1 no polo, >1 na calota). */
export function latitudeEfetiva(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  return Math.abs(z + desvioLatitude(x, z, semente)) / DIST_POLO;
}

/** ΔT da latitude (°C) para a fração `f` do polo: 0 na amena, −30 na calota. */
export function deltaLatitude(f: number): number {
  const p = PERFIL_LATITUDE;
  if (!(f > p[0][0])) return 0;
  for (let i = 1; i < p.length; i++) {
    const [f1, t1] = p[i];
    if (f <= f1) {
      const [f0, t0] = p[i - 1];
      return t0 + (t1 - t0) * clamp01((f - f0) / (f1 - f0));
    }
  }
  return DELTA_CALOTA;
}

/**
 * Fator da taxa de altitude pelo ΔT de latitude: 1 na amena, cresce linear
 * até `FATOR_ALTITUDE_MAX` em `DELTA_FATOR_MAX` (fim da tundra) e fica ali.
 */
export function fatorAltitude(dLat: number): number {
  return 1 + (FATOR_ALTITUDE_MAX - 1) * clamp01(dLat / DELTA_FATOR_MAX);
}

/**
 * ΔT da altitude (°C) para a elevação `h` (0..1 do campo) num lugar com ΔT de
 * latitude `dLat` (0 = faixa amena): −1,5 × fator por nível acima do 2.
 */
export function deltaAltitude(h: number, dLat: number = 0): number {
  const acima = nivelContinuo(h) - NIVEL_FUNDO;
  return acima > 0 ? -ESFRIA_POR_NIVEL * fatorAltitude(dLat) * acima : 0;
}

/** Na montanha: °C por u de altura acima do topo da serra (`SERRA_U`, onde os níveis de jogo acabam), e o mais que ela esfria. */
const ESFRIA_POR_U = 0.23;
const SERRA_U = 12;
const MONTANHA_MAX = 30;

/** ΔT (°C) da altura `y` (u) do chão na montanha, que os níveis de jogo não conhecem; soma-se ao do lugar. */
export function deltaDaMontanha(y: number, dLat: number = 0): number {
  return -Math.min(MONTANHA_MAX, ESFRIA_POR_U * fatorAltitude(dLat) * Math.max(0, y - SERRA_U));
}

/** Faixa do eixo frio pela latitude efetiva. */
export function faixaDaLatitude(f: number): FaixaClima {
  const p = PERFIL_LATITUDE;
  if (f < p[0][0]) return 'amena';
  if (f < p[1][0]) return 'temperada_fria';
  if (f < p[2][0]) return 'boreal';
  if (f < p[4][0]) return 'tundra';
  return 'calota';
}

/** Temperatura de um lugar, decomposta (°C são desvios da faixa amena no fundo de bacia). */
export interface TemperaturaLugar {
  /** Fração da distância ao polo (com o desvio). */
  latitude: number;
  faixa: FaixaClima;
  /** ΔT da latitude (≤ 0). */
  deltaLatitude: number;
  /** ΔT da altitude (≤ 0). */
  deltaAltitude: number;
  /** A soma: o desvio médio do lugar. */
  media: number;
}

/** Elevação 0..1 num ponto: a função que a temperatura lê (o relevo do campo por padrão). */
export type ElevacaoDe = (x: number, z: number, semente: number) => number;

/**
 * A porta única: temperatura média do ponto `(x, z)` de mundo. `h` pode vir
 * pronto (o chunk já tem a elevação); senão é lido por `elevacaoDe`.
 */
export function temperaturaDoLugar(
  x: number,
  z: number,
  semente: number = SEMENTE_MUNDO,
  h?: number,
  elevacaoDe: ElevacaoDe = elevacao,
): TemperaturaLugar {
  const latitude = latitudeEfetiva(x, z, semente);
  const dLat = deltaLatitude(latitude);
  const dAlt = deltaAltitude(h ?? elevacaoDe(x, z, semente), dLat);
  return { latitude, faixa: faixaDaLatitude(latitude), deltaLatitude: dLat, deltaAltitude: dAlt, media: dLat + dAlt };
}

/** O desvio (°C) que ela sente no ponto `(x, z)`, com o chão na altura `y` (u): o do lugar e, na montanha, o da altura. */
export function temperaturaSobre(x: number, z: number, semente: number, y: number): number {
  if (pesoDaMontanha(x, z, semente) <= 0) return temperaturaMedia(x, z, semente);
  const t = temperaturaDoLugar(x, z, semente);
  return t.media + deltaDaMontanha(y, t.deltaLatitude);
}

/** Só o número: o desvio médio (°C) do ponto `(x, z)`. */
export function temperaturaMedia(
  x: number,
  z: number,
  semente: number = SEMENTE_MUNDO,
  h?: number,
  elevacaoDe: ElevacaoDe = elevacao,
): number {
  return temperaturaDoLugar(x, z, semente, h, elevacaoDe).media;
}
