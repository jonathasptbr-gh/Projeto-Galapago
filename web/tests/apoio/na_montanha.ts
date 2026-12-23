import { pesoDaMontanha } from '../../src/sim/mapa/montanha';

/** Algum ponto da linha `[x, z, x, z, …]` do rio cai na montanha, onde ele segue outra regra? */
export function naMontanha(pontos: ArrayLike<number>, semente: number): boolean {
  for (let i = 0; i < pontos.length; i += 2) if (pesoDaMontanha(pontos[i], pontos[i + 1], semente) > 0) return true;
  return false;
}
