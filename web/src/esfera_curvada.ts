import * as THREE from 'three';
import { eixoDaCurva } from './sim/curva_arvore';

/*
 * A ESFERA DE CADA ÁRVORE DA BEIRA (DS33).
 *
 * A geometria do chunk com alguma árvore curvada leva uma esfera folgada
 * (`FOLGA_ESFERA_CURVADA`), que serve à malha inteira. Nos cortes por
 * instância (contorno da sombra, recorte da tela) cada árvore usa a esfera da
 * malha reta, andada pela curva dela (`aCurva`).
 */

/** Quanto a esfera da malha reta cresce para cobrir qualquer árvore curvada do chunk. */
export const FOLGA_ESFERA_CURVADA = 1.8;

const retas = new WeakMap<THREE.Sphere, THREE.Sphere>();
/** `esfera` (a da geometria, que as gêmeas dividem) cobre árvores com `aCurva` cuja malha reta cabe em `reta` (`null`: não se sabe). */
export function registrarEsferaReta(esfera: THREE.Sphere, reta: THREE.Sphere | null): void {
  if (reta === null) retas.delete(esfera);
  else retas.set(esfera, reta);
}
export const esferaRetaDe = (esfera: THREE.Sphere): THREE.Sphere | undefined => retas.get(esfera);

/** A esfera (espaço da malha) que cobre a árvore `i` de `geo` em `saida`. Falso (e a esfera da geometria) sem a reta. */
export function esferaDaArvore(geo: THREE.BufferGeometry, esfera: THREE.Sphere, i: number, saida: THREE.Sphere): boolean {
  const reta = retas.get(esfera), curva = geo.attributes.aCurva as THREE.BufferAttribute | undefined;
  if (reta === undefined || curva === undefined) {
    saida.copy(esfera);
    return false;
  }
  saida.copy(reta);
  const c = curva.array, o = i * 4, angulo = c[o + 2], encaixe = c[o + 3];
  if (!(angulo > 0)) return true;
  const L = Math.max(Math.abs(encaixe), 1e-3), [avanco, altura] = eixoDaCurva(L, angulo, L);
  if (encaixe < 0) {
    // A copa só anda com o eixo no encaixe.
    saida.center.x += c[o] * avanco;
    saida.center.y += altura - L;
    saida.center.z += c[o + 1] * avanco;
  } else {
    // O tronco: o eixo anda no máximo isto, no encaixe, e a seção gira até `angulo` em volta dele.
    saida.radius += Math.hypot(avanco, altura - L) + angulo * (reta.radius + Math.hypot(reta.center.x, reta.center.z));
  }
  return true;
}
