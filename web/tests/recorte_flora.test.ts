import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cortarFloraNaTela, estadoRecorteFlora, raioDeRecorte, registrarRecorteFlora } from '../src/recorte_flora';
import { FOLGA_ESFERA_CURVADA, esferaDaArvore, registrarEsferaReta } from '../src/esfera_curvada';
import { esquecerTrocas, reaplicarContagens, restaurarTrocas, SelecaoInstancias } from '../src/recorte_instancias';

/** Planos da vista no formato do recorte (6 × nx, ny, nz, d). */
function planosDe(cam: THREE.Camera): Float32Array {
  cam.updateMatrixWorld();
  const pv = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const f = new THREE.Frustum().setFromProjectionMatrix(pv);
  const p = new Float32Array(24);
  f.planes.forEach((pl, i) => p.set([pl.normal.x, pl.normal.y, pl.normal.z, pl.constant], i * 4));
  return p;
}

/** A resposta por força bruta: as esferas que tocam a vista (a regra do `Frustum.intersectsSphere`). */
function bruta(cam: THREE.Camera, e: Float32Array, n: number): number[] {
  cam.updateMatrixWorld();
  const pv = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const f = new THREE.Frustum().setFromProjectionMatrix(pv);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (f.intersectsSphere(new THREE.Sphere(new THREE.Vector3(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]), e[i * 4 + 3]))) out.push(i);
  }
  return out;
}

