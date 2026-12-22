/**
 * AC20 — as variantes que o estudo de visibilidade mede (`docs/estudos/visibilidade`):
 * cada uma troca só a ordem, o subconjunto de instâncias, o `renderOrder` ou o
 * `castShadow` — nenhum programa novo — e devolve o desfazer. Servem às etapas
 * `vis-*` do TESTE DE GPU (só durante a medição) e ao censo no navegador
 * (`__GALAPAGO__.visibilidade.variante`). **Nenhuma fica ligada no jogo.**
 *
 * Valem para o quadro parado: a ordem e o recorte saem da câmera de agora.
 */
import * as THREE from 'three';
import { categoriaDe, type Categoria } from './visibilidade';

/** As camadas da grama desenhadas por instância (o cartão tem a gêmea `:pre`). */
const CAMADA_GRAMA = /^(cartoes|tufos|flores|beira):\d+$/;

function malhasDaGrama(cena: THREE.Object3D): { malha: THREE.InstancedMesh; gemea: THREE.InstancedMesh | null }[] {
  const r: { malha: THREE.InstancedMesh; gemea: THREE.InstancedMesh | null }[] = [];
  cena.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isInstancedMesh || !CAMADA_GRAMA.test(m.name) || m.count <= 0) return;
    const g = (m.parent?.getObjectByName(`${m.name}:pre`) as THREE.InstancedMesh | undefined) ?? null;
    r.push({ malha: m, gemea: g?.isInstancedMesh ? g : null });
  });
  return r;
}

/** O atributo de instância com as instâncias `idx`, na ordem dada. */
function reordenar(a: THREE.InstancedBufferAttribute, idx: Uint32Array): THREE.InstancedBufferAttribute {
  const k = a.itemSize;
  const Tipo = a.array.constructor as new (n: number) => THREE.TypedArray;
  const v = new Tipo(idx.length * k);
  const src = a.array;
  for (let j = 0; j < idx.length; j++) for (let c = 0; c < k; c++) v[j * k + c] = src[idx[j] * k + c];
  return new THREE.InstancedBufferAttribute(v, k, a.normalized, a.meshPerAttribute);
}

/**
 * A malha (e a gêmea do pré-passe) desenha só as instâncias `idx`, nessa ordem:
 * uma geometria rasa com os mesmos atributos de vértice e cópias dos de
 * instância. O desfazer devolve tudo e solta só os buffers novos.
 */
function trocarInstancias(m: THREE.InstancedMesh, gemea: THREE.InstancedMesh | null, idx: Uint32Array): (() => void) | null {
  const geo0 = m.geometry;
  const novos: [string, THREE.InstancedBufferAttribute][] = [];
  for (const [k, a] of Object.entries(geo0.attributes)) {
    if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
      if ((a as THREE.InterleavedBufferAttribute).data instanceof THREE.InstancedInterleavedBuffer) return null;
      continue;
    }
    if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) novos.push([k, reordenar(a as THREE.InstancedBufferAttribute, idx)]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(geo0.index);
  for (const [k, a] of Object.entries(geo0.attributes)) geo.setAttribute(k, a);
  for (const [k, a] of novos) geo.setAttribute(k, a);
  geo.setDrawRange(geo0.drawRange.start, geo0.drawRange.count);
  for (const g of geo0.groups) geo.addGroup(g.start, g.count, g.materialIndex);
  geo.boundingSphere = geo0.boundingSphere;
  geo.boundingBox = geo0.boundingBox;
  const antes = { im: m.instanceMatrix, ic: m.instanceColor, n: m.count, gGeo: gemea?.geometry, gIm: gemea?.instanceMatrix, gN: gemea?.count };
  const im = reordenar(m.instanceMatrix, idx);
  const ic = m.instanceColor ? reordenar(m.instanceColor, idx) : null;
  m.geometry = geo;
  m.instanceMatrix = im;
  m.instanceColor = ic;
  m.count = idx.length;
  if (gemea) {
    gemea.geometry = geo;
    gemea.instanceMatrix = im;
    gemea.count = idx.length;
  }
  return () => {
    m.geometry = geo0;
    m.instanceMatrix = antes.im;
    m.instanceColor = antes.ic;
    m.count = antes.n;
    if (gemea) {
      gemea.geometry = antes.gGeo!;
      gemea.instanceMatrix = antes.gIm!;
      gemea.count = antes.gN!;
    }
    // O dispose tira da GPU o que a geometria guarda na hora: ficam nela só os
    // buffers novos (o índice e os de vértice são da original).
    geo.setIndex(null);
    for (const k of Object.keys(geo.attributes)) geo.deleteAttribute(k);
    for (const [k, a] of novos) geo.setAttribute(k, a);
    geo.setAttribute('instanceMatrix', im);
    if (ic) geo.setAttribute('instanceColor', ic);
    geo.dispose();
  };
}

