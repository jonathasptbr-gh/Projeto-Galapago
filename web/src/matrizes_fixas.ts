/**
 * CONTÊINERES PARADOS SEM `matrixAutoUpdate` (L1.2, 2026-12-15).
 *
 * A cena e os grupos que só juntam os chunks (`mundo_chunks`,
 * `janela_conteudo`, `chunks`, a janela montada e a grama dela) nunca se
 * movem: o mundo é desenhado em coordenada de mundo e a origem flutuante
 * (GL1) só mexe na câmera. Com `matrixAutoUpdate` ligado, o `updateMatrix`
 * deles marca a matriz de mundo como suja a cada quadro e o three 0.187
 * (`Object3D.updateMatrixWorld`) FORÇA o recálculo da matriz de todos os
 * descendentes — ~980 objetos, inclusive os chunks já congelados. Parados, a
 * matriz local é a mesma (identidade) e só o que se mexe recalcula: cada
 * matriz de mundo fica com o mesmo número (`conferirMatrizes` confere).
 */
import * as THREE from 'three';

/** Congela um contêiner que nunca se move (a matriz local é feita uma vez). */
export function congelarFixo(o: THREE.Object3D): void {
  o.updateMatrix();
  o.matrixAutoUpdate = false;
}

/** A descida do three, sem o atalho de `fecharRamo`. */
const descer = THREE.Object3D.prototype.updateMatrixWorld;

/**
 * FECHA UM RAMO MONTADO (DS27): o `updateMatrixWorld` do three desce por todos
 * os objetos a cada quadro, mesmo quando nenhum se mexe. Num ramo fechado ele
 * só desce quando algo entrou ou saiu dali, quando a matriz da raiz mudou ou
 * quando o pai forçou; nos outros quadros atualiza só os `vivos`, os que ainda
 * têm `matrixAutoUpdate`. Quem move um objeto congelado do ramo chama o
 * `updateMatrix` e o `updateMatrixWorld` DELE (só com o primeiro, o
 * `conferirMatrizes` acusa; sem nenhum, nada acusa). `matrixAutoUpdate` ligado
 * depois da descida só vale na próxima entrada ou saída.
 */
export function fecharRamo(raiz: THREE.Object3D): void {
  let sujo = true;
  const ouvidos: THREE.Object3D[] = [];
  const vivos: THREE.Object3D[] = [];
  const marcar = (): void => {
    sujo = true;
  };
  const visitar = (o: THREE.Object3D): void => {
    // O vivo desce inteiro todo quadro: nada abaixo dele precisa avisar.
    if (o !== raiz && o.matrixAutoUpdate) {
      vivos.push(o);
      return;
    }
    o.addEventListener('childadded', marcar);
    o.addEventListener('childremoved', marcar);
    ouvidos.push(o);
    for (const filho of o.children) visitar(filho);
  };
  raiz.updateMatrixWorld = (force?: boolean): void => {
    if (!sujo && !force && !raiz.matrixAutoUpdate && !raiz.matrixWorldNeedsUpdate) {
      for (let i = 0; i < vivos.length; i++) vivos[i].updateMatrixWorld();
      return;
    }
    descer.call(raiz, force);
    if (!sujo) return;
    sujo = false;
    for (const o of ouvidos) {
      o.removeEventListener('childadded', marcar);
      o.removeEventListener('childremoved', marcar);
    }
    ouvidos.length = vivos.length = 0;
    visitar(raiz);
  };
}

/**
 * Quantos objetos têm a matriz de mundo diferente de `pai × local` (0 = toda
 * a árvore em dia, número a número). Depuração: chamar depois de um desenho.
 */
export function conferirMatrizes(cena: THREE.Object3D): number {
  let erradas = 0;
  const produto = new Float64Array(16);
  cena.traverse((o) => {
    if (!o.matrixWorldAutoUpdate) return;
    const m = o.matrix.elements;
    if (!o.parent) {
      for (let k = 0; k < 16; k++) if (!Object.is(o.matrixWorld.elements[k], m[k])) { erradas++; return; }
      return;
    }
    // A mesma conta do `Matrix4.multiplyMatrices` (pai × local), em float64.
    const p = o.parent.matrixWorld.elements;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      produto[c * 4 + r] = p[r] * m[c * 4] + p[4 + r] * m[c * 4 + 1] + p[8 + r] * m[c * 4 + 2] + p[12 + r] * m[c * 4 + 3];
    }
    for (let k = 0; k < 16; k++) if (!Object.is(o.matrixWorld.elements[k], produto[k])) { erradas++; return; }
  });
  return erradas;
}
