import * as THREE from 'three';
import { criarRochaDaMontanha } from './flora_detalhada';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import type { LoteLajes } from './sim/mapa/laje_malha';
import { PAREDOES_NOVOS } from './sim/mapa/relevo_opcao';

/**
 * AS LAJES GRANDES NA TELA (MA4d): uma malha por chunk, já pronta do Worker, no
 * grupo `chao-pedras`, com o material do paredão, molhada e com neve.
 */

export function materialDasLajes(chao: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms): THREE.MeshLambertMaterial {
  const mat = criarRochaDaMontanha(chao, true);
  mat.name = 'laje-montanha';
  // Na montanha de pedra, o fundo de uma junta é rocha, e não o céu.
  if (PAREDOES_NOVOS.ligada) mat.side = THREE.DoubleSide;
  if (nuvens) comSombraDeNuvens(mat, nuvens);
  return mat;
}

/** A malha das lajes de um lote; `origem` é o canto de mundo do chunk. */
export function malhaDeLajes(lote: LoteLajes, mat: THREE.Material, [x0, z0]: readonly [number, number]): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(lote.posicoes, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(lote.normais, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(lote.cores, 4, true));
  g.setIndex(new THREE.BufferAttribute(lote.indices, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat);
  m.name = `lajes:${x0 / TAMANHO_CHUNK},${z0 / TAMANHO_CHUNK}`;
  m.position.set(x0, 0, z0);
  m.receiveShadow = true;
  // A sombra do degrau é o tom escuro do pé: no mapa de sombra ela não passaria de um texel.
  m.castShadow = !!lote.blocos;
  if (lote.blocos) {
    m.onBeforeShadow = () => g.setDrawRange(0, lote.blocos!);
    m.onAfterShadow = () => g.setDrawRange(0, Infinity);
  }
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}
