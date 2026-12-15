/**
 * MALHAS VAZIAS FORA DA LISTA DE DESENHO (L1.3b/L1.7, 2026-12-15).
 *
 * Uma malha com 0 instâncias (ou 0 índices) não pinta nada, mas o three ainda
 * a põe na lista, troca de programa, sobe uniforms e chama o `onBeforeRender`
 * (as poças copiavam o fundo da água em todo quadro sem lago) para só então
 * pular o desenho. Invisível, ela nem entra: o quadro é o mesmo.
 *
 * O preço seria compilar o programa só quando a malha volta (o primeiro fogo,
 * a primeira rota, a primeira poça): `userData.aquecer` marca essas malhas, e
 * o desenho de aquecimento do boot as mostra só durante ele.
 */
import type * as THREE from 'three';
import { OTIM } from './otim';

/** Visível só com alguma instância (ou sempre, com a chave desligada). */
export function mostrarSeTem(malha: { count: number; visible: boolean }): void {
  malha.visible = malha.count > 0 || !OTIM.esconderVazias;
}

/**
 * Mostra, para o desenho de aquecimento, as malhas marcadas com
 * `userData.aquecer` que estão invisíveis. Devolve as que mudaram.
 */
export function mostrarParaAquecer(cena: THREE.Object3D): THREE.Object3D[] {
  const mostradas: THREE.Object3D[] = [];
  cena.traverse((o) => {
    if (o.userData.aquecer === true && !o.visible) {
      o.visible = true;
      mostradas.push(o);
    }
  });
  return mostradas;
}

/** Devolve a invisibilidade depois do aquecimento. */
export function esconderAposAquecer(mostradas: readonly THREE.Object3D[]): void {
  for (const o of mostradas) o.visible = false;
}
