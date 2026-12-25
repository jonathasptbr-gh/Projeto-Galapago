import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { vi } from 'vitest';
import terrenosJson from '../../../dados/terrenos.json';
import {
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  type OpcoesCenaJanela,
} from '../../src/mundo_chunks';
import { aplicarEdicoes, type EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { gerarJanela, type MapaGerado } from '../../src/sim/mapa/janela';
import type { Terrenos } from '../../src/sim/mundo';
import * as worldGen from '../../src/world_gen';

/** A cena de verdade em Node (three sem WebGL): sem rede (a mata é a simples) e com um lobo vazio. */

export const TERRENOS = terrenosJson as unknown as Terrenos;

/** Um mapa já gerado com o que o jogo monta sobre ele: os selos, a vegetação e a `Mundo`. */
export function janelaDoMapa(mapa: MapaGerado, edicoes: readonly EdicaoRelevo[] = []) {
  aplicarEdicoes(mapa.relevo!, edicoes);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  return { mapa, vegetacao, mundo: mundoDaJanela(mapa, TERRENOS, vegetacao) };
}
export type JanelaDeTeste = ReturnType<typeof janelaDoMapa>;

/** A janela de canto `(ox, oz)`. */
export const janelaDeTeste = (ox: number, oz: number, semente = 42, edicoes: readonly EdicaoRelevo[] = []): JanelaDeTeste =>
  janelaDoMapa(gerarJanela(ox, oz, semente), edicoes);

/** O `carregarLobo` devolve um lobo sem modelo nem clipes. */
function espiarLobo() {
  const root = new THREE.Group();
  return vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
    wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
    foot: 0,
  });
}

/**
 * Monta a cena do boot sobre a janela, como o `main` (com a vegetação pronta).
 * Os espiões ficam ligados: quem chama os solta (`vi.restoreAllMocks`).
 * `comDados`: serve o que o jogo publica em `public/` (as malhas da flora), que sem isto falta.
 */
export async function montarCenaNode(janela: JanelaDeTeste, opcoes: Partial<OpcoesCenaJanela> = {}, comDados = false) {
  const { mapa, vegetacao, mundo } = janela;
  // 404: a recusa do servidor não se tenta de novo.
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const arquivo = new URL(`../../public/${String(url).split('?')[0].replace(/^\.?\//, '')}`, import.meta.url);
    return comDados && existsSync(arquivo) ? new Response(readFileSync(arquivo)) : new Response('', { status: 404 });
  });
  const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const lobo = espiarLobo();
  const scene = new THREE.Scene();
  const cena = await construirCenaJanela(scene, mapa, mundo, {
    inicio: mundo.centro(celulaInicial(mapa, mundo, mapa.semente)),
    vegetacao,
    ...opcoes,
  });
  return {
    cena,
    espioes: { fetch, aviso, log, lobo },
    soltar(): void {
      cena.conteudoAtual?.dispose();
      scene.clear();
    },
  };
}
export type CenaNode = Awaited<ReturnType<typeof montarCenaNode>>;
