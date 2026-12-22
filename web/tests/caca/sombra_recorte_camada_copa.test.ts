import * as THREE from 'three';
import { expect, it } from 'vitest';
import { gemeaDePrepasseT3 } from '../../src/copa_t3_view';
import { criarEsmaecer, marcarEsmaecivel } from '../../src/sombra_esmaecer';

// B53: a faixa que sai da janela vira fantasma (camada só de sombra) e volta ao chunk guardado.
it('a copa T3 volta à camada da câmera depois de sair da janela', () => {
  const chunk = new THREE.Group(), flora = new THREE.Group();
  marcarEsmaecivel(flora);
  chunk.add(flora);
  const copa = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 2);
  copa.castShadow = true;
  const tronco = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 2);
  tronco.castShadow = true;
  gemeaDePrepasseT3(copa, (m) => m as THREE.Material);
  flora.add(copa, tronco);
  const e = criarEsmaecer();
  e.sair([chunk], 0);
  e.concluir();
  const camera = new THREE.OrthographicCamera();
  console.log('máscaras depois da volta (esperado 1 e 1): copa', copa.layers.mask, 'tronco', tronco.layers.mask);
  expect(flora.parent).toBe(chunk);
  expect(tronco.layers.test(camera.layers)).toBe(true);
  expect(copa.layers.test(camera.layers)).toBe(true);
});
