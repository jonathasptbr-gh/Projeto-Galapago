/**
 * DERRUBAR FRUTOS (E3c do esqueleto, 2026-12-17) — regra pura, sem DOM nem
 * `three` nem `Math.random`. Guia em `docs/guias/criatura.md#frutos-em-destaque-e-derrubar-e3c`.
 *
 * - **Balanço:** correr esbarrando numa árvore de fruto, ou a rajada do bote
 *   (B38) passando por ela, balança a árvore e derruba de
 *   `derruba[0]` a `derruba[1]` frutos maduros dela (`quantosCaem`,
 *   `escolherQueda`); esvaziar uma árvore pede vários balanços.
 * - **Quedas:** o fruto derrubado fica no registro `Quedas` (semente e lugar
 *   do galho → fração do ano da queda); o estado do chão (bom, podre, some)
 *   é o de `sim/frutos.estadoAgora`. Só memória da sessão.
 */

import { hash2 } from './mapa/ruido';
import { DIAS_POR_ANO, E3C, diasDesde, type RegistroQuedas } from './frutos';
import { RegistroPorLugar } from './registro_lugar';
import { clamp01 } from './rng';
import { MESMA_ARVORE_M } from './sopro';

/** Uma árvore de fruto (m, coordenadas da cena): a base e uma chave estável. */
export interface ArvoreFruto {
  chave: string;
  x: number;
  z: number;
}

/** Quantos frutos maduros um balanço derruba (de `derruba[0]` a `derruba[1]`), pelo sorteio da árvore e do balanço. */
export function quantosCaem(semente: number, balanco: number): number {
  const [a, b] = E3C.derruba;
  const h = hash2(semente | 0, balanco | 0, 0x3e3c);
  return Math.min(b, a + Math.floor(h * (b - a + 1)));
}

/**
 * Os `k` frutos que caem entre os `candidatos` (sementes dos maduros na
 * árvore), por um sorteio fixo do balanço: devolve os índices em `candidatos`.
 */
export function escolherQueda(candidatos: readonly number[], k: number, balanco: number): number[] {
  const ordem = candidatos.map((s, i) => ({ i, h: hash2(s | 0, balanco | 0, 0x7a11) }));
  ordem.sort((p, q) => p.h - q.h || p.i - q.i);
  return ordem.slice(0, Math.max(0, Math.min(k, ordem.length))).map((o) => o.i);
}

/** O lugar do galho → a fração do ano em que o fruto caiu. */
class Datas extends RegistroPorLugar<number> {
  /** O fruto (semente, lugar do galho) caiu na fração do ano `fracao`. */
  marcar(semente: number, x: number, z: number, fracao: number): void {
    this.guardar(semente, x, z, fracao);
  }

  quando(semente: number, x: number, z: number): number | null {
    return this.buscar(semente, x, z) ?? null;
  }
}
/** O registro das quedas da sessão. */
export class Quedas extends Datas implements RegistroQuedas {
  private readonly largados = new Datas();
  /** O calendário já o tinha posto no chão quando a árvore foi cortada, em `fracao`. */
  largar(semente: number, x: number, z: number, fracao: number): void {
    this.largados.marcar(semente, x, z, fracao);
  }

  largado(semente: number, x: number, z: number, fracao: number): boolean {
    const q = this.largados.quando(semente, x, z);
    if (q === null) return false;
    // Meio ano depois ele já sumiu, e a fração do ano volta a ser a mesma: o do ano que vem não é ele.
    if (diasDesde(q, fracao) < DIAS_POR_ANO / 2) return true;
    this.largados.esquecer(semente, x, z);
    return false;
  }
}

/** O registro da sessão (um só: o desenho e a criatura o dividem). */
export const QUEDAS = new Quedas();

/**
 * A árvore de fruto em que ela ESBARROU: a que tem a base no tronco tocado
 * (`Corpo.esbarraoEm`), ou `null` se a árvore batida não dá fruto. A vizinha
 * não conta, por mais perto que esteja. Uma trombada, um balanço: a mesma
 * árvore só volta a contar quando ela se afasta (`Corpo._esbarradas`).
 */
export function arvoreBatida<T extends ArvoreFruto>(tronco: { x: number; z: number }, arvores: readonly T[]): T | null {
  return arvores.find((a) => Math.hypot(a.x - tronco.x, a.z - tronco.z) < MESMA_ARVORE_M) ?? null;
}

/**
 * A RAJADA do bote (a mesma linha e a mesma crista do `sim/sopro`): devolve as
 * árvores que a crista acabou de alcançar (até `raio_sopro_m` da linha de `a`
 * a `b`, com a crista a `alcance` m dela) e que ainda não estão em `ja` (que
 * ganha as novas). Cada rajada balança cada árvore uma vez.
 */
export function arvoresNaRajada(
  a: { x: number; z: number },
  b: { x: number; z: number },
  alcance: number,
  arvores: readonly ArvoreFruto[],
  ja: Set<string>,
): ArvoreFruto[] {
  const abx = b.x - a.x, abz = b.z - a.z;
  const l2 = Math.max(abx * abx + abz * abz, 1e-4);
  const novas: ArvoreFruto[] = [];
  for (const arv of arvores) {
    if (ja.has(arv.chave)) continue;
    const t = clamp01(((arv.x - a.x) * abx + (arv.z - a.z) * abz) / l2);
    const r = Math.hypot(arv.x - (a.x + abx * t), arv.z - (a.z + abz * t));
    if (r > E3C.raio_sopro_m || r > alcance) continue;
    ja.add(arv.chave);
    novas.push(arv);
  }
  return novas;
}
