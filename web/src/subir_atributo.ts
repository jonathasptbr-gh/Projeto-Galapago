import type * as THREE from 'three';

/** O que já foi mandado de um atributo: os `validos` primeiros números de `copia` são os da GPU. */
interface Enviado { copia: THREE.TypedArray; validos: number; versao: number }
const enviados = new WeakMap<THREE.BufferAttribute, Enviado>();

/** Quantos envios o trecho igual ao da GPU poupou (medição). */
export const estadoSubir = { envios: 0, poupados: 0 };

/**
 * Sobe só os `n` primeiros itens de um atributo no próximo desenho (o buffer
 * tem o tamanho do teto e o quadro usa o começo), e só se eles mudaram desde o
 * último envio (DO1: a cor e o brilho dos bichos quase nunca mudam). Vale para
 * o atributo em que tudo que se desenha está em `[0, n)` e que quem escreve
 * chama com o `n` da hora, depois de escrever: a faixa troca a anterior, então
 * dois quadros sem desenho no meio (o objeto escondido, o mapa aberto) sobem a
 * do último. Com `n` 0 nada sobe: sem faixa, o three mandaria o buffer
 * inteiro. O primeiro envio é sempre inteiro.
 */
export function subirAte(attr: THREE.BufferAttribute | null, n: number): void {
  if (attr === null || n <= 0) return;
  const dados = attr.array as THREE.TypedArray, fim = Math.min(n * attr.itemSize, dados.length);
  let e = enviados.get(attr);
  if (!e || e.copia.length !== dados.length) enviados.set(attr, (e = { copia: dados.slice() as THREE.TypedArray, validos: 0, versao: -1 }));
  // A faixa que ainda não subiu será trocada, e o que outro código mandou não passou por aqui: o resto da GPU não se conhece.
  if (attr.updateRanges.length > 0 || attr.version !== e.versao) e.validos = 0;
  if (fim <= e.validos) {
    let i = 0;
    while (i < fim && dados[i] === e.copia[i]) i++;
    if (i === fim) {
      estadoSubir.poupados++;
      return;
    }
  }
  estadoSubir.envios++;
  for (let i = 0; i < fim; i++) e.copia[i] = dados[i];
  e.validos = Math.max(e.validos, fim);
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, fim);
  attr.needsUpdate = true;
  e.versao = attr.version;
}
