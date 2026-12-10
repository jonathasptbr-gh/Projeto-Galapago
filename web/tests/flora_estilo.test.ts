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
  validarFloraEstilo,
  type FloraAsset,
} from '../src/flora_detalhada';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import floraJson from '../public/data/flora.json';
import estiloJson from '../public/data/flora_estilo.json';

const ASSET = floraJson as unknown as FloraAsset;
const ORIGEM = origemDoSelo(42);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], 42);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);

function sistema(estiloNovo: boolean) {
  return criarSistemaFlora({
    asset: ASSET,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    estiloNovo,
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('E3/E4 — copas em cartões e chão da mata no estilo novo', () => {
  it('o asset traz copas, samambaias, rochas e o tronco caído, todos com normais', () => {
    const malhas = validarFloraEstilo(estiloJson);
    expect(Object.keys(malhas).filter((n) => n.startsWith('Folhas_')).length).toBeGreaterThanOrEqual(7);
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

  it('troca copas, samambaias e rochas de todas as janelas e volta ao antigo idêntico', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(estiloJson))));
    const s = sistema(false);
    const cena = s.montar(MAPA, VEGETACAO);
    const copa = cena.grupo.children.find((c) => c.name.startsWith('flora:Folhas_')) as THREE.InstancedMesh;
    const nome = copa.userData.malha as string;
    const antigo = copa.geometry.getAttribute('position');
    const tronco = cena.grupo.children.find((c) => /^flora:Troncos_(?!caidos)/.test(c.name)) as THREE.InstancedMesh;
    const posTronco = tronco.geometry.getAttribute('position');
    const chao = ['Samambaias_', 'Rochas_'].map((p) => cena.grupo.children.find((c) => c.name.startsWith(`flora:${p}`)) as THREE.InstancedMesh);
    const chaoAntigo = chao.map((m) => m.geometry.getAttribute('normal'));
    expect(s.materiais.copaEsferica.value).toBe(0);

    s.setEstilo(true);
    await vi.waitFor(() => expect(s.materiais.copaEsferica.value).toBe(1));
    const novo = copa.geometry.getAttribute('position');
    expect(novo).not.toBe(antigo);
    expect(novo.count).toBe((estiloJson.meshes as Record<string, { c: string[] }>)[nome].c.length);
    // O tronco da árvore não muda; samambaia e rocha (E4) trocam junto.
    expect(tronco.geometry.getAttribute('position')).toBe(posTronco);
    chao.forEach((m, i) => {
      expect(m.geometry.getAttribute('normal')).not.toBe(chaoAntigo[i]);
      expect(m.geometry.getAttribute('normal').count).toBe(m.geometry.getAttribute('position').count);
    });

    s.setEstilo(false);
    expect(copa.geometry.getAttribute('position')).toBe(antigo);
    chao.forEach((m, i) => expect(m.geometry.getAttribute('normal')).toBe(chaoAntigo[i]));
    expect(s.materiais.copaEsferica.value).toBe(0);
    s.descartar();
  });
});
