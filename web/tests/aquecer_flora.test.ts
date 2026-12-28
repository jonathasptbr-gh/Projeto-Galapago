import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { entradaFloraDoChunk, resumoDaFlora } from '../src/flora_detalhada';
import { aquecerGeometriasFlora, origemDoSelo } from '../src/mundo_chunks';
import { troncoDaCaida, troncoDaRecente } from '../src/sim/arvore_deitada';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';

/**
 * Lote 8: as geometrias da flora feitas no boot por um
 * plano vazio são as mesmas que o job `flora` faria no primeiro chunk de cada
 * espécie — a montagem depois do aquecimento sai igual, sem fazer geometria.
 */

const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const ASSET = floraDoJogo();

const sistema = () => criarFloraDeTeste(ASSET);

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
  const dados = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, chunksDaJanela(ORIGEM[0], ORIGEM[1]), [], resumoDaFlora(ASSET), { semGrama: true });
  // Os chunks de mata mais densa da janela do selo, sem os de árvore caída: a malha dela não é do arquivo (DO1, abaixo).
  const floras = dados.floras!.filter((f) => f.flora.grupos.every((g) => ASSET.meshes[g.malha]))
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

  it('DO1: prepararMalha faz uma geometria por chamada, e a montagem depois é a mesma sem fazer nenhuma', () => {
    // As malhas que nascem da conta cara (as árvores caídas de cada espécie) com as dos chunks.
    const caidas = dados.floras!.filter((f) => f.flora.grupos.some((g) => troncoDaCaida(g.malha) || troncoDaRecente(g.malha)));
    expect(caidas.length).toBeGreaterThan(0);
    const direto = sistema();
    const aosPoucos = sistema();
    const espia = vi.spyOn(THREE.BufferGeometry.prototype, 'computeBoundingSphere');
    for (const f of [...caidas, ...floras]) {
      espia.mockClear();
      let chamadas = 0;
      while (aosPoucos.prepararMalha(f.flora)) {
        expect(new Set(espia.mock.contexts).size).toBeLessThanOrEqual(1);
        espia.mockClear();
        expect(++chamadas).toBeLessThan(200);
      }
      expect(aosPoucos.prepararMalha(f.flora)).toBe(false);
      const b = aosPoucos.montarPreparada(f.flora);
      expect(espia.mock.calls.length).toBe(0);
      const a = direto.montarPreparada(f.flora);
      expect(assinatura(b.grupo)).toEqual(assinatura(a.grupo));
      a.descartar();
      b.descartar();
    }
    espia.mockRestore();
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
      if ((o as THREE.InstancedMesh).isInstancedMesh && o.name.startsWith('flora:') && !o.userData.pedras) expect(nomes.has(o.name)).toBe(true);
    });
  });
});
