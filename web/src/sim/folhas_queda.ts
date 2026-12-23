/**
 * FOLHAS QUE CAEM — de qual árvore da janela cada folha solta cai.
 *
 * As árvores da janela mudam a cada deslocamento dela, mas quase todas ficam:
 * a folha só troca de árvore quando a dela saiu (ou quando a conta por árvore
 * mudou), para não saltar no meio da queda. Com mais árvores do que folhas,
 * as que soltam folha são sempre as mesmas: saem de um sorteio pela posição
 * no mundo, e não da ordem da lista (que juntaria todas num canto da janela).
 */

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

const chaveDe = (c: CopaDaFolha): string => `${c.x},${c.z}`;

/** Sorteio fixo da árvore pela posição (a precisão de 1/64 u separa vizinhas). */
function sorteDaArvore(c: CopaDaFolha): number {
  let h = Math.imul(Math.round(c.x * 64), 0x27d4eb2d) ^ Math.imul(Math.round(c.z * 64), 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * A copa de cada folha: a soma dividida por igual entre as árvores (diferença
 * de no máximo uma folha). `antes` é o resultado anterior; a folha cuja árvore
 * continua na lista fica nela. Sem árvore, lista vazia.
 */
export function distribuirFolhas(
  folhas: number,
  copas: readonly CopaDaFolha[],
  antes: readonly CopaDaFolha[] = [],
): CopaDaFolha[] {
  const porChave = new Map<string, { copa: CopaDaFolha; sorte: number; faltam: number }>();
  for (const copa of copas) if (soltaFolha(copa) > 0) porChave.set(chaveDe(copa), { copa, sorte: sorteDaArvore(copa), faltam: 0 });
  const n = porChave.size;
  if (n === 0) return [];
  const ordem = [...porChave.values()].sort((a, b) => a.sorte - b.sorte || a.copa.x - b.copa.x || a.copa.z - b.copa.z);
  ordem.forEach((a, i) => { a.faltam = Math.floor(folhas / n) + (i < folhas % n ? 1 : 0); });
  const saida = new Array<CopaDaFolha>(folhas);
  const livres: number[] = [];
  for (let i = 0; i < folhas; i++) {
    const dona = antes[i] ? porChave.get(chaveDe(antes[i])) : undefined;
    if (dona && dona.faltam > 0) {
      dona.faltam--;
      saida[i] = dona.copa;
    } else livres.push(i);
  }
  // Uma folha por árvore a cada volta: as primeiras folhas (as que sobram
  // quando a intensidade cai) ficam espalhadas pela janela.
  for (let k = 0, i = 0; k < livres.length; i = (i + 1) % n) {
    if (ordem[i].faltam <= 0) continue;
    ordem[i].faltam--;
    saida[livres[k++]] = ordem[i].copa;
  }
  return saida;
}