function aleatorio(semente: number): () => number {
  let s = semente;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

describe('recorte da flora por instância na tela (lote 9b)', () => {
  it('a seleção pelos baldes é a da força bruta, em ordem crescente, e só muda quando a vista muda', () => {
    const r = aleatorio(11);
    for (const n of [5, 40, 300]) {
      const s = new SelecaoInstancias();
      s.esferas = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) s.esferas.set([r() * 16 - 40, r() * 6, r() * 16 + 10, 0.3 + r() * 4], i * 4);
      s.agrupar(n);
      const cam = new THREE.PerspectiveCamera(50, 0.5, 0.5, 400);
      for (let q = 0; q < 60; q++) {
        cam.position.set(-32 + (r() - 0.5) * 30, 20 + r() * 10, 30 + r() * 20);
        cam.lookAt(-32 + (r() - 0.5) * 20, 0, 18 + (r() - 0.5) * 10);
        const p = planosDe(cam);
        s.testar(p);
        expect([...s.sel.subarray(0, s.k)]).toEqual(bruta(cam, s.esferas, n));
        // A mesma vista de novo: nada muda.
        expect(s.testar(p)).toBe(false);
      }
    }
  });

  it('a folga cobre o que o vértice anda (vento, pêndulo, frondes) e nunca é menor que a esfera', () => {
    for (const tipo of ['copa', 'tronco', 'samambaia', 'sub_bosque', 'arbusto', 'rocha']) {
      expect(raioDeRecorte(tipo, 3, 1.2)).toBeGreaterThan(3);
    }
    // Copa: balanço (≤ 1,01 u local) na escala + brisa e passagem; o salgueiro soma o pêndulo (0,8 u local).
    expect(raioDeRecorte('copa', 4, 2)).toBeGreaterThanOrEqual(4 + 2.02 + 0.25);
    expect(raioDeRecorte('copa', 4, 2, true)).toBeGreaterThanOrEqual(4 + 3.62 + 0.25);
    // Fronde (e haste da taboa) a 0,6 rad: corda ≤ 0,6 × 2r.
    for (const tipo of ['samambaia', 'sub_bosque', 'beira', 'arbusto']) expect(raioDeRecorte(tipo, 1, 1)).toBeGreaterThanOrEqual(1 + 1.2 + 0.4);
  });

  it('na cena: troca geometria e contagem, compacta matriz, cor e aCurva na mesma ordem e devolve tudo', () => {
    const cena = new THREE.Scene();
    const chunk = new THREE.Group();
    chunk.position.set(100, 0, 0);
    cena.add(chunk);
    const base = new THREE.BoxGeometry(1, 2, 1);
    base.computeBoundingSphere();
    const n = 64;
    const geo = new THREE.BufferGeometry();
    for (const nome of Object.keys(base.attributes)) geo.setAttribute(nome, base.attributes[nome]);
    geo.setIndex(base.index);
    const curvas = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) curvas[i] = i * 0.5;
    geo.setAttribute('aCurva', new THREE.InstancedBufferAttribute(curvas, 4));
    geo.boundingSphere = base.boundingSphere!.clone();
    const malha = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), n);
    malha.name = 'flora:Teste';
    malha.userData = { tipo: 'arbusto' };
    const m = new THREE.Matrix4();
    // Uma fileira de 64 u ao longo de x (no chunk): a vista estreita pega só uma parte.
    for (let i = 0; i < n; i++) {
      malha.setMatrixAt(i, m.makeTranslation(i - 32, 0, 0));
      malha.setColorAt(i, new THREE.Color(i / n, 0, 1 - i / n));
    }
    malha.computeBoundingSphere();
    chunk.add(malha);
    cena.updateMatrixWorld(true);
    registrarRecorteFlora(malha);

    const cam = new THREE.PerspectiveCamera(20, 1, 1, 200);
    cam.position.set(100, 5, 40);
    cam.lookAt(100, 0, 0);
    cam.updateMatrixWorld();
    cortarFloraNaTela(cena, cam);
    expect(malha.geometry).not.toBe(geo);
    const k = malha.count;
    expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(n);
    expect(estadoRecorteFlora.cortadas).toBe(1);
    // As escolhidas: as de esfera (com folga) na vista, em ordem.
    const g = malha.geometry;
    const im = g.getAttribute('instanceMatrix') as THREE.InstancedBufferAttribute;
    const ic = g.getAttribute('instanceColor') as THREE.InstancedBufferAttribute;
    const ac = g.getAttribute('aCurva') as THREE.InstancedBufferAttribute;
    expect(g.getAttribute('position')).toBe(geo.getAttribute('position'));
    expect(g.index).toBe(geo.index);
    const xs: number[] = [];
    for (let j = 0; j < k; j++) {
      const i = Math.round((im.array as Float32Array)[j * 16 + 12]) + 32;
      xs.push(i);
      expect((ac.array as Float32Array)[j * 4]).toBe(curvas[i * 4]);
      expect((ic.array as Float32Array)[j * 3]).toBeCloseTo(i / n);
    }
    for (let j = 1; j < xs.length; j++) expect(xs[j]).toBeGreaterThan(xs[j - 1]);
    // O objeto segue com a matriz, a cor e a esfera originais.
    expect(malha.instanceMatrix.count).toBe(n);
    // O passe de sombra / o fim do desenho devolvem.
    restaurarTrocas();
    expect(malha.geometry).toBe(geo);
    expect(malha.count).toBe(n);

    // O fogo mexe na original: a cópia acompanha no quadro seguinte.
    const meio = xs[xs.length >> 1] - 32;
    malha.setMatrixAt(meio + 32, m.makeScale(0.5, 0.5, 0.5).setPosition(meio, 0, 0));
    malha.instanceMatrix.needsUpdate = true;
    cortarFloraNaTela(cena, cam);
    const im2 = malha.geometry.getAttribute('instanceMatrix') as THREE.InstancedBufferAttribute;
    const j2 = Array.from({ length: malha.count }, (_, j) => (im2.array as Float32Array)[j * 16 + 12]).indexOf(meio);
    expect(j2).toBeGreaterThanOrEqual(0);
    expect((im2.array as Float32Array)[j2 * 16]).toBe(0.5);
    restaurarTrocas();

    // Câmera que vê a fileira inteira: sem troca.
    cam.position.set(100, 5, 400);
    cam.lookAt(100, 0, 0);
    cam.updateMatrixWorld();
    cortarFloraNaTela(cena, cam);
    expect(malha.geometry).toBe(geo);
    expect(malha.count).toBe(n);

    // Descarte: a malha sai do registro e a geometria do recorte é solta sem levar a compartilhada.
    malha.dispose();
    expect(geo.getAttribute('position')).toBeDefined();
  });

  it('DS52: a malha que toca a vista sem nenhuma instância nela sai da lista da tela, e volta inteira para a sombra e no fim do desenho', () => {
    const cena = new THREE.Scene(), malha = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    malha.userData = { tipo: 'rocha' };
    // Duas pedras longe uma da outra: a esfera da malha cobre o meio, onde não há nenhuma.
    malha.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-40, 0, 0));
    malha.setMatrixAt(1, new THREE.Matrix4().makeTranslation(40, 0, 0));
    malha.computeBoundingSphere();
    cena.add(malha);
    cena.updateMatrixWorld(true);
    registrarRecorteFlora(malha);
    const olhar = (x: number): THREE.Camera => { const c = new THREE.PerspectiveCamera(20, 1, 1, 200); c.position.set(x, 5, 30); c.lookAt(x, 0, 0); c.updateMatrixWorld(); return c; };
    for (let volta = 0; volta < 2; volta++) {
      cortarFloraNaTela(cena, olhar(0));
      expect([malha.count, malha.visible]).toEqual([0, false]);
      // O passe de sombra vê a malha de antes, e a lista da tela já se fez.
      restaurarTrocas();
      expect([malha.count, malha.visible]).toEqual([2, true]);
      reaplicarContagens();
      expect(malha.visible).toBe(true);
      esquecerTrocas();
      expect([malha.count, malha.visible]).toEqual([2, true]);
      cortarFloraNaTela(cena, olhar(40));
      expect([malha.count, malha.visible]).toEqual([1, true]);
      esquecerTrocas();
    }
    // Quem já estava escondida continua: o recorte não a mostra.
    malha.visible = false;
    cortarFloraNaTela(cena, olhar(0));
    esquecerTrocas();
    expect(malha.visible).toBe(false);
    malha.dispose();
  });

  it('DS33: a árvore curvada se corta pela esfera dela, e nenhuma que toca a vista sai', () => {
    const cena = new THREE.Scene(), n = 64, geo = new THREE.SphereGeometry(1, 6, 6), curvas = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) curvas.set([1, 0, (i % 3) * 0.1, i % 2 === 0 ? 3 : -3], i * 4);
    geo.setAttribute('aCurva', new THREE.InstancedBufferAttribute(curvas, 4));
    const reta = new THREE.Sphere(new THREE.Vector3(), 3), esfera = new THREE.Sphere(new THREE.Vector3(), 3 * FOLGA_ESFERA_CURVADA);
    geo.boundingSphere = esfera;
    const cam = new THREE.PerspectiveCamera(20, 1, 1, 200);
    cam.position.set(0, 5, 40);
    cam.lookAt(0, 0, 0);
    /** As árvores (posição x) que ficam, com ou sem a esfera reta registrada. */
    const ficam = (): number[] => {
      const malha = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), n);
      malha.name = 'flora:Teste';
      malha.userData = { tipo: 'copa' };
      malha.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
      for (let i = 0; i < n; i++) malha.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i - 32, 0, 0));
      cena.add(malha);
      cena.updateMatrixWorld(true);
      registrarRecorteFlora(malha);
      cortarFloraNaTela(cena, cam);
      const im = malha.geometry.getAttribute('instanceMatrix') as THREE.InstancedBufferAttribute;
      const xs = Array.from({ length: malha.count }, (_, j) => (im.array as Float32Array)[j * 16 + 12]);
      restaurarTrocas();
      malha.removeFromParent();
      malha.dispose();
      return xs;
    };
    const folgada = ficam();
    registrarEsferaReta(esfera, reta);
    const justa = ficam();
    expect(justa.length).toBeLessThan(folgada.length);
    const planos = planosDe(cam), e = new THREE.Sphere();
    for (let i = 0; i < n; i++) {
      esferaDaArvore(geo, esfera, i, e);
      const x = e.center.x + i - 32;
      const toca = [0, 1, 2, 3, 4, 5].every((k) => planos[k * 4] * x + planos[k * 4 + 1] * e.center.y + planos[k * 4 + 2] * e.center.z + planos[k * 4 + 3] >= -e.radius);
      if (toca) expect(justa).toContain(i - 32);
    }
  });
});
