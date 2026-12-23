import * as THREE from 'three';
import { definirVolumeDeRecorte } from './recorte_chunks';

const _caixa = new THREE.Box3();

/**
 * CARTÕES SOLTOS SOBRE O CHÃO: a malha instanciada de um pedaço do lote de um
 * chunk, em coordenada de mundo, que recebe sombra e some fora da tela pela
 * própria `caixa`. As instâncias são as de `de` a `ate` nos buffers do lote,
 * sem cópia; os três números de cada uma chegam ao shader em `instanceColor`.
 */
export function malhaDeCartoes(
  nome: string, geo: THREE.BufferGeometry, mat: THREE.Material,
  matrizes: Float32Array, dados: Float32Array, de: number, ate: number, caixa: THREE.Box3,
): THREE.InstancedMesh {
  // Nasce com 0 e recebe a vista do buffer do lote (como a grama).
  const m = new THREE.InstancedMesh(geo, mat, 0);
  m.name = nome;
  m.count = ate - de;
  m.instanceMatrix = new THREE.InstancedBufferAttribute(matrizes.subarray(de * 16, ate * 16), 16);
  m.instanceColor = new THREE.InstancedBufferAttribute(dados.subarray(de * 3, ate * 3), 3);
  m.receiveShadow = true;
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  m.boundingBox = caixa;
  m.boundingSphere = caixa.getBoundingSphere(new THREE.Sphere());
  m.intersectsFrustum = function (this: THREE.InstancedMesh, f: THREE.Frustum): boolean {
    return f.intersectsBox(_caixa.copy(caixa).applyMatrix4(this.matrixWorld));
  };
  definirVolumeDeRecorte(m, { caixa: () => caixa, dono: m });
  return m;
}
