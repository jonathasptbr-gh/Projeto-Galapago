import { expect, it } from 'vitest';
import * as THREE from 'three';
import fogoJson from '../../../dados/fogo.json';
import { criarFogoView } from '../../src/fogo_view';
import { Fogo } from '../../src/sim/fogo';

/** Uma cena com a conta de malhas do jogo (medida: 458 malhas `flora:*`, 1796 objetos) e a marca de trechos já apagados. */
it('fogo apagado e nada mudando: a flora não devia ser refeita', () => {
  const raiz = new THREE.Scene();
  for (let k = 0; k < 458; k++) {
    const m = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 20);
    m.name = 'flora:x'; m.userData.tipo = ['copa', 'tronco', 'sub_bosque', 'rocha'][k % 4];
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(60).fill(1), 3);
    for (let i = 0; i < 20; i++) m.setMatrixAt(i, new THREE.Matrix4().setPosition((k * 7 + i * 3) % 80, 0, (k * 3 + i) % 80));
    raiz.add(m);
  }
  for (let k = 0; k < 1300; k++) raiz.add(new THREE.Object3D());
  let percursos = 0;
  const tr = raiz.traverse; raiz.traverse = function (f) { percursos++; return tr.call(this, f); };
  const saida: number[] = [];
  for (const focos of [5, 25, 50]) {
    const f = new Fogo(80, 80, [0, 0], 1, fogoJson);
    for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) f.definirCelula({ x, y: z }, { capim: 1, arbusto: 0.5, arvore: (x + z) % 7 ? 0 : 1, umidade: 0.15 });
    const view = criarFogoView(raiz);
    for (let k = 0; k < focos; k++) f.acender({ x: 5 + (k % 8) * 9, y: 5 + Math.floor(k / 8) * 9 });
    for (let t = 0; t < 400; t++) f.passo(0.1);
    expect(f.queimando()).toBe(0);
    const passo = (n: number): void => { for (let t = 0; t < n; t++) view.atualizar(f, t, 0.5, { x: 40, z: 40 }, () => 0); };
    passo(20);
    percursos = 0;
    const a = process.cpuUsage(); passo(100); const b = process.cpuUsage(a);
    console.log(`${focos} focos, ${f.nAtivos} células marcadas, fogo.versao parada: ${percursos} percursos da cena em 100 refrescos (ESPERADO 0), CPU ${((b.user + b.system) / 1e5).toFixed(2)} ms cada um`);
    saida.push(percursos);
  }
  expect(saida).toEqual([0, 0, 0]);
});
