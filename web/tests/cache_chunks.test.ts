import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../../dados/terrenos.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import {
  RETENCAO_CHUNKS,
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
  type CenaJanela,
} from '../src/mundo_chunks';

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;

afterEach(() => vi.restoreAllMocks());

async function cenaEm(origem: [number, number]): Promise<{ cena: CenaJanela; scene: THREE.Scene }> {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline no teste'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const root = new THREE.Group();
  vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
    wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
    foot: 0,
  });
  const mapa = gerarJanela(origem[0], origem[1], SEMENTE);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  const mundo = mundoDaJanela(mapa, TERRENOS, vegetacao);
  const scene = new THREE.Scene();
  const cena = await construirCenaJanela(scene, mapa, mundo, {
    inicio: mundo.centro(celulaInicial(mapa, mundo, SEMENTE)),
  });
  return { cena, scene };
}

function janela(ox: number, oz: number) {
  const mapa = gerarJanela(ox, oz, SEMENTE);
  const vegetacao = gerarVegetacaoDaJanela(mapa);
  return { mapa, vegetacao, mundo: mundoDaJanela(mapa, TERRENOS, vegetacao) };
}

function terrenoDoChunk(cena: CenaJanela, cx: number, cz: number): Float32Array {
  const grupo = cena.grupoConteudo.getObjectByName(`chunk:${cx},${cz}`);
  const malha = grupo?.getObjectByName('terreno_gerado') as THREE.Mesh | undefined;
  if (!malha) throw new Error(`sem terreno no chunk ${cx},${cz}`);
  return malha.geometry.getAttribute('position').array as Float32Array;
}

/** Na janela do selo, a coluna 4 é a beira leste; estas linhas dela são comparadas. */
const COLUNA_BEIRA = 4;
const LINHAS_BEIRA = [0, 2, 4];

/**
 * A cena do boot na janela do selo, montada uma vez para os dois casos (B9:
 * cada montagem custa ~8 s). O terreno da beira é copiado logo ao montar,
 * antes de qualquer troca de janela; o caso da troca usa a cena depois.
 */
let boot: Promise<{ cena: CenaJanela; scene: THREE.Scene; naBeira: number[][] }> | null = null;
function cenaDoBoot() {
  boot ??= (async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena, scene } = await cenaEm([ox, oz]);
    const naBeira = LINHAS_BEIRA.map((l) => Array.from(terrenoDoChunk(cena, ox / 16 + COLUNA_BEIRA, oz / 16 + l)));
    return { cena, scene, naBeira };
  })();
  return boot;
}
afterAll(async () => {
  if (!boot) return;
  const { cena, scene } = await boot;
  cena.conteudoAtual?.dispose();
  scene.clear();
});

describe('cache de chunks da cena (etapa 2, 2026-12-03)', () => {
  // L16: montar a cena do boot (~8 s) e trocar de janela num caso só passava
  // de 10 s; a montagem e o que ela já prova ficam neste caso.
  it('o boot guarda os 25 chunks da janela e não falta nenhum', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena } = await cenaDoBoot();
    expect(cena.chunksGuardados).toBe(25);
    expect(cena.chunksFaltando(ox, oz)).toEqual([]);
  });

  it('a troca reaproveita os 20 chunks que continuam e monta só os 5 novos', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    const { cena } = await cenaDoBoot();
    {
      const faltando = cena.chunksFaltando(ox + 16, oz);
      expect(faltando).toHaveLength(5);
      expect(faltando.every(([cx]) => cx === ox / 16 + 5)).toBe(true);

      const antes = cena.conteudoAtual!.chunks.filter((c) => c.cx > ox / 16);
      const prox = janela(ox + 16, oz);
      cena.atualizar(prox.mapa, prox.mundo, prox.vegetacao);
      const depois = cena.conteudoAtual!.chunks;
      // Os mesmos objetos (nada remontado) para os 20 que continuam.
      for (const c of antes) expect(depois).toContain(c);
      expect(cena.conteudoAtual!.medicao.chunksNovos).toBe(5);
      // Só os chunks da janela estão na cena; a coluna que saiu fica guardada.
      const naCena = cena.grupoConteudo.getObjectByName('chunks')!.children;
      expect(naCena).toHaveLength(25);
      expect(cena.chunksGuardados).toBe(30);

      // Andando mais 1 + RETENCAO chunks, a primeira coluna sai do cache.
      for (let k = 2; k <= 2 + RETENCAO_CHUNKS; k++) {
        const j = janela(ox + 16 * k, oz);
        cena.atualizar(j.mapa, j.mundo, j.vegetacao);
      }
      expect(cena.chunksFaltando(ox, oz)).toHaveLength(5 + 5 * (RETENCAO_CHUNKS + 1) - 5 * RETENCAO_CHUNKS);
      expect(cena.chunksGuardados).toBe(25 + 5 * RETENCAO_CHUNKS);
      cena.processarDescarte(Infinity);
    }
  });

  it('o chunk que nasce na BEIRA da janela tem o mesmo terreno de quando nasce no miolo', async () => {
    const [ox, oz] = origemDoSelo(SEMENTE);
    // Na janela em (ox, oz) o chunk da coluna 4 está na beira leste; na janela
    // em (ox + 32, oz) ele está no miolo (coluna 2).
    const { naBeira } = await cenaDoBoot();
    const cx = ox / 16 + COLUNA_BEIRA;
    const linhas = LINHAS_BEIRA.map((l) => oz / 16 + l);
    vi.restoreAllMocks();
    const b = await cenaEm([ox + 32, oz]);
    try {
      const noMiolo = linhas.map((cz) => Array.from(terrenoDoChunk(b.cena, cx, cz)));
      expect(noMiolo).toEqual(naBeira);
    } finally {
      b.cena.conteudoAtual?.dispose();
      b.scene.clear();
    }
  });
});
