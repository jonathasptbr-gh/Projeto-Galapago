import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../src/data/terrenos.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import { chunksDeOrigem } from '../src/coordenador_fila';
import {
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  type CenaJanela,
} from '../src/mundo_chunks';

/**
 * L4 (2026-12-15) — A MONTAGEM POR CHUNK DA CENA (a API da fila por chunk):
 * chunk sem dados do Worker espera, com dados monta pela lista, o último
 * recurso monta inteiro, `aplicar` põe na tela só os chunks prontos (o que
 * termina depois entra inteiro) e o despejo respeita os protegidos.
 * Uma cena de verdade (three em Node), montada uma vez (~8 s).
 */

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;

function janela(ox: number, oz: number) {
  const mapa = gerarJanela(ox, oz, SEMENTE);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  return { mapa, vegetacao, mundo: mundoDaJanela(mapa, TERRENOS, vegetacao) };
}

let boot: Promise<{ cena: CenaJanela; scene: THREE.Scene }> | null = null;
function cenaDoBoot() {
  boot ??= (async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline no teste'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const root = new THREE.Group();
    vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
      wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
      foot: 0,
    });
    const { mapa, mundo } = janela(0, 0);
    const scene = new THREE.Scene();
    const cena = await construirCenaJanela(scene, mapa, mundo, { inicio: mundo.centro(celulaInicial(mapa, mundo, SEMENTE)) });
    return { cena, scene };
  })();
  return boot;
}
afterAll(async () => {
  vi.restoreAllMocks();
  if (!boot) return;
  const { cena, scene } = await boot;
  cena.conteudoAtual?.dispose();
  scene.clear();
});

const leste = (() => {
  let j: ReturnType<typeof janela> | null = null;
  return () => (j ??= janela(16, 0));
})();

const naTela = (cena: CenaJanela, cx: number, cz: number): boolean =>
  cena.grupoChunks.children.some((g) => g.name === `chunk:${cx},${cz}`);

describe('cena — montagem por chunk (L4)', () => {
  it('chunk sem dados do Worker espera; com dados monta pela lista; o último recurso monta inteiro', async () => {
    const { cena } = await cenaDoBoot();
    const viz = leste();
    const fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
    expect(cena.chunkTemDados(5, 2)).toBe(false);
    expect(cena.garantirChunk(5, 2, fonte)).toBe(false);
    expect(cena.chunkTemDados(5, 2)).toBe(false);
    expect(cena.passoChunks(1000, [[5, 2]])).toBe(0);
    // Os dados do Worker de um chunk (o mesmo preparo puro).
    const d = prepararJanela(16, 0, SEMENTE, [[5, 1]]);
    expect(cena.garantirChunk(5, 1, fonte, { lote: d.gramaChunks[0].lote, agua: d.margens?.[0], baseSelos: 0 })).toBe(true);
    expect(cena.chunkTemDados(5, 1)).toBe(true);
    for (let i = 0; i < 20 && !cena.chunkMontado(5, 1); i++) cena.passoChunks(0, [[5, 2], [5, 1]]);
    expect(cena.chunkMontado(5, 1)).toBe(true);
    expect(cena.chunkMontado(5, 2)).toBe(false);
    // Depois do primeiro job os dados não mudam mais.
    expect(cena.garantirChunk(5, 1, fonte, { lote: null, baseSelos: 0 })).toBe(false);
    cena.montarChunkJa(5, 2, fonte);
    expect(cena.chunkMontado(5, 2)).toBe(true);
  });

  it('aplicar põe na tela só os chunks prontos; o que termina depois entra inteiro', async () => {
    const { cena } = await cenaDoBoot();
    const viz = leste();
    const fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
    for (const [cx, cz] of chunksDeOrigem(16, 0)) cena.garantirChunk(cx, cz, fonte);
    const prep = cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] });
    expect(prep.janelaPronta).toBe(false);
    while (!prep.passoJanela()) {
      // máscara da grama (e a mata simples sem o asset)
    }
    expect(prep.janelaPronta).toBe(true);
    expect(cena.chunkMontado(5, 3)).toBe(false);
    cena.aplicar(prep);
    expect(naTela(cena, 5, 1)).toBe(true);
    expect(naTela(cena, 5, 3)).toBe(false);
    expect(cena.grupoChunks.children).toHaveLength(25 - 3); // (5,0), (5,3), (5,4) montando
    cena.montarChunkJa(5, 3, fonte);
    expect(naTela(cena, 5, 3)).toBe(true);
  });

  it('o despejo não solta os chunks protegidos', async () => {
    const { cena } = await cenaDoBoot();
    const longe = janela(160, 0);
    cena.garantirChunk(12, 0, { mapa: longe.mapa, vegetacao: longe.vegetacao });
    cena.garantirChunk(12, 1, { mapa: longe.mapa, vegetacao: longe.vegetacao });
    cena.protegerChunks(new Set(['12,0']));
    // `descartarConteudo` despeja: um conteúdo vazio basta para chamar.
    const viz = leste();
    const prep = cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] });
    cena.descartarConteudo(prep);
    expect(cena.garantirChunk(12, 0, { mapa: longe.mapa, vegetacao: longe.vegetacao })).toBe(false);
    expect(cena.chunkTemDados(12, 0)).toBe(false);
    const antes = cena.chunksGuardados;
    cena.protegerChunks(new Set());
    cena.descartarConteudo(cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] }));
    expect(cena.chunksGuardados).toBe(antes - 1);
    cena.processarDescarte(Infinity);
  });
});
