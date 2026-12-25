import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  cortarChunks,
  definirRecorteDeChunks,
  definirVolumeDeRecorte,
  estadoRecorte,
  ligarRecorteDeChunks,
  restaurarChunks,
  volumeDeRecorte,
} from '../src/recorte_chunks';

/** L3.2: recorte hierárquico por chunk, só para a câmera principal. */

const CHUNK = 16;

/** Gerador determinístico (os testes não usam `Math.random`). */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface Janela {
  cena: THREE.Scene;
  chunks: THREE.Group;
}

/** 5×5 chunks com chão, flora instanciada, grama com caixa própria e um ramo escondido. */
function janela(semente = 7): Janela {
  const r = sorteio(semente);
  const cena = new THREE.Scene();
  const chunks = new THREE.Group();
  cena.add(chunks);
  const geoChao = new THREE.PlaneGeometry(CHUNK, CHUNK).rotateX(-Math.PI / 2).translate(CHUNK / 2, 0, CHUNK / 2);
  const geoTronco = new THREE.CylinderGeometry(0.3, 0.3, 6).translate(0, 3, 0);
  // Como no jogo depois do primeiro desenho (o three calcula a esfera no 1º teste).
  geoChao.computeBoundingSphere();
  geoTronco.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial();
  const m = new THREE.Matrix4();
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const x0 = i * CHUNK, z0 = j * CHUNK;
      const g = new THREE.Group();
      g.name = `chunk:${i},${j}`;
      const chao = new THREE.Mesh(geoChao, mat);
      chao.position.set(x0, r() * 2, z0);
      chao.updateMatrix();
      g.add(chao);
      const flora = new THREE.Group();
      const arvores = new THREE.InstancedMesh(geoTronco, mat, 6);
      for (let k = 0; k < 6; k++) arvores.setMatrixAt(k, m.makeTranslation(x0 + r() * CHUNK, 0, z0 + r() * CHUNK));
      arvores.computeBoundingSphere();
      flora.add(arvores);
      g.add(flora);
      // Grama: caixa própria (a esfera não vale para o recorte, como no jogo).
      const grama = new THREE.InstancedMesh(geoTronco, mat, 1);
      grama.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + 8, 0, z0 + 8), 1);
      const caixa = new THREE.Box3(new THREE.Vector3(x0 - 0.5, -0.2, z0), new THREE.Vector3(x0 + CHUNK + 0.5, 0.8, z0 + CHUNK));
      grama.intersectsFrustum = function (this: THREE.InstancedMesh, f: THREE.Frustum): boolean {
        return f.intersectsBox(caixa.clone().applyMatrix4(this.matrixWorld));
      };
      definirVolumeDeRecorte(grama, { caixa: () => caixa, dono: grama });
      g.add(grama);
      const escondida = new THREE.Mesh(geoTronco, mat);
      escondida.name = 'escondida';
      escondida.visible = false;
      escondida.position.set(x0 + 4, 0, z0 + 4);
      escondida.updateMatrix();
      g.add(escondida);
      chunks.add(g);
    }
  }
  cena.updateMatrixWorld(true);
  return { cena, chunks };
}

function camera(x: number, z: number, yaw: number, meia: number): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-meia * 0.46, meia * 0.46, meia, -meia, 1, 200);
  const d = 60;
  c.position.set(x + Math.sin(yaw) * d * 0.7, 45, z + Math.cos(yaw) * d * 0.7);
  c.lookAt(x, 0, z);
  c.updateMatrixWorld(true);
  c.updateProjectionMatrix();
  return c;
}

/** O que o `projectObject` do three poria na lista, pelo mesmo teste. */
function listaDoThree(cena: THREE.Object3D, cam: THREE.Camera): Set<THREE.Object3D> {
  const f = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
  );
  const lista = new Set<THREE.Object3D>();
  const visitar = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && (!m.frustumCulled || m.intersectsFrustum(f))) lista.add(o);
    for (const c of o.children) visitar(c);
  };
  visitar(cena);
  return lista;
}

function mesmoConjunto(a: Set<THREE.Object3D>, b: Set<THREE.Object3D>): boolean {
  if (a.size !== b.size) return false;
  for (const o of a) if (!b.has(o)) return false;
  return true;
}

