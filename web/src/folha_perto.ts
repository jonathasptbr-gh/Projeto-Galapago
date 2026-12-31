/**
 * A FOLHA DE PERTO: a moita perto da câmera desenha a malha com a beira macia (`sim/beira_macia`), e só ela; de longe a
 * curva é menor que o pixel. A troca é só do desenho da tela: a sombra, o reflexo e o corte por vista leem a de sempre.
 */
import * as THREE from 'three';
import { dividirBeira } from './sim/beira_macia';

/** A fração da meia altura da tela que 1 u ocupa quando a folha de perto passa a valer (~110 px por u em 1575 px): a vista de sempre fica fora. */
const PERTO = 0.14;
/** Sai um pouco mais longe do que entra: na divisa, não pisca. */
const FOLGA = 0.9;

/** A forma de perto de cada geometria que a usa. */
const formas = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** As malhas que desenharam a de perto no último quadro. */
const perto = new WeakSet<THREE.Object3D>();

/** Daqui em diante `geo` desenha de perto a `forma`; `null`, a de sempre. */
export function usarDePerto(geo: THREE.BufferGeometry, forma: THREE.BufferGeometry | null): void {
  if (forma) formas.set(geo, forma); else formas.delete(geo);
}

/** A forma de perto de `geo` (Float32, sem índice), do dono dela; `null` se não há folha. */
export function criarFormaDePerto(geo: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const corte = dividirBeira(geo.getAttribute('position').array);
  if (!corte) return null;
  const { de, ate, bojo } = corte, nova = new THREE.BufferGeometry();
  nova.name = `${geo.name}|perto`;
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome], t = a.itemSize, d = new Float32Array(de.length * t);
    for (let v = 0; v < de.length; v++) for (let c = 0; c < t; c++) {
      d[v * t + c] = (a.array[de[v] * t + c] + a.array[ate[v] * t + c]) / 2 + (nome === 'position' ? bojo[v * 3 + c] : 0);
    }
    nova.setAttribute(nome, new THREE.BufferAttribute(d, t));
  }
  // A mesma esfera: o corte por instância não refaz a conta na troca, e a folga dele cobre o bojo.
  nova.boundingSphere = geo.boundingSphere;
  return nova;
}

const _vista = new THREE.Matrix4();

/** A geometria que `m` desenha na tela: a de perto, se alguma instância dela aparece grande para `camera`. */
export function geometriaNaTela(m: THREE.Mesh, camera: THREE.Camera): THREE.BufferGeometry {
  const forma = formas.get(m.geometry);
  if (!forma || !(m as THREE.InstancedMesh).isInstancedMesh) return m.geometry;
  const { count, instanceMatrix: { array: a } } = m as THREE.InstancedMesh, p = camera.projectionMatrix.elements;
  const v = _vista.multiplyMatrices(camera.matrixWorldInverse, m.matrixWorld).elements;
  const limite = perto.has(m) ? PERTO * FOLGA : PERTO;
  let grande = false;
  for (let k = 12; k < count * 16 && !grande; k += 16) {
    // O divisor da projeção: 1 na ortográfica, a profundidade na perspectiva.
    const w = p[11] * (v[2] * a[k] + v[6] * a[k + 1] + v[10] * a[k + 2] + v[14]) + p[15];
    grande = w > 0 && p[5] > limite * w;
  }
  if (grande) perto.add(m); else perto.delete(m);
  return grande ? forma : m.geometry;
}
