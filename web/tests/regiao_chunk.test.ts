import { describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarRegiao, MARGEM_GRAMA_CHUNK } from '../src/sim/mapa/regiao';
import { gramaDoChunk, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { TRECHOS_GRAMA } from '../src/sim/mapa/repartir_grama';
import { gramaDaRegiao } from './apoio/de_uma_vez';
import { gerarJanela as gerarMapa } from '../src/sim/mapa/janela';
import { alturaChaoGrampeada } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import type { LoteGrama } from '../src/sim/grama_lote';

const SEMENTE = 20261130;

function chaves(m: Float32Array, n: number, x0: number, z0: number): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const x = m[i * 16 + 12];
    const z = m[i * 16 + 14];
    if (Math.floor(x) < x0 || Math.floor(x) >= x0 + 16 || Math.floor(z) < z0 || Math.floor(z) >= z0 + 16) continue;
    out.set(`${x.toFixed(4)},${z.toFixed(4)}`, m[i * 16 + 13]);
  }
  return out;
}

describe('região e grama por chunk', () => {
  it('a região alinhada à janela é a própria janela (células, níveis, biomas, pesos)', () => {
    const janela = gerarJanela(-64, -48, SEMENTE);
    const regiao = gerarRegiao(-64, -48, 80, 80, SEMENTE);
    expect(regiao.celulas).toEqual(janela.celulas);
    expect(regiao.alturas).toEqual(janela.alturas);
    expect(regiao.biomas).toEqual(janela.biomas);
    expect(Array.from(regiao.pesos)).toEqual(Array.from(janela.pesos));
  });

  it('um recorte desalinhado bate célula a célula com a janela', () => {
    const janela = gerarJanela(-64, -48, SEMENTE);
    const regiao = gerarRegiao(-64 + 15, -48 + 7, 18, 20, SEMENTE);
    for (let z = 0; z < 20; z++) {
      for (let x = 0; x < 18; x++) {
        expect(regiao.celulas[z][x]).toBe(janela.celulas[z + 7][x + 15]);
        expect(regiao.alturas?.[z][x]).toBe(janela.alturas?.[z + 7][x + 15]);
      }
    }
  });

  it('a grama do chunk é a da janela nas mesmas células', () => {
    const ox = -64;
    const oz = -48;
    // A grama da JANELA inteira, para comparar.
    const mapa = gerarMapa(ox, oz, SEMENTE);
    // T2: a grama nasce no relevo contínuo da janela (o mesmo campo do chunk).
    const chao = (x: number, z: number): number => alturaChaoGrampeada(mapa.relevo!, x, z);
    const grama = gramaDaRegiao(mapa, SEMENTE, { planta: chao, exato: chao });
    const janela = { grama };
    expect(MARGEM_GRAMA_CHUNK).toBeGreaterThanOrEqual(3);
    // Um chunk do miolo da janela (longe das bordas dela).
    for (const [cx, cz] of [
      [ox / 16 + 2, oz / 16 + 2],
      [ox / 16 + 1, oz / 16 + 3],
    ]) {
      const x0 = cx * TAMANHO_CHUNK;
      const z0 = cz * TAMANHO_CHUNK;
      const lote = gramaDoChunk(cx, cz, SEMENTE);
      // L2.1: os trechos do chunk; o último corte é o total.
      expect(lote.baldes.cortesTufos.length).toBe(TRECHOS_GRAMA + 1);
      expect(lote.baldes.cortesTufos[TRECHOS_GRAMA]).toBe(lote.tufos);
      for (const k of ['Cartoes', 'Tufos', 'Flores'] as const) {
        const nJanela = janela.grama[k === 'Cartoes' ? 'cartoes' : k === 'Tufos' ? 'tufos' : 'flores'];
        const nChunk = lote[k === 'Cartoes' ? 'cartoes' : k === 'Tufos' ? 'tufos' : 'flores'];
        const a = chaves(janela.grama[`matrizes${k}`], nJanela, x0, z0);
        const b = chaves(lote[`matrizes${k}`], nChunk, x0, z0);
        expect(b.size).toBe(nChunk);
        expect([...b.keys()].sort()).toEqual([...a.keys()].sort());
        let dyMax = 0;
        for (const [chave, y] of b) dyMax = Math.max(dyMax, Math.abs(y - (a.get(chave) ?? y)));
        expect(dyMax).toBeLessThan(1e-6);
      }
    }
  });
});

describe('grama de vários chunks numa região só', () => {
  it.each([[SEMENTE, [[-3, -2], [-2, -2], [-1, -2]]], [7, [[2, 5], [3, 5], [3, 6]]], [42, [[7, 11], [8, 11], [8, 12]]]] as Array<[number, Array<[number, number]>]>)('semente %i: dá os mesmos lotes que um chunk por vez, também na beira da água', (semente, lista) => {
    const juntos = gramaDosChunks(lista, semente);
    expect(juntos.some((g) => g.lote.peNaLama)).toBe(true);
    for (const { cx, cz, lote } of juntos) {
      const sozinho = gramaDoChunk(cx, cz, semente);
      expect(lote.tufos).toBe(sozinho.tufos);
      expect(lote.cartoes).toBe(sozinho.cartoes);
      expect(lote.flores).toBe(sozinho.flores);
      expect(lote.peNaLama).toEqual(sozinho.peNaLama);
      const pos = (m: Float32Array) => Array.from(m).filter((_, i) => i % 16 === 12 || i % 16 === 14);
      expect(pos(lote.matrizesTufos)).toEqual(pos(sozinho.matrizesTufos));
      expect(pos(lote.matrizesCartoes)).toEqual(pos(sozinho.matrizesCartoes));
    }
  });

  it.each([42, 7, 2024])('semente %i: no rio, a divisa dos chunks é a mesma de qualquer região, na forma também', (semente) => {
    const r = descreverBacia(0, 0, semente, baseJogo).rios[0], i = Math.round((r.pontos.length / 2 - 1) * 0.6);
    const cx = Math.floor(r.pontos[i * 2] / 16), cz = Math.floor(r.pontos[i * 2 + 1] / 16);
    // O tamanho, o tombo e a altura do chão de cada planta; o espelho do cartão segue o índice, e fica fora.
    const forma = (l: LoteGrama): string[] => ([[l.matrizesCartoes, l.cartoes], [l.matrizesTufos, l.tufos]] as const)
      .flatMap(([m, n]) => Array.from({ length: n }, (_, k) => [12, 14, 13, 4, 5, 6, 0, 2].map((e) => (e < 3 ? Math.abs(m[k * 16 + e]) : m[k * 16 + e]).toFixed(4)).join()));
    for (const { cx: a, cz: b, lote } of gramaDosChunks([[cx, cz], [cx + 1, cz], [cx, cz + 1], [cx + 1, cz + 1]], semente)) {
      expect(forma(lote), `chunk ${a},${b}`).toEqual(forma(gramaDoChunk(a, b, semente)));
    }
  });
});

