import { NOMES_DA_MONTANHA, lugarDaMontanha, type LugarDaMontanha } from '../../src/sim/mapa/lugares_montanha';

/** Todos os lugares da montanha, na ordem do botão; o jogo pede um por vez. */
export const lugaresDaMontanha = (semente: number): LugarDaMontanha[] => NOMES_DA_MONTANHA.map((nome) => lugarDaMontanha(semente, nome)).filter((l) => l !== null);
