import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WebGLGeometries } from 'three/src/renderers/webgl/WebGLGeometries.js';
import { categoriaDe } from '../src/visibilidade';
import { foraDaSombra, gramaDaFrente, gramaRecortada, opacosAntesDaGrama } from '../src/visibilidade_etapas';

/** Uma camada de grama de 3 instâncias em z = −10, 0 e +10 (a câmera olha de +z para −z), com a gêmea do pré-passe. */
function cenaDeGrama(): { cena: THREE.Scene; malha: THREE.InstancedMesh; gemea: THREE.InstancedMesh; camera: THREE.OrthographicCamera } {
  const cena = new THREE.Scene();
  const grupo = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aEstilo', new THREE.InstancedBufferAttribute(new Float32Array([1, 2, 3]), 1));
  const malha = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3);
  malha.name = 'cartoes:0';
  for (const [i, z] of [-10, 0, 10].entries()) malha.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, z));
  malha.setColorAt(0, new THREE.Color(1, 0, 0));
  malha.setColorAt(1, new THREE.Color(0, 1, 0));
  malha.setColorAt(2, new THREE.Color(0, 0, 1));
  const gemea = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3);
  gemea.instanceMatrix = malha.instanceMatrix;
  gemea.name = 'cartoes:0:pre';
  grupo.add(malha, gemea);
  cena.add(grupo);
  cena.updateMatrixWorld(true);
  // Câmera em z = 20 olhando para −z; a vista cobre z de 15 a −5 (perto 5, longe 25).
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 5, 25);
  camera.position.set(0, 0, 20);
  camera.updateMatrixWorld();
  return { cena, malha, gemea, camera };
}

const zDe = (m: THREE.InstancedMesh): number[] =>
  Array.from({ length: m.count }, (_, i) => new THREE.Matrix4().fromArray(m.instanceMatrix.array, i * 16).elements[14]);

