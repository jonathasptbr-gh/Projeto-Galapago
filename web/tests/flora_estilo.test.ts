import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import {
  aplicarCopaEsferica,
  criarSistemaFlora,
  definirFolhagemT3,
  reiniciarFolhagemT3ParaTeste,
  validarFloraEstilo,
  type FloraAsset,
} from '../src/flora_detalhada';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import floraJson from '../public/data/flora.json';
import estiloJson from '../public/data/flora_estilo.json';
import copasJson from '../public/data/flora_estilo_copas.json';

const ASSET = floraJson as unknown as FloraAsset;
const ORIGEM = origemDoSelo(42);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], 42);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);

function sistema() {
  return criarSistemaFlora({
    asset: ASSET,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  reiniciarFolhagemT3ParaTeste();
  definirFolhagemT3(true);
});

describe('E3/E4 — copas em cartões e chão da mata no estilo novo', () => {
  it('o asset traz samambaias, rochas e o tronco caído; as copas em cartões vêm à parte; todos com normais', () => {
    const malhas = validarFloraEstilo(estiloJson);
    // Fim das copas de reserva: as copas em cartões (só da baixa) têm arquivo próprio.
    expect(Object.keys(malhas).filter((n) => n.startsWith('Folhas_'))).toEqual([]);
    const copas = validarFloraEstilo(copasJson);
    expect(Object.keys(copas).every((n) => n.startsWith('Folhas_'))).toBe(true);
    expect(Object.keys(copas).length).toBe(19);
    for (const n of ['Samambaias_0', 'Samambaias_1', 'Samambaias_2', 'Rochas_0', 'Rochas_1', 'Rochas_2', 'Troncos_caidos']) {
      expect(malhas[n], n).toBeDefined();
    }
    expect(() => validarFloraEstilo({ meshes: { Troncos_X_0: { v: [0, 0, 0], c: ['#000000'], n: [0, 1, 0] } } })).toThrow();
  });

  it('o verso do cartão não inverte a normal só com o uniforme ligado (sem recompilar)', () => {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'copa-teste';
    const u = { value: 0 };
    aplicarCopaEsferica(mat, u);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '', fragmentShader: 'a\n#include <normal_fragment_begin>\nb' };
    mat.onBeforeCompile(shader as never, {} as never);
    expect(shader.uniforms.uCopaEsferica).toBe(u);
    expect(shader.fragmentShader).toContain('normal *= mix(1.0, faceDirection, uCopaEsferica);');
    expect(mat.customProgramCacheKey()).toBe('copa-teste|copa-esferica');
  });

  it('na baixa, aplica as copas em cartões e, quando a arte pintada chega, samambaias e rochas', async () => {
    definirFolhagemT3(false);
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      pedidos.push(String(url));
      return new Response(JSON.stringify(String(url).includes('flora_estilo_copas') ? copasJson : estiloJson));
    }));
    const s = sistema();
    const cena = s.montar(MAPA, VEGETACAO);
    const copa = cena.grupo.children.find((c) => c.name.startsWith('flora:Folhas_')) as THREE.InstancedMesh;
    const nome = copa.userData.malha as string;
    const base = copa.geometry.getAttribute('position');
    const tronco = cena.grupo.children.find((c) => /^flora:Troncos_(?!caidos)/.test(c.name)) as THREE.InstancedMesh;
    const posTronco = tronco.geometry.getAttribute('position');
    const chao = ['Samambaias_', 'Rochas_'].map((p) => cena.grupo.children.find((c) => c.name.startsWith(`flora:${p}`)) as THREE.InstancedMesh);
    const chaoBase = chao.map((m) => m.geometry.getAttribute('normal'));
    // As copas (T3 ou estilo) têm normal esférica desde o começo.
    expect(s.materiais.copaEsferica.value).toBe(1);

    await vi.waitFor(() => expect(copa.geometry.getAttribute('position').count).toBeGreaterThan(0));
    await vi.waitFor(() => expect(chao[0].geometry.getAttribute('normal')).not.toBe(chaoBase[0]));
    const pintada = copa.geometry.getAttribute('position');
    expect(pintada).not.toBe(base);
    expect(pintada.count).toBe((copasJson.meshes as Record<string, { c: string[] }>)[nome].c.length);
    // Na baixa a copa T3 nunca é pedida.
    expect(pedidos.some((u) => u.includes('flora_t3'))).toBe(false);
    // O tronco da árvore não muda; samambaia e rocha (E4) trocam junto.
    expect(tronco.geometry.getAttribute('position')).toBe(posTronco);
    chao.forEach((m, i) => {
      expect(m.geometry.getAttribute('normal')).not.toBe(chaoBase[i]);
      expect(m.geometry.getAttribute('normal').count).toBe(m.geometry.getAttribute('position').count);
    });
    s.descartar();
  });
});
