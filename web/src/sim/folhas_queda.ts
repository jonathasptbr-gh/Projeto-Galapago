/** FOLHAS QUE CAEM: a copa de onde a folha solta sai e quanto ela solta. */
import { FOLHAGENS, folhaQueCai } from './folhas_especie';

/** Uma copa da janela, em coordenadas de mundo. */
export interface CopaDaFolha {
  x: number;
  z: number;
  raio: number;
  /** Altura de onde a folha sai. */
  topo: number;
  /** Altura visível do chão no pé da árvore: ali a folha some. */
  chao: number;
  /** O porte da árvore (1 = o da espécie). */
  porte?: number;
  /** A linha dela na tabela de espécies (`folhas_especie.FOLHAGENS`); da perene nada cai. Sem ela, caduca comum. */
  folhagem?: number;
}

/** Quanta folha esta copa solta por ano (0 na perene, 1 na caduca). */
export function soltaFolha(c: CopaDaFolha): number {
  return c.folhagem === undefined ? 1 : folhaQueCai(FOLHAGENS[c.folhagem], c.porte);
}
