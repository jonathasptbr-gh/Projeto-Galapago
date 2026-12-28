import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  aplicarCopaEsferica,
  reiniciarFolhagemT3ParaTeste,
  validarFloraEstilo,
  type FloraAsset,
} from '../src/flora_detalhada';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import floraJson from '../public/data/flora.json';
import estiloJson from '../public/data/flora_estilo.json';
import { ARQUIVO_T3, criarFloraDeTeste } from './apoio/flora';
import { compilar } from './apoio/shader';

const ASSET = floraJson as unknown as FloraAsset;
const ORIGEM = origemDoSelo(42);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], 42);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);

afterEach(() => {
  vi.unstubAllGlobals();
  reiniciarFolhagemT3ParaTeste();
});

describe('E4 — chão da mata no estilo novo', () => {
  it('o asset traz samambaias, rochas e o tronco caído, com normais, e nenhuma copa', () => {
    const malhas = validarFloraEstilo(estiloJson);
    // Fim das copas de reserva: a copa é a T3, noutro arquivo.
    expect(Object.keys(malhas).filter((n) => n.startsWith('Folhas_'))).toEqual([]);
    for (const n of ['Samambaias_0', 'Samambaias_1', 'Samambaias_2', 'Rochas_0', 'Rochas_1', 'Rochas_2', 'Troncos_caidos']) {
      expect(malhas[n], n).toBeDefined();
    }
    expect(() => validarFloraEstilo({ meshes: { Troncos_X_0: { v: [0, 0, 0], c: ['#000000'], n: [0, 1, 0] } } })).toThrow();
  });

  it('o verso do cartão não inverte a normal (a normal esférica vale dos dois lados)', () => {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'copa-teste';
    aplicarCopaEsferica(mat);
    const shader = compilar(mat, { vertexShader: '', fragmentShader: 'a\n#include <normal_fragment_begin>\nb' });
    expect(shader.uniforms.uCopaEsferica).toBeUndefined();
    expect(shader.fragmentShader).toContain('normal *= faceDirection;');
    expect(mat.customProgramCacheKey()).toBe('copa-teste|copa-esferica');
  });

  it('quando a arte pintada chega, as samambaias a vestem e o tronco da árvore não muda', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      (String(url).includes('flora_t3') ? new Response(ARQUIVO_T3) : new Response(JSON.stringify(estiloJson)))));
    const s = criarFloraDeTeste(ASSET);
    const cena = s.montar(MAPA, VEGETACAO);
    const tronco = cena.grupo.children.find((c) => /^flora:Troncos_(?!caidos)/.test(c.name)) as THREE.InstancedMesh;
    const posTronco = tronco.geometry.getAttribute('position');
    const chao = ['Samambaias_'].map((p) => cena.grupo.children.find((c) => c.name.startsWith(`flora:${p}`)) as THREE.InstancedMesh);
    const chaoBase = chao.map((m) => m.geometry.getAttribute('normal'));

    await vi.waitFor(() => expect(chao[0].geometry.getAttribute('normal')).not.toBe(chaoBase[0]));
    // O tronco da árvore não muda; a samambaia (E4) troca junto.
    expect(tronco.geometry.getAttribute('position')).toBe(posTronco);
    chao.forEach((m, i) => {
      expect(m.geometry.getAttribute('normal')).not.toBe(chaoBase[i]);
      expect(m.geometry.getAttribute('normal').count).toBe(m.geometry.getAttribute('position').count);
    });
    s.descartar();
  });
});
