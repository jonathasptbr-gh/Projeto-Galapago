import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import type { ChaoUniforms } from '../src/chao_view';
import { ajustarCartoesT3, lerContornosT3, validarFloraT3 } from '../src/copa_t3_view';
import { geometriaDaSombraSimples, simplificarCopaDaSombra } from '../src/copa_sombra_simples';
import { carregarFloraF1, criarSistemaFlora, definirCartaoAjustadoCopas, definirFolhagemT3, reiniciarFolhagemT3ParaTeste } from '../src/flora_detalhada';
import { criarFolhagem } from '../src/folhagem_view';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { criarOclusao } from '../src/oclusao_view';
import { gerarJanela } from '../src/sim/mapa/janela';

/**
 * D-L3 revertido (operador, 2026-12-14, no aparelho): "Volte para a sombra
 * rendada". A copa T3 entra no passe de sombra com a própria malha de
 * cartões e o material `criarSombraT3` (recorte pelo atlas); nenhuma forma
 * opaca no lugar. Contagem exata dos triângulos da copa T3 no passe de
 * sombra (o que a câmera da sombra desenha: `castShadow`, camada 0 e
 * descendentes), semente 42, janela da mata do lobo (131,190), com o asset que
 * o jogo monta (`carregarFloraF1`: base, árvores F1 e plantas F2).
 */
const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);
const T3_JSON = readFileSync('public/data/flora_t3.json', 'utf8');
const MALHAS = validarFloraT3(JSON.parse(T3_JSON));
// AC7b: a copa com o cartão ajustado (`cartaoAjustadoCopas`; desligada por padrão desde o AC7c).
const CONTORNOS = lerContornosT3(JSON.parse(T3_JSON))!;

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('D-L3 revertido: a copa T3 sombreia rendada', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    reiniciarFolhagemT3ParaTeste();
    definirFolhagemT3(true);
    definirCartaoAjustadoCopas(false);
  });

  it('passe de sombra: a malha de cartões da T3 com o recorte do atlas, sem forma opaca', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const arquivo = /data\/(flora\w*\.json)/.exec(String(url))?.[1];
      return arquivo ? new Response(readFileSync(`public/data/${arquivo}`, 'utf8'), { status: 200 }) : new Response('', { status: 404 });
    }));
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(new THREE.Texture());
    const asset = (await carregarFloraF1())!;
    const sistema = criarSistemaFlora({
      asset,
      wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
      folhagem: criarFolhagem(folhagemJson),
      oclusao: criarOclusao(camera3dJson),
      chao: {} as ChaoUniforms,
    });
    const cena = sistema.montar(MAPA, VEGETACAO);
    await new Promise((r) => setTimeout(r, 20));

    // O que a câmera da sombra desenha (camada 0, como a câmera da luz do three).
    const camadaSombra = new THREE.Layers();
    let triT3 = 0;
    let copasT3 = 0;
    const contar = (ajustado: boolean): void => {
      triT3 = 0;
      copasT3 = 0;
      cena.grupo.updateMatrixWorld(true);
      cena.grupo.traverse((o) => {
        const m = o as THREE.InstancedMesh;
        if (!m.isInstancedMesh || !m.castShadow || !m.layers.test(camadaSombra)) return;
        const depth = m.customDepthMaterial as THREE.Material | undefined;
        if (depth?.name !== 'sombra-copa-t3') return;
        copasT3++;
        // A geometria do passe é a da copa: os cartões da malha T3 (ajustados ao contorno, AC7b, ou inteiros).
        const nome = m.userData.malha as string;
        expect(tris(m.geometry)).toBe(ajustado ? ajustarCartoesT3(MALHAS[nome], CONTORNOS).tri : MALHAS[nome].tri);
        triT3 += tris(m.geometry) * m.count;
      });
    };
    // AC7b: desligado, ao vivo, volta a malha inteira (a contagem de antes); ligado de novo, a ajustada.
    definirCartaoAjustadoCopas(false);
    contar(false);
    // Toda copa do plano está na sombra, inteira.
    expect(triT3).toBe(cena.plano.itens.filter((i) => i.tipo === 'copa').reduce((s, i) => s + MALHAS[i.malha].tri, 0));
    expect(triT3).toBe(258145);
    definirCartaoAjustadoCopas(true);
    contar(true);
    // Nenhum filho de sombra (a forma opaca do 83c0e0a) e nenhuma copa T3 fora da sombra.
    cena.grupo.traverse((o) => expect(o.name.endsWith(':sombra')).toBe(false));
    const copas = cena.grupo.children.filter((c) => c.name.startsWith('flora:Folhas_')) as THREE.InstancedMesh[];
    expect(copas.every((c) => (c.material as THREE.Material).name === 'copa-t3' && c.castShadow)).toBe(true);
    expect(copasT3).toBe(copas.length);
    // As árvores do jogo, e não a espécie-base que o asset sem a F1 deixa no lugar.
    const especies = new Set(copas.map((c) => (c.userData.malha as string).split('_')[1]));
    for (const e of ['Mata', 'Carvalho', 'Castanheiro']) expect(especies.has(e), [...especies].join(' ')).toBe(true);
    // Contagem exata da janela inteira (a câmera da sombra corta pelo alcance dela).
    console.info(`[D-L3 revertido] copas T3 na sombra: ${copasT3} malhas, ${triT3} triângulos`);
    // AC7b: 258 145 com os cartões inteiros; o contorno (ramo 1 → 2 triângulos, tufo 2 → 4) dá 1,87×.
    expect(triT3).toMatchInlineSnapshot(`482042`);
    // AC15: no passe, cada copa T3 (das duas formas do cartão) troca pela forma
    // simplificada da mesma copa, rendada (o mesmo recorte do atlas); a malha da cena fica.
    for (const ajustado of [true, false]) {
      definirCartaoAjustadoCopas(ajustado);
      let triSimples = 0;
      for (const c of copas) {
        const s = geometriaDaSombraSimples(c.geometry);
        expect(s, c.name).not.toBeNull();
        expect(s!.getAttribute('aUvT3')).toBeTruthy();
        expect(c.geometry.getAttribute('position')).not.toBe(s!.getAttribute('position'));
        expect(tris(s!)).toBe(simplificarCopaDaSombra(MALHAS[c.userData.malha as string], CONTORNOS)!.tri);
        triSimples += tris(s!) * c.count;
      }
      console.info(`[AC15] copas T3 simplificadas na sombra: ${triSimples} triângulos (inteiras: 258145)`);
      // 138 215 de 258 145 (54 % dos triângulos; o miolo, 2 triângulos por tufo, fica inteiro).
      expect(triSimples).toBe(138215);
    }
    sistema.descartar();
  });
});
