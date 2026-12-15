/**
 * BRISAS ESPAÇADAS (V2b, operador, 2026-12-14) — LÓGICA PURA.
 *
 * O vaivém contínuo do V2 (toda a vegetação balançando junto, com ondinhas)
 * lia como água. Agora, fora de uma brisa, a planta fica quase parada; a brisa
 * é um EVENTO: um sopro que passa por uma área (anda um pouco no rumo do
 * vento), deita a vegetação ali de leve e some, e aquele lugar fica calmo por
 * um tempo. Nunca o campo inteiro de uma vez e nunca em ritmo regular.
 *
 * Como: o mundo é cortado em células de `BRISA_CELULA` u. Cada célula tem a
 * sua sequência de janelas de `BRISA_JANELA` s, defasada por um sorteio da
 * célula (as células não andam juntas). Em cada janela, com chance
 * `BRISA_CHANCE`, sopra UMA brisa de `BRISA_DURACAO` s, que começa num
 * instante sorteado entre o início da janela e `BRISA_FOLGA` s antes do fim
 * menos a duração: entre duas brisas da mesma célula há sempre pelo menos
 * `BRISA_FOLGA` s de calma. O sopro é um disco de raio `BRISA_RAIO` u (peso
 * `(1 - d²/R²)²`, zero na borda) que anda `BRISA_PERCURSO` u no rumo do vento
 * e fica INTEIRO dentro da célula — então um ponto só sente a brisa da
 * própria célula e o intervalo mínimo vale em todo ponto. A força sobe e
 * desce em `sin²` (sem pop).
 *
 * Determinístico: tudo sai de (tempo, ponto, rumo, semente) por um hash
 * inteiro; nada de `Math.random`. O `Vento` (`brisasPerto`) entrega ao
 * shader (`sim/vento_porte` e `sim/resposta_altura`) as brisas vivas das células em volta
 * do animal.
 */

import type { Vec2 } from './vec';
import { brisaViva, juntarVagas } from './vagas';

/** Lado da célula (u). Cada célula tem no máximo uma brisa viva. */
export const BRISA_CELULA = 28;
/** Janela de cada célula (s): no máximo uma brisa por janela. */
export const BRISA_JANELA = 16;
/** Chance de uma janela ter brisa. */
export const BRISA_CHANCE = 0.55;
/** Duração de uma brisa (s): sobe e desce em `sin²`. */
export const BRISA_DURACAO = 6;
/** Calma mínima (s) entre duas brisas no mesmo ponto. */
export const BRISA_FOLGA = 5;
/** Raio do sopro (u): o peso zera aqui. */
export const BRISA_RAIO = 7;
/** Quanto o sopro anda no rumo do vento enquanto dura (u). */
export const BRISA_PERCURSO = 6;
/** Força de uma brisa: entre este mínimo e 1. */
export const BRISA_FORCA_MIN = 0.7;
/** Quantas brisas o shader lê (as das células mais perto do animal). */
export const BRISAS_MAX = 6;
/**
 * V2c: o tranco do sopro na planta (s depois do começo; a força subindo) e a
 * cauda (s depois do fim) em que a planta alta ainda balança. A cauda cabe na
 * calma (`BRISA_FOLGA`): no mesmo ponto nunca há duas brisas vivas juntas.
 * O balanço some suave no último `BRISA_SOME` s da cauda.
 */
export const BRISA_TRANCO = 0.9;
export const BRISA_CAUDA = 4.5;
export const BRISA_SOME = 1.0;

/** Uma brisa viva: centro agora, força com o envelope (0..1). */
export interface Brisa {
  x: number;
  z: number;
  forca: number;
}

/** Um sopro vivo com a cauda (V2c): a brisa, o pico e o tempo desde o começo (s). */
export interface Sopro extends Brisa {
  pico: number;
  s: number;
}