describe('AC20 — variantes do estudo de visibilidade', () => {
  it('categorias pelo nome, como as etapas do TESTE DE GPU', () => {
    const o = (nome: string, tipo?: string): THREE.Object3D => {
      const x = new THREE.Object3D();
      x.name = nome;
      if (tipo) x.userData.tipo = tipo;
      return x;
    };
    expect(categoriaDe(o('cartoes:3:pre'))).toBe('grama-cartao-pre');
    expect(categoriaDe(o('cartoes:3'))).toBe('grama-cartao');
    expect(categoriaDe(o('prepasse:flora:Folhas_Carvalho'))).toBe('copas-pre');
    expect(categoriaDe(o('flora:Folhas_Carvalho', 'copa'))).toBe('copas');
    expect(categoriaDe(o('flora:Troncos_Carvalho', 'tronco'))).toBe('troncos');
    expect(categoriaDe(o('flora:Sub_bosque', 'sub_bosque'))).toBe('plantas');
    expect(categoriaDe(o('sombra-bloco:1:0,0|Folhas_Salgueiro'))).toBe('copas');
    expect(categoriaDe(o('sombra-bloco:1:0,0|Troncos_Salgueiro'))).toBe('troncos');
    expect(categoriaDe(o('sombra-bloco:1:0,0|pedra-chao'))).toBe('chao-pedras');
    expect(categoriaDe(o('sombra-junta:0,0|terreno_gerado'))).toBe('chao');
    expect(categoriaDe(o('sombra-junta:0,0|sombra-moita-beira'))).toBe('moitas');
    expect(categoriaDe(o('terreno_gerado'))).toBe('chao');
    expect(categoriaDe(o('beira:5'))).toBe('moitas');
  });

  it('grama da frente para trás: a ordem pela vista, a gêmea junto, e o desfazer devolve tudo', () => {
    const { cena, malha, gemea, camera } = cenaDeGrama();
    const antes = { geo: malha.geometry, im: malha.instanceMatrix, ic: malha.instanceColor, n: malha.count };
    const desfazer = gramaDaFrente(cena, camera);
    expect(zDe(malha)).toEqual([10, 0, -10]);
    expect(Array.from(malha.geometry.getAttribute('aEstilo').array)).toEqual([3, 2, 1]);
    expect(Array.from(malha.instanceColor!.array.slice(0, 3))).toEqual([0, 0, 1]);
    expect(gemea.geometry).toBe(malha.geometry);
    expect(gemea.instanceMatrix).toBe(malha.instanceMatrix);
    // A geometria rasa divide os atributos de vértice com a original.
    expect(malha.geometry.getAttribute('position')).toBe(antes.geo.getAttribute('position'));
    desfazer();
    expect(malha.geometry).toBe(antes.geo);
    expect(malha.instanceMatrix).toBe(antes.im);
    expect(malha.instanceColor).toBe(antes.ic);
    expect(malha.count).toBe(3);
    expect(gemea.geometry).toBe(antes.geo);
    expect(gemea.instanceMatrix).toBe(antes.im);
    expect(zDe(malha)).toEqual([-10, 0, 10]);
  });

  it.each([['da frente', gramaDaFrente], ['recortada', gramaRecortada]] as const)('grama %s: o desfazer solta da GPU todos os buffers novos e nenhum dos de antes', (_nome, variar) => {
    const { cena, malha, camera } = cenaDeGrama();
    // O registro de buffers do three: o que subiu e o dispose da geometria não soltou.
    const vivos = new Set<unknown>();
    // (Os tipos do pacote não têm o 4º argumento, os estados de VAO.)
    const Registro = WebGLGeometries as unknown as new (...a: unknown[]) => WebGLGeometries;
    const registro = new Registro({}, { remove: (a: unknown) => vivos.delete(a) }, { memory: { geometries: 0 } }, { releaseStatesOfGeometry: () => {} });
    const desenhar = (): void => {
      const g = malha.geometry;
      registro.get(malha, g);
      for (const a of [g.index, ...Object.values(g.attributes), malha.instanceMatrix, malha.instanceColor]) vivos.add(a);
    };
    desenhar();
    const antes = [...vivos];
    const desfazer = variar(cena, camera);
    desenhar();
    expect(vivos.size).toBe(antes.length + 3);
    desfazer();
    expect(vivos.size).toBe(antes.length);
    for (const a of antes) expect(vivos.has(a)).toBe(true);
  });

  it('grama recortada: só as instâncias que tocam a vista, na ordem de antes', () => {
    const { cena, malha, gemea, camera } = cenaDeGrama();
    // Instância em z = −10 fica a 30 da câmera, além do longe (25) mais a folga.
    const desfazer = gramaRecortada(cena, camera, 0.6);
    expect(zDe(malha)).toEqual([0, 10]);
    expect(gemea.count).toBe(2);
    expect(Array.from(malha.geometry.getAttribute('aEstilo').array)).toEqual([2, 3]);
    desfazer();
    expect(malha.count).toBe(3);
    expect(gemea.count).toBe(3);
  });

  it('opacos antes da grama: só o renderOrder (também o lido por getter), sem os tufos; o desfazer devolve o getter', () => {
    const cena = new THREE.Scene();
    const planta = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    planta.name = 'flora:Sub_bosque';
    planta.userData.tipo = 'sub_bosque';
    const tufo = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    tufo.name = 'prepasse:flora:Folhas_Mata';
    const cerda = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    cerda.name = 'tufos:0';
    let chave = false;
    Object.defineProperty(tufo, 'renderOrder', { configurable: true, get: () => (chave ? -1 : 0), set: () => {} });
    const cartao = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    cartao.name = 'cartoes:0';
    const agua = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
    agua.name = 'flora:Sub_bosque';
    cena.add(planta, tufo, cerda, cartao, agua);
    const desfazer = opacosAntesDaGrama(cena);
    expect(planta.renderOrder).toBe(-3);
    expect(tufo.renderOrder).toBe(-3);
    expect(cartao.renderOrder).toBe(0);
    // Os tufos ficam: sem pré-passe, antes do cartão eles se sombreariam inteiros.
    expect(cerda.renderOrder).toBe(0);
    expect(agua.renderOrder).toBe(0);
    desfazer();
    expect(planta.renderOrder).toBe(0);
    chave = true;
    expect(tufo.renderOrder).toBe(-1);
  });

  it('fora da sombra: só a categoria pedida, e volta', () => {
    const cena = new THREE.Scene();
    const tronco = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    tronco.name = 'flora:Troncos_Mata';
    tronco.userData.tipo = 'tronco';
    tronco.castShadow = true;
    const copa = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    copa.name = 'flora:Folhas_Mata';
    copa.castShadow = true;
    cena.add(tronco, copa);
    const desfazer = foraDaSombra(cena, ['troncos']);
    expect([tronco.castShadow, copa.castShadow]).toEqual([false, true]);
    desfazer();
    expect([tronco.castShadow, copa.castShadow]).toEqual([true, true]);
  });
});
