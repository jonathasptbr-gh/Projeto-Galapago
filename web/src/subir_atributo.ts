import type * as THREE from 'three';

/**
 * Sobe só os `n` primeiros itens de um atributo no próximo desenho (o buffer
 * tem o tamanho do teto e o quadro usa o começo). Vale para o atributo em que
 * tudo que se desenha está em `[0, n)` e que quem escreve chama com o `n` da
 * hora: a faixa troca a anterior, então dois quadros sem desenho no meio (o
 * objeto escondido, o mapa aberto) sobem a do último. Com `n` 0 nada sobe: sem
 * faixa, o three mandaria o buffer inteiro. O primeiro envio é sempre inteiro.
 */
export function subirAte(attr: THREE.BufferAttribute | null, n: number): void {
  if (attr === null || n <= 0) return;
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, n * attr.itemSize);
  attr.needsUpdate = true;
}
