import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { resumoDaFlora } from '../src/flora_detalhada';
import { origemDoSelo } from '../src/mundo_chunks';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { itensDaCortada } from '../src/sim/corte';
import { TIPOS_FLORA, floraTipada, medidaCortada, type PlanoFlora } from '../src/sim/flora_plano';
import { aquecimentosRegistrados, prepararAquecimentos, registrarAquecimento, soltarAquecimento } from '../src/aquecer_programas';
import { aquecerJanelaInteira } from '../src/aquecer_boot';
import { criarPocas } from '../src/agua_relevo_view';
import { Agua } from '../src/sim/agua';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { criarCampoNiveis } from '../src/sim/niveis';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';

/**
 * AC18: os programas que o jogo compilava no meio da partida (registro de
 * caminhada da 0.1.169) compilam no desenho de aquecimento do boot. Aqui, sem
 * WebGL: o registro das preparações, a flora de aquecimento (todo material e
 * toda sombra que um chunk de verdade usa) e o que o aquecimento mostra.
 */

const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const ASSET = floraDoJogo();

const sistema = () => criarFloraDeTeste(ASSET);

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

describe('registro das preparações do aquecimento', () => {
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

describe('a flora de aquecimento (`SistemaFlora.montarAquecimento`)', () => {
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
    // A copa caída só se desenha com a copa da espécie: nenhum outro programa se compila para ela.
    const caidas = malhas.filter((m) => m.userData.tipo === 'copa_caida');
    expect(caidas.length).toBeGreaterThan(2);
    for (const m of caidas) expect(m.name).toContain('@Folhas_');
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

  it('a árvore cortada, de toda espécie, não traz material nem sombra que o aquecimento não tenha', () => {
    const s = sistema(), prontas = combinacoes(s.montarAquecimento().grupo), troncos = Object.keys(ASSET.meshes).filter((n) => /^Troncos_[A-Z]\w*_\d$/.test(n) && medidaCortada(ASSET, n));
    expect(troncos.length).toBeGreaterThan(8);
    const queda = { x: 0, z: 0, raio: 0.3, escala: 1, rumo: 0, desce: 0, y: 0 };
    for (const tronco of troncos) {
      const itens = itensDaCortada(queda, { x: 0, z: 0, giro: 0, tronco, y: 0, largura: 1, altura: 1, cor: 0xffffff, curva: null, copa: 1 });
      const cena = s.montarPreparada(floraTipada({ itens, arvores: 0, subBosque: 0, contagens: {} as PlanoFlora['contagens'], malhas: itens.map((i) => i.malha).sort(), triangulos: 0, frutos: [] }));
      const dela = combinacoes(cena.grupo);
      expect(dela.size).toBeGreaterThan(0);
      for (const c of dela) expect(prontas.has(c), `${tronco}: ${c}`).toBe(true);
    }
  });

  it('TIPOS_FLORA lista todos os tipos (o aquecimento monta um de cada material deles)', () => {
    expect(new Set(TIPOS_FLORA).size).toBe(TIPOS_FLORA.length);
    expect(TIPOS_FLORA).toContain('copa');
    expect(TIPOS_FLORA).toContain('arbusto');
  });
});

describe('o que o desenho de aquecimento mostra (`aquecerJanelaInteira`)', () => {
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

describe('o que nascia no meio do jogo', () => {
  it('a malha das poças nasce com os atributos da poça de verdade (a chave do programa sai deles)', () => {
    const cena = new THREE.Scene();
    const pocas = criarPocas(cena);
    const malha = cena.getObjectByName('pocas_relevo') as THREE.Mesh;
    const atributos = () => Object.entries(malha.geometry.attributes).map(([nome, a]) => `${nome}:${a.itemSize}`).sort();
    expect(malha.visible).toBe(false);
    const noBoot = atributos();
    const agua = new Agua(3, 3);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) agua.definirChao({ x, y: z }, 1);
    agua.definirAgua({ x: 1, y: 1 }, 0.2);
    const mapa = { origem: [0, 0], relevo: criarCampoNiveis([0, 0], 3, 3, 2, () => 1), semente: 1 } as MapaGerado;
    pocas.atualizar(agua, mapa, 1 / 30);
    expect(malha.visible).toBe(true);
    expect(atributos()).toContain('normal:3');
    expect(noBoot).toEqual(atributos());
    pocas.dispose();
  });

  it('toda vista que o laço cria sob demanda na cena já nasce antes do desenho de aquecimento', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const antes = main.slice(main.indexOf('const tAquecer ='), main.indexOf('prepararAquecimentos(pipeline.renderer)'));
    // Quem nasce por uma função própria.
    const porFuncao: Record<string, string> = { cenarioVivo: 'garantirCenarioVivo();' };
    const vistas = new Set([...main.matchAll(/(\w+) \?\?= criar\w+View\(scene/g)].map((m) => m[1]));
    expect(vistas).toContain('microfauna');
    for (const v of vistas) expect(antes, v).toContain(porFuncao[v] ?? `${v} ??= criar`);
  });
});
