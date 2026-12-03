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
 * - `prepararCamposGrama` (máscara + densidade + interior + água + altura);
 * - `instanciarGrama` (matrizes das três camadas de grama).
 *
 * Nada aqui usa DOM, `three` ou `Math.random`: a thread principal recebe
 * buffers e só embrulha em `InstancedMesh`/`BufferGeometry`. O resultado é
 * idêntico ao caminho síncrono (`mundo_chunks` usa as mesmas funções no
 * fallback).
 */

import superficieJson from '../../data/superficie.json';
import {
  instanciarGrama,
  prepararCamposGrama,
  type CamposGrama,
  type LoteGrama,
} from '../grama_lote';
import { ALTURA_NIVEL, NIVEL_CHAO } from '../natureza';
import { gerarJanela, type MapaGerado } from './janela';
import { gerarVegetacao, type VegetacaoMapa } from './vegetacao';

/**
 * Densidade de árvores do JOGO (0,28): a janela do selo tem 658 árvores no
 * padrão da sim, e cada uma em chunks vira uma malha detalhada de ~4 mil
 * triângulos. A 0,28 sobram ~175 e o orçamento fechado (com a grama de ~400
 * mil triângulos) fica em ~1,20 M. Tufos, POIs e a vegetação dos testes
 * continuam no padrão (1); a mata reduzida é subconjunto determinístico.
 */
export const DENSIDADE_ARVORES_JOGO = 0.28;

/**
 * Sub-bosque do jogo: 0,7 da densidade do planejamento. Samambaia é a malha
 * mais cara do sub-bosque (800 tri) e a que mais pesa no orçamento; a 0,7 a
 * janela do selo fica com ~84 samambaias, ~158 sub-bosques, ~30 rochas e ~9
 * troncos caídos.
 */
export const DENSIDADE_SUB_BOSQUE_JOGO = 0.7;

/** Altura do plantio: o piso do nível 1 é 0,4; a grama nasce 2 cm abaixo. */
export const Y_NIVEL_1_JOGO = NIVEL_CHAO * ALTURA_NIVEL;

export interface TempoPreparo {
  mapaMs: number;
  vegetacaoMs: number;
  camposMs: number;
  gramaMs: number;
  totalMs: number;
}

export interface DadosJanelaPreparados {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
  campos: CamposGrama;
  grama: LoteGrama;
  ms: TempoPreparo;
}

/**
 * A grama do JOGO: densidade de projeto, sem o teto por janela (decisão do
 * operador, 2026-12-03). O Worker e o caminho síncrono usam esta mesma porta.
 */
export function instanciarGramaDoJogo(campos: CamposGrama): LoteGrama {
  return instanciarGrama(campos, superficieJson, { semTeto: true });
}

/** Tudo o que uma janela precisa antes de virar cena (puro e determinístico). */
export function prepararJanela(
  origemX: number,
  origemZ: number,
  semente: number
): DadosJanelaPreparados {
  const t0 = performance.now();
  const mapa = gerarJanela(origemX, origemZ, semente);
  const tMapa = performance.now();
  const vegetacao = gerarVegetacao(mapa, semente, {
    densidade: DENSIDADE_ARVORES_JOGO,
    semTufos: true,
  });
  const tVegetacao = performance.now();
  const campos = prepararCamposGrama(mapa.celulas, {
    origem: mapa.origem,
    yNivel1: Y_NIVEL_1_JOGO,
    niveis: mapa.alturas,
  });
  const tCampos = performance.now();
  const grama = instanciarGramaDoJogo(campos);
  const tGrama = performance.now();
  return {
    mapa,
    vegetacao,
    campos,
    grama,
    ms: {
      mapaMs: Number((tMapa - t0).toFixed(1)),
      vegetacaoMs: Number((tVegetacao - tMapa).toFixed(1)),
      camposMs: Number((tCampos - tVegetacao).toFixed(1)),
      gramaMs: Number((tGrama - tCampos).toFixed(1)),
      totalMs: Number((tGrama - t0).toFixed(1)),
    },
  };
}

/** Buffers que podem atravessar o Worker sem cópia (transferables). */
export function buffersDePreparo(dados: DadosJanelaPreparados): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  const add = (v: ArrayBufferView | undefined): void => {
    if (!v) return;
    out.push(v.buffer as ArrayBuffer);
  };
  add(dados.mapa.pesos);
  add(dados.campos.mascara);
  add(dados.campos.bloqueio);
  add(dados.campos.densidade.dados);
  add(dados.campos.interior.dados);
  add(dados.campos.agua.dados);
  add(dados.campos.alturaCampo.dados);
  add(dados.grama.matrizesCartoes);
  add(dados.grama.matrizesTufos);
  add(dados.grama.matrizesFlores);
  add(dados.grama.baldes.cortesCartoes);
  add(dados.grama.baldes.cortesTufos);
  add(dados.grama.baldes.cortesFlores);
  add(dados.grama.baldes.yMin);
  add(dados.grama.baldes.yMax);
  return out;
}
