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
import type * as THREE from 'three';
import { OTIM } from './otim';

/** Congela um contêiner que nunca se move (a matriz local é feita uma vez). */
export function congelarFixo(o: THREE.Object3D): void {
  o.userData.congelado = true;
  o.updateMatrix();
  o.matrixAutoUpdate = !OTIM.congelarCena;
}

let congeladosAgora = true;

/** A chave `congelarCena` mudou (captura antigo × novo): aplica nos marcados. */
export function sincronizarCongelados(cena: THREE.Object3D): void {
  if (OTIM.congelarCena === congeladosAgora) return;
  congeladosAgora = OTIM.congelarCena;
  cena.traverse((o) => {
    if (o.userData.congelado !== true) return;
    o.updateMatrix();
    o.matrixAutoUpdate = !congeladosAgora;
  });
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
