import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import floraJson from '../public/data/flora.json';
import f1Json from '../public/data/flora_f1.json';
import folhagemJson from '../src/data/folhagem.json';
import camera3dJson from '../src/data/camera3d.json';
import { criarSistemaFlora, entradaFloraDoChunk, resumoDaFlora, validarFlora, type FloraAsset } from '../src/flora_detalhada';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { aquecerGeometriasFlora, origemDoSelo } from '../src/mundo_chunks';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';

/**
 * Lote 8 (`OTIM.aquecerFlora`): as geometrias da flora feitas no boot por um
 * plano vazio são as mesmas que o job `flora` faria no primeiro chunk de cada
 * espécie — a montagem depois do aquecimento sai igual, sem fazer geometria.
 */

const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const ASSET: FloraAsset = { meshes: { ...(floraJson as unknown as FloraAsset).meshes, ...validarFlora(f1Json).meshes } };

function sistema() {
  return criarSistemaFlora({
    asset: ASSET,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
  });
}

/** Assinatura de uma cena de flora: malhas, instâncias, materiais e os bytes da geometria. */
function assinatura(g: THREE.Object3D): unknown[] {
  const r: unknown[] = [];
  g.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh) return;
    const attrs = Object.entries(m.geometry.attributes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([n, a]) => [n, Array.from((a as THREE.BufferAttribute).array as Float32Array)]);
    r.push([
      m.name, m.count, (m.material as THREE.Material).name, m.castShadow, m.visible,
      m.geometry.boundingSphere?.radius, attrs,
      m.isInstancedMesh ? Array.from(m.instanceMatrix.array) : null,
      m.instanceColor ? Array.from(m.instanceColor.array) : null,
    ]);
  });
  return r;
}

describe('aquecer as geometrias da flora (lote 8)', () => {
  const dados = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, chunksDaJanela(ORIGEM[0], ORIGEM[1]), [], 'f1', resumoDaFlora(ASSET));
  // Os chunks de mata mais densa da janela do selo.
  const floras = [...dados.floras!]
    .sort((a, b) => entradaFloraDoChunk(b.cx, b.cz, TAMANHO_CHUNK, dados.vegetacao).vegetacao.arvores.length
      - entradaFloraDoChunk(a.cx, a.cz, TAMANHO_CHUNK, dados.vegetacao).vegetacao.arvores.length)
    .slice(0, 4);

  it('a montagem depois do aquecimento é a mesma, malha a malha e byte a byte', () => {
    const frio = sistema();
    const quente = sistema();
    expect(aquecerGeometriasFlora(quente, ASSET)).toBe(Object.keys(ASSET.meshes).length);
    for (const f of floras) {
      const a = frio.montarPreparada(f.flora);
      const b = quente.montarPreparada(f.flora);
      expect(a.grupo.children.length).toBeGreaterThan(3);
      expect(assinatura(b.grupo)).toEqual(assinatura(a.grupo));
      a.descartar();
      b.descartar();
    }
  });

  it('aquecido, o job da flora não faz geometria (nenhuma esfera de geometria calculada)', () => {
    const contar = (s: ReturnType<typeof sistema>): number => {
      const espia = vi.spyOn(THREE.BufferGeometry.prototype, 'computeBoundingSphere');
      for (const f of floras) s.montarPreparada(f.flora).descartar();
      const n = espia.mock.calls.length;
      espia.mockRestore();
      return n;
    };
    const quente = sistema();
    aquecerGeometriasFlora(quente, ASSET);
    expect(contar(quente)).toBe(0);
    expect(contar(sistema())).toBeGreaterThan(5);
  });

  it('o aquecimento não deixa instância nem malha viva', () => {
    const s = sistema();
    const grupo = new THREE.Group();
    aquecerGeometriasFlora(s, ASSET);
    // A montagem real depois dele não herda nada: só as malhas do chunk.
    const c = s.montarPreparada(floras[0].flora);
    grupo.add(c.grupo);
    const nomes = new Set(floras[0].flora.grupos.map((g) => `flora:${g.malha}`));
    c.grupo.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh && o.name.startsWith('flora:')) expect(nomes.has(o.name)).toBe(true);
    });
  });
});
