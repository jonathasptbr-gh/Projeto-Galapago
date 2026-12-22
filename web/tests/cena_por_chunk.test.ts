import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../../dados/terrenos.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import * as terrenoView from '../src/terreno_relevo_view';
import { estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { chunksDeOrigem } from '../src/coordenador_fila';
import {
  celulaInicial,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  superficieDaJanela,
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

/** Os selos que a cena vê (vazio fora do teste dos selos). */
const selosTeste: EdicaoRelevo[] = [];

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
    const cena = await construirCenaJanela(scene, mapa, mundo, {
      inicio: mundo.centro(celulaInicial(mapa, mundo, SEMENTE)),
      edicoes: () => selosTeste,
    });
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
    // Os dois prontos antes da troca: já vêm do caso anterior, ou são montados aqui (o caso roda sozinho).
    for (const [cx, cz] of [[5, 1], [5, 2]] as const) if (!cena.chunkMontado(cx, cz)) cena.montarChunkJa(cx, cz, fonte);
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

describe('cena — dados do Worker e selos (revisão do L4)', () => {
  it('selo que não alcança o chunk: a água e a flora do Worker continuam valendo; o que alcança solta os dados', async () => {
    const { cena } = await cenaDoBoot();
    const viz = janela(32, 0);
    const fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
    const d = prepararJanela(32, 0, SEMENTE, [[6, 0], [6, 1], [6, 2]]);
    const dados = (i: number) => ({ lote: d.gramaChunks[i].lote, agua: d.margens?.[i], baseSelos: 0 });
    expect(cena.garantirChunk(6, 0, fonte, dados(0))).toBe(true);
    expect(cena.garantirChunk(6, 1, fonte, dados(1))).toBe(true);
    expect(cena.garantirChunk(6, 2, fonte, dados(2))).toBe(true);
    // Um selo no meio do chunk (6, 1): não alcança (6, 0) nem (6, 2).
    selosTeste.push({ x: 6 * 16 + 8, z: 16 + 8, raio: 3, altura: -0.8 });
    const semear = vi.spyOn(terrenoView, 'semearMargemDoChunk');
    try {
      expect(cena.soltarDadosVelhos(6, 0)).toBe(false);
      expect(cena.soltarDadosVelhos(6, 1)).toBe(true);
      expect(cena.chunkTemDados(6, 1)).toBe(false);
      expect(cena.chunkTemDados(6, 0)).toBe(true);
      // (6, 0) monta com a margem do Worker (antes: qualquer selo refazia aqui).
      for (let i = 0; i < 20 && !cena.chunkMontado(6, 0); i++) cena.passoChunks(0, [[6, 0]]);
      expect(cena.chunkMontado(6, 0)).toBe(true);
      expect(semear).toHaveBeenCalledTimes(1);
      // (6, 2), que o selo também não alcança, monta pelo último recurso com a margem do Worker.
      semear.mockClear();
      expect(cena.soltarDadosVelhos(6, 2)).toBe(false);
      cena.montarChunkJa(6, 2, fonte);
      expect(semear).toHaveBeenCalledTimes(1);
    } finally {
      semear.mockRestore();
      selosTeste.length = 0;
    }
  });
});

describe('superficieDaJanela — estático recusado', () => {
  it('sem o estático aceito, a conta inteira com copas e banhado (a mesma de sem estático)', () => {
    const { mapa, vegetacao } = janela(16, 16);
    const est = estaticoDaJanela(mapa, {}, vegetacao);
    expect(est.superficie).toBeDefined();
    // Chave que o construtor recusa (como outro tamanho ou outra config).
    est.superficie!.chave = 'outra';
    // Os arrays estáticos são privados da `Superficie`.
    type Estaticos = { exposicao: Float32Array; lama: Float32Array; piso: Float32Array; textura: Uint8Array };
    const campos = (s: unknown): Estaticos => s as Estaticos;
    const recusada = campos(superficieDaJanela(mapa, vegetacao, est));
    const conta = campos(superficieDaJanela(mapa, vegetacao));
    expect(vegetacao.arvores.length).toBeGreaterThan(0);
    expect(recusada.exposicao).toEqual(conta.exposicao);
    expect(recusada.lama).toEqual(conta.lama);
    expect(recusada.piso).toEqual(conta.piso);
    expect(recusada.textura).toEqual(conta.textura);
    // E o aceito dá o mesmo resultado.
    const aceito = campos(superficieDaJanela(mapa, vegetacao, estaticoDaJanela(mapa, {}, vegetacao)));
    expect(aceito.exposicao).toEqual(conta.exposicao);
  });
});