/** Hash inteiro → [0, 1) de (i, j, k, semente, canal). */
function hash(i: number, j: number, k: number, semente: number, canal: number): number {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x1b873593);
  h ^= Math.imul((semente | 0) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(canal + 1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Folga do centro em volta do meio da célula: o disco e o percurso cabem nela. */
export const BRISA_JITTER = Math.max(0, BRISA_CELULA / 2 - BRISA_RAIO - BRISA_PERCURSO / 2);

/**
 * A brisa viva da célula (i, j) no instante `t`, com o vento soprando no rumo
 * `dir` (unitário); `null` se a célula está calma.
 */
export function brisaDaCelula(i: number, j: number, t: number, dir: Vec2, semente = 0): Brisa | null {
  const b = soproDaCelula(i, j, t, dir, semente);
  return b && b.s < BRISA_DURACAO ? { x: b.x, z: b.z, forca: b.forca } : null;
}

/**
 * O sopro da célula (i, j) no instante `t` contando a cauda (V2c): vivo de
 * 0 a `BRISA_DURACAO + BRISA_CAUDA` s depois do começo; na cauda a força é
 * zero e o centro fica onde o sopro acabou. `null` fora disso.
 */
export function soproDaCelula(i: number, j: number, t: number, dir: Vec2, semente = 0): Sopro | null {
  const defasa = hash(i, j, 0, semente, 0) * BRISA_JANELA;
  const k = Math.floor((t + defasa) / BRISA_JANELA);
  if (hash(i, j, k, semente, 1) >= BRISA_CHANCE) return null;
  const folga = Math.max(0, BRISA_JANELA - BRISA_DURACAO - BRISA_FOLGA);
  const inicio = k * BRISA_JANELA - defasa + hash(i, j, k, semente, 2) * folga;
  const desde = t - inicio;
  if (!(desde > 0 && desde < BRISA_DURACAO + BRISA_CAUDA)) return null;
  const tau = Math.min(1, desde / BRISA_DURACAO);
  const s = tau < 1 ? Math.sin(Math.PI * tau) : 0;
  const pico = BRISA_FORCA_MIN + (1 - BRISA_FORCA_MIN) * hash(i, j, k, semente, 3);
  const forca = pico * s * s;
  const cx = (i + 0.5) * BRISA_CELULA + (hash(i, j, k, semente, 4) * 2 - 1) * BRISA_JITTER;
  const cz = (j + 0.5) * BRISA_CELULA + (hash(i, j, k, semente, 5) * 2 - 1) * BRISA_JITTER;
  const anda = (tau - 0.5) * BRISA_PERCURSO;
  return { x: cx + dir.x * anda, z: cz + dir.y * anda, forca, pico, s: desde };
}

/** Peso (0..1) de uma brisa no ponto (x, z): `(1 - d²/R²)²`, zero além do raio. */
export function pesoDaBrisa(b: Brisa, x: number, z: number): number {
  const dx = x - b.x;
  const dz = z - b.z;
  const q = 1 - (dx * dx + dz * dz) / (BRISA_RAIO * BRISA_RAIO);
  return q > 0 ? b.forca * q * q : 0;
}

/** A brisa (0..1) no ponto (x, z) no instante `t`: só a célula do ponto conta. */
export function brisaNoPonto(x: number, z: number, t: number, dir: Vec2, semente = 0): number {
  const b = brisaDaCelula(Math.floor(x / BRISA_CELULA), Math.floor(z / BRISA_CELULA), t, dir, semente);
  return b ? pesoDaBrisa(b, x, z) : 0;
}

/**
 * As brisas vivas das 3×3 células em volta de `referencia` (no espaço em que
 * o shader as lê), as mais perto primeiro, em `saida`: 4 números por brisa —
 * `[x, z, pico × some, s]` (V2c: o pico com o fim suave da cauda e o tempo
 * desde o começo; o envelope e a resposta da planta saem disso,
 * `sim/resposta_altura`; o raio é constante). As de peso > 0 vêm juntas no
 * começo, e o resto é zerado (peso 0: vazio). Devolve quantas têm peso.
 */
export function brisasPerto(saida: Float32Array, n: number, referencia: Vec2, t: number, dir: Vec2, semente = 0): number {
  saida.fill(0);
  const ci = Math.floor(referencia.x / BRISA_CELULA);
  const cj = Math.floor(referencia.y / BRISA_CELULA);
  const vivas: { b: Sopro; d: number }[] = [];
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const b = soproDaCelula(ci + di, cj + dj, t, dir, semente);
      if (b && b.pico > 0) vivas.push({ b, d: (b.x - referencia.x) ** 2 + (b.z - referencia.y) ** 2 });
    }
  }
  vivas.sort((a, c) => a.d - c.d);
  const k = Math.min(n, vivas.length, Math.floor(saida.length / 4));
  for (let i = 0; i < k; i++) {
    const b = vivas[i].b;
    saida[i * 4] = b.x;
    saida[i * 4 + 1] = b.z;
    const fim = BRISA_DURACAO + BRISA_CAUDA;
    const x = Math.min(1, Math.max(0, (b.s - (fim - BRISA_SOME)) / BRISA_SOME));
    saida[i * 4 + 2] = b.pico * (1 - x * x * (3 - 2 * x));
    saida[i * 4 + 3] = b.s;
  }
  // L1.12b: as vivas juntas no começo (o shader para na primeira vazia).
  return juntarVagas(saida, 2, brisaViva);
}
