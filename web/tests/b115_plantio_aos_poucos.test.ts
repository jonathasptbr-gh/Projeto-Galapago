import { afterAll, describe, expect, it, vi } from 'vitest';
import estiloJson from '../../dados/estilo.json';
import { lerEstilo } from '../src/estilo';
import * as gramaChunk from '../src/sim/mapa/grama_chunk';
import type { GramaChunk } from '../src/sim/mapa/repartir_grama';
import type { AosPoucos } from '../src/sim/aos_poucos';
import { campoDensidadeAosPoucos } from '../src/sim/vegetacao';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { origemDoSelo, type CenaJanela } from '../src/mundo_chunks';
import { janelaDeTeste, montarCenaNode, type CenaNode } from './apoio/cena_node';

/** B115: sem os dados do Worker, a página planta o chunk em pedaços, no orçamento do quadro, com o mesmo resultado da conta inteira. */

const estilo = lerEstilo(estiloJson).chao;
const { gramaDosChunks, gramaDosChunksAosPoucos } = gramaChunk;

describe('B115 — a conta do plantio em pedaços', () => {
  // Uma janela por semente: a encosta da montanha, o começo do mundo e mais dois biomas.
  it.each([[20261130, -56, 31], [42, 0, 0], [7, 3, 0], [1691292606, 1, 1]])('semente %i, janela (%i, %i): duas obras que se alternam dão os lotes da conta inteira', (semente, ox, oz) => {
    const mapa = gerarJanela(ox * 16, oz * 16, semente);
    const flora = { vegetacao: gerarVegetacao(mapa, semente, { densidade: 1 }), densidadeSub: 1.6, densidadeArvores: 1 };
    const chunks = [[ox + 1, oz + 1], [ox + 3, oz + 2]] as const;
    const obras: Array<AosPoucos<GramaChunk[]>> = chunks.map((c) => gramaDosChunksAosPoucos([c], semente, undefined, mapa.relevo, estilo, flora));
    const passos = [0, 0], lotes: GramaChunk[] = [];
    // Um pedaço de cada por vez: a que para no meio não pode achar o rascunho da outra.
    while (lotes.filter(Boolean).length < 2) {
      obras.forEach((o, i) => {
        if (lotes[i]) return;
        const r = o.next();
        passos[i]++;
        if (r.done) lotes[i] = r.value[0];
      });
    }
    chunks.forEach((c, i) => expect(lotes[i]).toEqual(gramaDosChunks([c], semente, undefined, mapa.relevo, estilo, flora)[0]));
    for (const n of passos) expect(n).toBeGreaterThan(100);
  }, 60_000);

  it('o campo de densidade para entre as contas da borda e a cada 32 linhas do ruído', () => {
    const conta = campoDensidadeAosPoucos(new Uint8Array(24 * 24).fill(1), 24, 24, [0, 0]);
    let n = 0;
    while (!conta.next().done) n++;
    expect(n).toBe(4 + (24 * 8) / 32);
  });
});

describe('B115 — o plantio na cena', () => {
  const SEMENTE = 42, origem = origemDoSelo(SEMENTE), edicoes: EdicaoRelevo[] = [];
  let boot: Promise<CenaNode> | null = null;
  const cenaDoBoot = () => (boot ??= montarCenaNode(janelaDeTeste(...origem, SEMENTE), { edicoes: () => edicoes }));
  afterAll(async () => { vi.restoreAllMocks(); (await boot)?.soltar(); });
  const viz = janelaDeTeste(origem[0] + 16, origem[1], SEMENTE), fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
  const cx = origem[0] / 16 + 5, cz0 = origem[1] / 16;
  /** Os lotes que saíram do plantio desta thread, e quantas contas começaram. */
  function espiar() {
    const real = gramaDosChunksAosPoucos, obras: number[] = [];
    const espiao = vi.spyOn(gramaChunk, 'gramaDosChunksAosPoucos').mockImplementation((...a) => { obras.push(a[0][0][1]); return real(...a); });
    return { obras, soltar: () => espiao.mockRestore() };
  }
  function plantar(cena: CenaJanela, cz: number): number {
    let n = 1;
    while (!cena.plantarAntes(cx, cz, fonte, 0)) n++;
    return n;
  }

  it('sem dados, planta em muitos quadros e depois monta pela lista, sem outra conta', async () => {
    const { cena } = await cenaDoBoot(), e = espiar();
    try {
      expect(plantar(cena, cz0)).toBeGreaterThan(50);
      // O Worker ainda é chamado: nada do chunk foi montado.
      expect(cena.chunkTemDados(cx, cz0)).toBe(false);
      for (let i = 0; i < 4000 && !cena.chunkMontado(cx, cz0); i++) cena.passoChunks(0, [[cx, cz0]]);
      expect(cena.chunkMontado(cx, cz0)).toBe(true);
      expect(e.obras).toEqual([cz0]);
    } finally {
      e.soltar();
    }
  });

  it('os dados do Worker que chegam no meio valem: nada mais é plantado aqui', async () => {
    const { cena } = await cenaDoBoot(), e = espiar(), cz = cz0 + 1;
    try {
      for (let i = 0; i < 10; i++) expect(cena.plantarAntes(cx, cz, fonte, 0)).toBe(false);
      const d = prepararJanela(origem[0] + 16, origem[1], SEMENTE, [[cx, cz]]);
      e.obras.length = 0;
      expect(cena.garantirChunk(cx, cz, fonte, { lote: d.gramaChunks[0].lote, agua: d.margens?.[0], baseSelos: 0 })).toBe(true);
      expect(cena.plantarAntes(cx, cz, fonte, 0)).toBe(true);
      cena.montarChunkJa(cx, cz, fonte);
      expect(e.obras).toEqual([]);
    } finally {
      e.soltar();
    }
  });

  it('um selo que alcança o chunk no meio recomeça o plantio; um de longe, não', async () => {
    const { cena } = await cenaDoBoot(), e = espiar(), cz = cz0 + 2;
    try {
      for (let i = 0; i < 10; i++) cena.plantarAntes(cx, cz, fonte, 0);
      edicoes.push({ x: (cx - 4) * 16 + 8, z: cz * 16 + 8, raio: 3, altura: -0.8 });
      cena.plantarAntes(cx, cz, fonte, 0);
      expect(e.obras).toEqual([cz]);
      edicoes.push({ x: cx * 16 + 8, z: cz * 16 + 8, raio: 3, altura: -0.8 });
      cena.plantarAntes(cx, cz, fonte, 0);
      expect(e.obras).toEqual([cz, cz]);
    } finally {
      e.soltar();
      edicoes.length = 0;
    }
  });
});
