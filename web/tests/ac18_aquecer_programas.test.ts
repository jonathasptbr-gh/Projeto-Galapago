import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import floraJson from '../public/data/flora.json';
import f1Json from '../public/data/flora_f1.json';
import folhagemJson from '../../dados/folhagem.json';
import camera3dJson from '../../dados/camera3d.json';
import { criarSistemaFlora, resumoDaFlora, validarFlora, type FloraAsset } from '../src/flora_detalhada';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { origemDoSelo } from '../src/mundo_chunks';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { TIPOS_FLORA } from '../src/sim/flora_plano';
import { aquecimentosRegistrados, prepararAquecimentos, registrarAquecimento, soltarAquecimento } from '../src/aquecer_programas';
import { aquecerJanelaInteira } from '../src/aquecer_boot';

/**
 * AC18: os programas que o jogo compilava no meio da partida (registro de
 * caminhada da 0.1.169) compilam no desenho de aquecimento do boot. Aqui, sem
 * WebGL: o registro das preparações, a flora de aquecimento (todo material e
 * toda sombra que um chunk de verdade usa) e o que o aquecimento mostra.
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

/** As combinações (material de cor, material de sombra) das malhas da flora de um grupo. */
function combinacoes(g: THREE.Object3D): Set<string> {
  const r = new Set<string>();
  g.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isInstancedMesh || !(m.name ?? '').startsWith('flora:')) return;
    r.add(`${(m.material as THREE.Material).uuid}|${m.castShadow ? m.customDepthMaterial?.uuid ?? 'padrao' : 'sem-sombra'}`);
  });
  return r;
}

describe('AC18 — registro das preparações do aquecimento', () => {
  afterEach(() => {
    for (const n of aquecimentosRegistrados()) if (n.startsWith('teste-')) soltarAquecimento(n);
  });

  it('roda as preparações, o `entre` e o desfazer (este na ordem inversa); uma que falha não derruba as outras', () => {
    const ordem: string[] = [];
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registrarAquecimento('teste-a', () => {
      ordem.push('a');
      return () => ordem.push('desfaz-a');
    });
    registrarAquecimento('teste-falha', () => {
      throw new Error('quebrou');
    });
    registrarAquecimento('teste-b', () => {
      ordem.push('b');
      return { entre: () => ordem.push('entre-b'), desfazer: () => ordem.push('desfaz-b') };
    });
    const aq = prepararAquecimentos({} as THREE.WebGLRenderer);
    aq.entre();
    aq.desfazer();
    expect(ordem.filter((x) => !x.startsWith('desfaz') && !x.startsWith('entre'))).toEqual(['a', 'b']);
    expect(ordem.slice(-3)).toEqual(['entre-b', 'desfaz-b', 'desfaz-a']);
    expect(aviso).toHaveBeenCalledWith('GALAPAGO_AQUECER', expect.objectContaining({ nome: 'teste-falha' }));
    aviso.mockRestore();
  });

  it('o mesmo nome troca a preparação (um registro por dono)', () => {
    registrarAquecimento('teste-x', () => undefined);
    registrarAquecimento('teste-x', () => undefined);
    expect(aquecimentosRegistrados().filter((n) => n === 'teste-x')).toHaveLength(1);
  });
});

describe('AC18 — a flora de aquecimento (`SistemaFlora.montarAquecimento`)', () => {
  it('uma instância degenerada por malha, e toda combinação de material e sombra dos chunks da janela do selo', () => {
    const s = sistema();
    const aquecer = s.montarAquecimento();
    const malhas: THREE.InstancedMesh[] = [];
    aquecer.grupo.traverse((o) => {
      if ((o as THREE.InstancedMesh).isInstancedMesh && o.name.startsWith('flora:')) malhas.push(o as THREE.InstancedMesh);
    });
    expect(malhas.length).toBeGreaterThan(5);
    for (const m of malhas) {
      expect(m.count).toBe(1);
      // Matriz nula: o triângulo não rasteriza (nada aparece no desenho do boot).
      expect(Array.from(m.instanceMatrix.array).every((v) => v === 0)).toBe(true);
      expect(m.castShadow).toBe(true);
    }
    // Toda combinação que a montagem de verdade dos chunks da janela usa está no aquecimento.
    const dados = prepararJanela(ORIGEM[0], ORIGEM[1], SEMENTE, chunksDaJanela(ORIGEM[0], ORIGEM[1]), [], resumoDaFlora(ASSET), { semGrama: true });
    const cobertas = combinacoes(aquecer.grupo);
    const usadas = new Set<string>();
    for (const f of dados.floras!) {
      const cena = s.montarPreparada(f.flora);
      // A sombra de verdade de quem não projeta não conta (o aquecimento projeta todas).
      cena.grupo.traverse((o) => {
        const m = o as THREE.InstancedMesh;
        if (m.isInstancedMesh && m.name.startsWith('flora:') && m.castShadow) usadas.add(`${(m.material as THREE.Material).uuid}|${m.customDepthMaterial?.uuid ?? 'padrao'}`);
      });
      cena.descartar();
    }
    expect(usadas.size).toBeGreaterThan(3);
    for (const u of usadas) expect(cobertas).toContain(u);
    aquecer.descartar();
    s.descartar();
  });

  it('TIPOS_FLORA lista todos os tipos (o aquecimento monta um de cada material deles)', () => {
    expect(new Set(TIPOS_FLORA).size).toBe(TIPOS_FLORA.length);
    expect(TIPOS_FLORA).toContain('copa');
    expect(TIPOS_FLORA).toContain('arbusto');
  });
});

describe('AC18 — o que o desenho de aquecimento mostra (`aquecerJanelaInteira`)', () => {
  it('mostra malhas, pontos e linhas escondidos e o grupo escondido acima deles, nas duas cenas; o desfazer volta tudo', () => {
    const cena = new THREE.Scene();
    const pontos = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial());
    pontos.visible = false;
    cena.add(pontos);
    const vazio = new THREE.Group();
    vazio.visible = false; // grupo sem nada desenhável: fica como está
    cena.add(vazio);
    const porCima = new THREE.Scene();
    const marcador = new THREE.Group();
    marcador.visible = false;
    const anel = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    marcador.add(anel);
    porCima.add(marcador);
    const desfazer = aquecerJanelaInteira(cena, porCima);
    expect(pontos.visible).toBe(true);
    expect(marcador.visible).toBe(true);
    expect(anel.visible).toBe(true);
    expect(anel.frustumCulled).toBe(false);
    expect(pontos.frustumCulled).toBe(false);
    expect(vazio.visible).toBe(false);
    desfazer();
    expect(pontos.visible).toBe(false);
    expect(marcador.visible).toBe(false);
    expect(anel.visible).toBe(true);
    expect(anel.frustumCulled).toBe(true);
  });
});
