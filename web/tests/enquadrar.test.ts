/** O enquadre do menu: o corpo inteiro no meio da tela, na parte livre dela, e cada animal num tamanho parecido. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALTURA_CAMERA_MIN, CameraRig } from '../src/controls';
import { caixaNaTela, enquadre, type Vaga } from '../src/enquadrar';

/** Um corpo de `l` × `a` × `f` (m) num osso, deslocado da raiz como o da cobra, virado `giro`. */
function corpo(l: number, a: number, f: number, giro: number): THREE.Group {
  const geo = new THREE.BoxGeometry(l, a, f, 4, 2, 12), n = geo.getAttribute('position').count, osso = new THREE.Bone();
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  const malha = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  malha.add(osso);
  malha.bind(new THREE.Skeleton([osso]));
  osso.position.set(0, a / 2, -f / 2);
  const raiz = new THREE.Group().add(malha);
  raiz.position.set(1000, 7, -500);
  raiz.rotation.y = giro;
  return raiz;
}

describe('o enquadre do menu', () => {
  const telas: [string, number, number, Vaga][] = [
    ['em pé', 390, 844, { esquerda: 0, direita: 1, cima: 0.08, baixo: 0.76 }], ['deitado', 844, 390, { esquerda: 0.31, direita: 1, cima: 0.14, baixo: 1 }],
    ['computador', 1600, 900, { esquerda: 0.17, direita: 1, cima: 0.06, baixo: 1 }],
  ];
  const corpos: [string, number, number, number][] = [['pequeno', 0.36, 0.3, 0.36], ['comprido', 0.15, 0.12, 2.6], ['alto', 0.3, 1, 0.6]];
  it.each(telas.flatMap(([tela, w, h, vaga]) => corpos.map(([nome, ...m]) => ({ tela, nome, w, h, vaga, m }))))('$tela, o $nome: inteiro na vaga, no centro da tela se cabe', ({ w, h, vaga, m, nome }) => {
    const rig = new CameraRig(), raiz = corpo(m[0], m[1], m[2], 0.65);
    rig.setViewport(w, h);
    rig.setHeight(ALTURA_CAMERA_MIN);
    rig.focusOn(raiz.position.x, raiz.position.y, raiz.position.z);
    const caixa = caixaNaTela(raiz, rig.camera);
    const cabe = enquadre(caixa, rig.alturaNaTela, rig.aspect, vaga), eixo = (k: number): THREE.Vector3 => new THREE.Vector3().setFromMatrixColumn(rig.camera.matrixWorld, k);
    rig.enquadrar(cabe.parte);
    rig.ela.copy(raiz.position).add(caixa.meio);
    const foco = rig.ela.clone().addScaledVector(eixo(0), cabe.lado).addScaledVector(eixo(1), cabe.alto);
    rig.focusOn(foco.x, foco.y, foco.z);
    rig.camera.updateMatrixWorld();
    const min = new THREE.Vector2(Infinity, Infinity), max = new THREE.Vector2(-Infinity, -Infinity), v = new THREE.Vector3(), malha = raiz.children[0] as THREE.Mesh;
    raiz.updateMatrixWorld(true);
    for (let i = 0; i < malha.geometry.getAttribute('position').count; i++) {
      malha.getVertexPosition(i, v).applyMatrix4(malha.matrixWorld).project(rig.camera);
      min.min(v as unknown as THREE.Vector2);
      max.max(v as unknown as THREE.Vector2);
    }
    const largura = (max.x - min.x) / 2, altura = (max.y - min.y) / 2, x0 = (1 + min.x) / 2, y0 = (1 - max.y) / 2;
    for (const [de, tam, a, b] of [[x0, largura, vaga.esquerda, vaga.direita], [y0, altura, vaga.cima, vaga.baixo]]) {
      expect(de).toBeGreaterThan(a);
      expect(de + tam).toBeLessThan(b);
      // No centro da tela, ou encostado na beira que o impede.
      if (Math.min(0.5 - a, b - 0.5) > tam / 1.8) expect(de + tam / 2).toBeCloseTo(0.5, 1);
    }
    // A área coberta é a mesma para todos, em partes do lado curto; só o comprido encolhe, para caber.
    const tamanho = Math.sqrt(largura * w * altura * h * caixa.cheia) / Math.min(w, h);
    if (nome === 'comprido') expect(Math.max(largura / (vaga.direita - vaga.esquerda), tamanho / 0.25)).toBeGreaterThan(0.85);
    else expect(tamanho).toBeCloseTo(0.25, 1);
  });

  it('sem corpo para medir, ainda há o que mostrar', () => {
    const c = caixaNaTela(new THREE.Group(), new CameraRig().camera);
    expect(c).toMatchObject({ largura: 1, altura: 1 });
  });
});
