/**
 * DERRUBAR FRUTOS (E3c do esqueleto, 2026-12-17) — regra pura, sem DOM nem
 * `three` nem `Math.random`. Conceito em `docs/conceito/nucleo.md#frutos-e-pasto`.
 *
 * - **Balanço:** correr esbarrando numa árvore de fruto, ou a rajada do bote
 *   (VENTO, B38) passando por ela, balança a árvore e derruba de
 *   `derruba[0]` a `derruba[1]` frutos maduros dela (`quantosCaem`,
 *   `escolherQueda`); esvaziar uma árvore pede vários balanços.
 * - **Gasto:** cada balanço gasta pela receita da ação (`receitaDoBalanco`):
 *   o da corrida é o evento `esbarrao` (sede); o da rajada já é o `vento`
 *   (fome) que o bote pagou ao sair.
 * - **Quedas:** o fruto derrubado fica no registro `Quedas` (semente e lugar
 *   do galho → fração do ano da queda); o estado do chão (bom, podre, some)
 *   é o de `sim/frutos.estadoAgora`. Só memória da sessão, como os comidos.
 */

import { hash2 } from './mapa/ruido';
import { E3C, type RegistroQuedas } from './frutos';

/** Uma árvore de fruto (m, coordenadas da cena): a base e uma chave estável. */
export interface ArvoreFruto {
  chave: string;
  x: number;
  z: number;
}

/** De onde veio o balanço. */
export type OrigemBalanco = 'corrida' | 'vento';

/**
 * O evento de gasto (`necessidades.json`, `gasto_evento`) de um balanço: a
 * corrida paga o `esbarrao` (sede) a cada árvore; a rajada já pagou o
 * `vento` (fome) ao sair do bote — `null`: nada a mais.
 */
export function receitaDoBalanco(origem: OrigemBalanco): 'esbarrao' | null {
  return origem === 'corrida' ? 'esbarrao' : null;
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

/** Quantas quedas guardar no máximo (as mais velhas saem primeiro). */
const MAX_QUEDAS = 4096;

/** O registro das quedas da sessão (o fruto derrubado), como o `Comidos`. */
export class Quedas implements RegistroQuedas {
  private readonly porSemente = new Map<number, Array<[number, number, number]>>();
  private n = 0;
  /** Muda a cada queda ou esquecimento. */
  versao = 0;

  get tamanho(): number {
    return this.n;
  }

  /** O fruto (semente, lugar do galho) caiu na fração do ano `fracao`. */
  marcar(semente: number, x: number, z: number, fracao: number): void {
    if (this.n >= MAX_QUEDAS) this.limpar();
    const l = this.porSemente.get(semente) ?? [];
    const i = l.findIndex(([a, b]) => Math.abs(a - x) < 0.02 && Math.abs(b - z) < 0.02);
    if (i >= 0) l[i][2] = fracao;
    else {
      l.push([x, z, fracao]);
      this.n++;
    }
    this.porSemente.set(semente, l);
    this.versao++;
  }

  quando(semente: number, x: number, z: number): number | null {
    if (this.n === 0) return null;
    const l = this.porSemente.get(semente);
    if (!l) return null;
    for (const [a, b, f] of l) if (Math.abs(a - x) < 0.02 && Math.abs(b - z) < 0.02) return f;
    return null;
  }

  esquecer(semente: number, x: number, z: number): void {
    const l = this.porSemente.get(semente);
    if (!l) return;
    const i = l.findIndex(([a, b]) => Math.abs(a - x) < 0.02 && Math.abs(b - z) < 0.02);
    if (i < 0) return;
    l.splice(i, 1);
    if (!l.length) this.porSemente.delete(semente);
    this.n--;
    this.versao++;
  }

  limpar(): void {
    this.porSemente.clear();
    this.n = 0;
    this.versao++;
  }
}

/** O registro da sessão (um só: o desenho e a criatura o dividem). */
export const QUEDAS = new Quedas();

/**
 * O ESBARRÃO da corrida: correndo, o centro dela a até `raio_esbarrao_m` da
 * base de uma árvore de fruto é um balanço daquela árvore. A mesma árvore só
 * volta a contar depois que ela se afasta além de `rearma_m` (uma trombada,
 * um balanço; ficar encostada não esvazia a árvore).
 */
export class Esbarrao {
  private readonly encostadas = new Set<string>();

  /**
   * Um quadro: `arvores` são as árvores de fruto perto (até `rearma_m`) de
   * `(x, z)`. Devolve as que ela acabou de esbarrar (normalmente 0 ou 1).
   */
  passo(correndo: boolean, x: number, z: number, arvores: readonly ArvoreFruto[]): ArvoreFruto[] {
    const novas: ArvoreFruto[] = [];
    for (const a of arvores) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d > E3C.raio_esbarrao_m) continue;
      if (this.encostadas.has(a.chave)) continue;
      this.encostadas.add(a.chave);
      if (correndo) novas.push(a);
    }
    // Rearma o que ficou longe (quase sempre não há nenhuma encostada).
    if (this.encostadas.size) {
      for (const k of this.encostadas) {
        if (!arvores.some((a) => a.chave === k && Math.hypot(a.x - x, a.z - z) <= E3C.rearma_m)) this.encostadas.delete(k);
      }
    }
    return novas;
  }

  limpar(): void {
    this.encostadas.clear();
  }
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
    const t = Math.min(1, Math.max(0, ((arv.x - a.x) * abx + (arv.z - a.z) * abz) / l2));
    const r = Math.hypot(arv.x - (a.x + abx * t), arv.z - (a.z + abz * t));
    if (r > E3C.raio_sopro_m || r > alcance) continue;
    ja.add(arv.chave);
    novas.push(arv);
  }
  return novas;
}