afterEach(() => {
  restaurarChunks();
  definirRecorteDeChunks(true);
  estadoRecorte.conferir = false;
});

describe('recorte hierárquico por chunk', () => {
  it('desenha o mesmo conjunto que o teste objeto a objeto, e corta chunks', () => {
    const { cena, chunks } = janela();
    const r = sorteio(3);
    let cortados = 0;
    for (let n = 0; n < 300; n++) {
      const cam = camera(r() * 100 - 10, r() * 100 - 10, r() * Math.PI * 2, 6 + r() * 16);
      const antes = listaDoThree(cena, cam);
      cortados += cortarChunks(chunks, cam);
      const depois = listaDoThree(cena, cam);
      restaurarChunks();
      expect(mesmoConjunto(antes, depois)).toBe(true);
    }
    expect(cortados).toBeGreaterThan(300 * 5);
  });

  it('conferência do próprio módulo: zero divergências', () => {
    const { chunks } = janela(11);
    estadoRecorte.conferir = true;
    estadoRecorte.divergencias = 0;
    estadoRecorte.conferidos = 0;
    const r = sorteio(5);
    for (let n = 0; n < 200; n++) {
      cortarChunks(chunks, camera(r() * 80, r() * 80, r() * 6.3, 8 + r() * 10));
      restaurarChunks();
    }
    expect(estadoRecorte.conferidos).toBeGreaterThan(0);
    expect(estadoRecorte.divergencias).toBe(0);
  });

  it('refaz a caixa quando a esfera, a caixa própria, a matriz ou um filho muda', () => {
    const { cena, chunks } = janela();
    const cam = camera(8, 8, 0.4, 8);
    const longe = chunks.children.find((c) => c.name === 'chunk:4,4')!;
    const confere = (): void => {
      cena.updateMatrixWorld(true);
      const antes = listaDoThree(cena, cam);
      cortarChunks(chunks, cam);
      const depois = listaDoThree(cena, cam);
      restaurarChunks();
      expect(mesmoConjunto(antes, depois)).toBe(true);
    };
    cortarChunks(chunks, cam);
    expect(longe.visible).toBe(false);
    restaurarChunks();

    // Instância levada para a vista (esfera recalculada no mesmo objeto).
    const arvores = longe.children[1].children[0] as THREE.InstancedMesh;
    arvores.setMatrixAt(0, new THREE.Matrix4().makeTranslation(8, 0, 8));
    arvores.computeBoundingSphere();
    confere();
    expect(listaDoThree(cena, cam).has(arvores)).toBe(true);

    // Filho novo na vista, dentro de um ramo do chunk.
    const outro = chunks.children.find((c) => c.name === 'chunk:3,4')!;
    const novo = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    novo.position.set(8, 0, 8);
    outro.children[1].add(novo);
    confere();
    expect(listaDoThree(cena, cam).has(novo)).toBe(true);

    // Ramo escondido que aparece na vista.
    const terceiro = chunks.children.find((c) => c.name === 'chunk:4,3')!;
    const escondida = terceiro.children.find((c) => c.name === 'escondida')!;
    escondida.position.set(8, 0, 8);
    escondida.visible = true;
    confere();
    expect(listaDoThree(cena, cam).has(escondida)).toBe(true);

    // Malha que muda de lugar (matriz de mundo).
    const quarto = chunks.children.find((c) => c.name === 'chunk:2,4')!;
    const chao = quarto.children[0] as THREE.Mesh;
    chao.position.set(0, 0, 0);
    chao.updateMatrix();
    confere();
    expect(listaDoThree(cena, cam).has(chao)).toBe(true);
  });

  it('com tudo congelado, como no jogo, a matriz não se confere, e o resto que muda ainda refaz a caixa', () => {
    const { cena, chunks } = janela(23);
    // O chão andou e a cena congelou depois de desenhada uma vez, na ordem do jogo.
    cena.traverse((o) => { o.matrixAutoUpdate = false; });
    const r = sorteio(9);
    const confere = (cam: THREE.Camera): Set<THREE.Object3D> => {
      cena.updateMatrixWorld();
      const antes = listaDoThree(cena, cam);
      cortarChunks(chunks, cam);
      const depois = listaDoThree(cena, cam);
      restaurarChunks();
      expect(mesmoConjunto(antes, depois)).toBe(true);
      return antes;
    };
    for (let n = 0; n < 100; n++) confere(camera(r() * 80, r() * 80, r() * 6.3, 8 + r() * 8));
    const cam = camera(8, 8, 0.4, 8), refeitas = estadoRecorte.refeitas;
    confere(cam);
    expect(estadoRecorte.refeitas).toBe(refeitas);
    const longe = chunks.children.find((c) => c.name === 'chunk:4,4')!;
    // Flora: a esfera muda no lugar e, depois, troca de objeto.
    const arvores = longe.children[1].children[0] as THREE.InstancedMesh;
    const antiga = arvores.boundingSphere!.clone();
    arvores.boundingSphere!.set(new THREE.Vector3(8, 0, 8), 2);
    expect(confere(cam).has(arvores)).toBe(true);
    arvores.boundingSphere = antiga;
    expect(confere(cam).has(arvores)).toBe(false);
    arvores.boundingSphere = new THREE.Sphere(new THREE.Vector3(8, 0, 8), 2);
    expect(confere(cam).has(arvores)).toBe(true);
    // Grama: a caixa declarada cresce (a altura do estilo, a estação).
    const terceiro = chunks.children.find((c) => c.name === 'chunk:4,3')!, grama = terceiro.children[2] as THREE.InstancedMesh;
    volumeDeRecorte(grama)!.caixa().min.set(0, -0.2, 0);
    expect(confere(cam).has(grama)).toBe(true);
    // Frutos: a malha escondida que aparece.
    const outro = chunks.children.find((c) => c.name === 'chunk:3,4')!, escondida = outro.children.find((c) => c.name === 'escondida') as THREE.Mesh;
    escondida.geometry = escondida.geometry.clone();
    escondida.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(8 - 52, 0, 8 - 68), 1);
    escondida.visible = true;
    expect(confere(cam).has(escondida)).toBe(true);
  });

  it('não corta o chunk com luz, sem frustumCulled ou com malha visível sem esfera', () => {
    const { chunks } = janela();
    const cam = camera(8, 8, 0.4, 8);
    const [a, b, c] = ['chunk:4,4', 'chunk:4,3', 'chunk:3,4'].map((n) => chunks.children.find((g) => g.name === n)!);
    a.add(new THREE.PointLight());
    (b.children[0] as THREE.Mesh).frustumCulled = false;
    const semEsfera = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    c.add(semEsfera);
    cortarChunks(chunks, cam);
    expect(a.visible).toBe(true);
    expect(b.visible).toBe(true);
    expect(c.visible).toBe(true);
    expect(semEsfera.geometry.boundingSphere).toBeNull();
    restaurarChunks();
  });

  it('o passe de sombra vê a cena inteira; outra câmera e a chave desligada não cortam', () => {
    const { cena, chunks } = janela();
    const principal = camera(8, 8, 0.4, 8);
    const vistosNaSombra: boolean[] = [];
    const renderer = {
      shadowMap: {
        render: (_l: THREE.Light[], s: THREE.Object3D): void => {
          s.traverse((o) => {
            if (o.parent === chunks) vistosNaSombra.push(o.visible);
          });
        },
      },
    } as unknown as THREE.WebGLRenderer;
    ligarRecorteDeChunks(renderer, cena, { camera: () => principal, chunks: () => chunks });
    const desenhar = (cam: THREE.Camera): number => {
      cena.onBeforeRender(renderer, cena, cam, null as unknown as THREE.BufferGeometry, null as unknown as THREE.Material, null as unknown as THREE.Group);
      const escondidos = chunks.children.filter((g) => !g.visible).length;
      renderer.shadowMap.render([], cena, cam);
      cena.onAfterRender(renderer, cena, cam, null as unknown as THREE.BufferGeometry, null as unknown as THREE.Material, null as unknown as THREE.Group);
      return escondidos;
    };
    expect(desenhar(principal)).toBeGreaterThan(5);
    expect(vistosNaSombra.length).toBe(25);
    expect(vistosNaSombra.every((v) => v)).toBe(true);
    expect(chunks.children.every((g) => g.visible)).toBe(true);
    expect(desenhar(camera(8, 8, 0.4, 8))).toBe(0);
    // Desligado (o aquecimento do boot): nenhum chunk sai.
    definirRecorteDeChunks(false);
    expect(desenhar(principal)).toBe(0);
  });
});
