/**
 * PREPARO PURO DA PRÓXIMA JANELA — o trabalho pesado do streaming fora do quadro.
 *
 * O shift síncrono da F6 custava ~0,5–1,5 s porque TUDO era refeito no mesmo
 * quadro: mapa, vegetação, campos da grama (4×4 amostras por célula), semeio e
 * malhas. Aqui está a parte que pode rodar antes da borda — e, no jogo, dentro
 * de um Worker:
 *
 * - `gerarJanela` (mapa 80×80, determinístico);
 * - `gerarVegetacao` com a densidade do jogo (a MESMA lista para colisão,
 *   alvos, superfície, partículas e cena);
 * - a grama dos chunks que a cena ainda não tem (`gramaDosChunks`: campos e
 *   matrizes das três camadas por chunk, 2026-12-03 — antes era a janela
 *   inteira a cada troca).
 *
 * Nada aqui usa DOM, `three` ou `Math.random`: a thread principal recebe
 * buffers e só embrulha em `InstancedMesh`/`BufferGeometry`. O resultado é
 * idêntico ao caminho síncrono (`mundo_chunks` usa as mesmas funções no
 * fallback).
 */

import superficieJson from '../../data/superficie.json';
import { instanciarGrama, type CamposGrama, type LoteGrama } from '../grama_lote';
import { ALTURA_NIVEL, NIVEL_CHAO } from '../natureza';
import { CHUNKS_JANELA, TAMANHO_CHUNK } from './campo';
import { buffersDoLote, gramaDosChunks, type GramaChunk } from './grama_chunk';
import { gerarJanela, type MapaGerado } from './janela';
import type { MemoChunks } from './regiao';
import { aplicarEdicoes, type EdicaoRelevo } from './edicao_relevo';
import { gerarVegetacao, type VegetacaoMapa } from './vegetacao';

/**
 * Densidade de árvores do jogo: a G1 alterou as áreas de floresta e, com a
 * densidade anterior (0,28), a janela da semente 42 subiu a 243 árvores e
 * 1,14 M triângulos de flora. A 0,18 há 152 árvores; com sub-bosque 0,5,
 * são ~747 mil triângulos, abaixo do orçamento de 800 mil para flora.
 * É um subconjunto determinístico por célula, não um corte por janela.
 */
export const DENSIDADE_ARVORES_JOGO = 0.18;

/** Sub-bosque: 0,5 do padrão para manter o orçamento da flora após a G1. */
export const DENSIDADE_SUB_BOSQUE_JOGO = 0.5;

/** Altura do plantio: o piso do nível 1 é 0,4; a grama nasce 2 cm abaixo. */
export const Y_NIVEL_1_JOGO = NIVEL_CHAO * ALTURA_NIVEL;

/**
 * A grama do JOGO numa região: densidade de projeto, sem o teto por janela
 * (decisão do operador, 2026-12-03). A cena em chunks usa `gramaDosChunks`,
 * que passa pela mesma porta (`semTeto`); esta fica para quem semeia uma região
 * já preparada (testes e ferramentas).
 */
export function instanciarGramaDoJogo(campos: CamposGrama): LoteGrama {
  return instanciarGrama(campos, superficieJson, { semTeto: true });
}

export interface TempoPreparo {
  mapaMs: number;
  vegetacaoMs: number;
  /** Campos + semeio da grama dos chunks pedidos (uma região só). */
  gramaMs: number;
  totalMs: number;
  /** Quantos chunks tiveram a grama preparada. */
  chunks: number;
}

/**
 * O que a janela seguinte precisa antes de virar cena (2026-12-03, etapa 2):
 * o mapa e a vegetação da janela (a simulação, os alvos e as copas vivem na
 * janela) e a grama SÓ dos chunks que a cena ainda não tem.
 */
export interface DadosJanelaPreparados {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
  gramaChunks: GramaChunk[];
  ms: TempoPreparo;
}

/** Os 25 chunks da janela de canto `(origemX, origemZ)`, em ordem z, x. */
export function chunksDaJanela(origemX: number, origemZ: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const cx0 = Math.floor(origemX / TAMANHO_CHUNK);
  const cz0 = Math.floor(origemZ / TAMANHO_CHUNK);
  for (let cz = 0; cz < CHUNKS_JANELA; cz++) {
    for (let cx = 0; cx < CHUNKS_JANELA; cx++) out.push([cx0 + cx, cz0 + cz]);
  }
  return out;
}

/**
 * Tudo o que uma janela precisa antes de virar cena (puro e determinístico).
 * `chunks`: de quais chunks preparar a grama (padrão: os 25 da janela).
 */
export function prepararJanela(
  origemX: number,
  origemZ: number,
  semente: number,
  chunks: ReadonlyArray<readonly [number, number]> = chunksDaJanela(origemX, origemZ),
  edicoes: readonly EdicaoRelevo[] = [],
  perfilFlora?: 'f1'
): DadosJanelaPreparados {
  const t0 = performance.now();
  const memo: MemoChunks = new Map();
  const mapa = gerarJanela(origemX, origemZ, semente);
  // T6: cratera/aterro entram no campo antes da grama, que planta na altura dele.
  if (mapa.relevo) {
    aplicarEdicoes(mapa.relevo, edicoes);
    mapa.edicoesGrama = edicoes.length;
  }
  const tMapa = performance.now();
  const vegetacao = gerarVegetacao(mapa, semente, {
    densidade: DENSIDADE_ARVORES_JOGO,
    semTufos: true,
    ...(perfilFlora ? { perfilFlora } : {}),
  });
  const tVegetacao = performance.now();
  const gramaChunks = gramaDosChunks(chunks, semente, memo, mapa.relevo);
  const tGrama = performance.now();
  return {
    mapa,
    vegetacao,
    gramaChunks,
    ms: {
      mapaMs: Number((tMapa - t0).toFixed(1)),
      vegetacaoMs: Number((tVegetacao - tMapa).toFixed(1)),
      gramaMs: Number((tGrama - tVegetacao).toFixed(1)),
      totalMs: Number((tGrama - t0).toFixed(1)),
      chunks: gramaChunks.length,
    },
  };
}

/** Buffers que podem atravessar o Worker sem cópia (transferables). */
export function buffersDePreparo(dados: DadosJanelaPreparados): ArrayBuffer[] {
  const out: ArrayBuffer[] = [dados.mapa.pesos.buffer as ArrayBuffer];
  if (dados.mapa.relevo) out.push(dados.mapa.relevo.base.buffer as ArrayBuffer);
  for (const g of dados.gramaChunks) out.push(...buffersDoLote(g.lote));
  return out;
}