const _m = new THREE.Matrix4();
const _e = new THREE.Sphere();
const _f = new THREE.Frustum();
const _pv = new THREE.Matrix4();
const _v = new THREE.Vector3();

/**
 * Para cada malha da grama, as instâncias pela profundidade na vista (da
 * frente para trás) e, com `recorte`, só as que tocam a vista (esfera + `folga`).
 */
function variarGrama(cena: THREE.Object3D, camera: THREE.Camera, recorte: boolean, ordenar: boolean, folga: number): () => void {
  camera.updateMatrixWorld();
  _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const pos = camera.getWorldPosition(new THREE.Vector3());
  const desfazer: (() => void)[] = [];
  for (const { malha, gemea } of malhasDaGrama(cena)) {
    const geo = malha.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const esfera = geo.boundingSphere!;
    const arr = malha.instanceMatrix.array as Float32Array;
    const fica: number[] = [];
    const prof: number[] = [];
    for (let i = 0; i < malha.count; i++) {
      _m.fromArray(arr, i * 16).premultiply(malha.matrixWorld);
      _e.copy(esfera).applyMatrix4(_m);
      _e.radius += folga;
      if (recorte && !_f.intersectsSphere(_e)) continue;
      fica.push(i);
      prof.push(_v.copy(_e.center).sub(pos).dot(dir));
    }
    if (fica.length === malha.count && !ordenar) continue;
    const ordem = fica.map((_, j) => j);
    if (ordenar) ordem.sort((a, b) => prof[a] - prof[b] || fica[a] - fica[b]);
    const idx = Uint32Array.from(ordem, (j) => fica[j]);
    const d = trocarInstancias(malha, gemea, idx);
    if (d) desfazer.push(d);
  }
  return () => {
    for (const d of desfazer.reverse()) d();
  };
}

/** A grama com só as instâncias que tocam a vista (o que um recorte por instância, como o da flora, tiraria). */
export function gramaRecortada(cena: THREE.Object3D, camera: THREE.Camera, folga = 0.6): () => void {
  return variarGrama(cena, camera, true, false, folga);
}

/** A grama com as instâncias de cada malha da frente para trás (a profundidade pinta menos vezes). */
export function gramaDaFrente(cena: THREE.Object3D, camera: THREE.Camera): () => void {
  return variarGrama(cena, camera, false, true, 0);
}

/** O `renderOrder` antes do pré-passe da grama (−2) e da reserva (−1). */
const ANTES_DA_GRAMA = -3;

/** Quem grava profundidade e vai antes do pré-passe da grama na variante `opacosAntesDaGrama`. */
// Os tufos e as moitas ficam: sem pré-passe, pintados antes do cartão eles se
// sombreiam inteiros e o cartão os cobre depois (o censo mediu: pinta mais).
const OPACOS_ANTES: readonly Categoria[] = ['plantas', 'troncos', 'rochas', 'frutos', 'vivos', 'lobo', 'copas-pre'];

/**
 * Plantas, tufos, moitas, rochas, bichos e o pré-passe das copas desenhados
 * antes do pré-passe da grama: o cartão que fica embaixo deles falha na
 * profundidade em vez de pintar (e o passe de cor dele, em `EqualDepth`, não
 * pinta ali). Só `renderOrder`; quem já tem `renderOrder` próprio fica.
 */
export function opacosAntesDaGrama(cena: THREE.Object3D): () => void {
  const achados: [THREE.Object3D, number, PropertyDescriptor | undefined][] = [];
  cena.traverse((o) => {
    if (!((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints)) return;
    if (o.renderOrder !== 0 && !(categoriaDe(o) === 'copas-pre' && o.renderOrder === -2)) return;
    const m = (o as THREE.Mesh).material as THREE.Material;
    if (Array.isArray(m) || m.transparent || (!m.depthWrite && categoriaDe(o) !== 'copas-pre')) return;
    if (!OPACOS_ANTES.includes(categoriaDe(o))) return;
    achados.push([o, o.renderOrder, Object.getOwnPropertyDescriptor(o, 'renderOrder')]);
  });
  // As camadas da grama (tufos, flores, moitas) leem o `renderOrder` por um getter (L2.2): trocado na instância.
  for (const [o] of achados) Object.defineProperty(o, 'renderOrder', { value: ANTES_DA_GRAMA, writable: true, configurable: true });
  return () => {
    for (const [o, r, d] of achados) {
      if (d) Object.defineProperty(o, 'renderOrder', d);
      else o.renderOrder = r;
    }
  };
}

/** Quem é de `cats` sai do mapa de sombra (a cor fica). */
export function foraDaSombra(cena: THREE.Object3D, cats: readonly Categoria[]): () => void {
  const achados: THREE.Object3D[] = [];
  cena.traverse((o) => {
    if (o.castShadow && cats.includes(categoriaDe(o))) achados.push(o);
  });
  for (const o of achados) o.castShadow = false;
  return () => {
    for (const o of achados) o.castShadow = true;
  };
}
