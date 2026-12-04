/**
 * Janela ativa de 5×5 chunks (80×80 células) — o que a `Mundo` contém.
 *
 * A janela é montada a partir de chunks puros; não há cache nem estado global.
 * A origem anda de 16 em 16 células (um chunk) e é a célula de mundo do canto
 * local `[0,0]`.
 */

import type { MapaDados } from '../mundo';
import type { CampoNiveis } from '../niveis';
import { campoDoJogo } from './altura_jogo';
import {
  ALTURA_JANELA,
  CHUNKS_JANELA,
  LARGURA_JANELA,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
  declive,
  materialDeBioma,
  rotuloDoIndice,
} from './campo';
import type { ChunkMapa } from './chunk';
import { gerarChunk } from './chunk';

const CELULAS_JANELA = LARGURA_JANELA * ALTURA_JANELA;
const CENTRO_X = Math.floor(LARGURA_JANELA / 2);
const CENTRO_Z = Math.floor(ALTURA_JANELA / 2);

export interface MapaGerado extends MapaDados {
  semente: number;
  /** Célula de mundo do canto local `[0,0]`. */
  origem: [number, number];
  largura: number;
  altura: number;
  biomas: string[][];
  /** Pesos de material 4×80×80 em planos `[terra,rocha,mata,campo]` (G2). */
  pesos: Float32Array;
  inicio: [number, number];
  /**
   * Relevo contínuo da janela (T2): o campo de níveis do perfil `jogo`, 2
   * segmentos por célula, com 1 amostra de halo. É a altura que o desenho, o
   * lobo, a grama, a flora e a água leem. Recortes (`gerarRegiao`) não têm.
   */
  relevo?: CampoNiveis;
  /**
   * T6: quantos selos de edição do relevo o preparo já somou ANTES de semear a
   * grama dos chunks (os selos que chegarem depois pedem grama refeita).
   */
  edicoesGrama?: number;
}

export interface JanelaGerada {
  mapa: MapaGerado;
  /** Chunks na ordem de geração `cz*5+cx` (a janela os descarta do mapa). */
  chunks: ChunkMapa[];
}

/** Índice de `MapaGerado.pesos` (plano `k`, célula local `x, z`). */
export function indicePesoJanela(x: number, z: number, k: number): number {
  return k * CELULAS_JANELA + z * LARGURA_JANELA + x;
}

function exigirOrigem(v: number, nome: string): void {
  if (!Number.isInteger(v) || v % TAMANHO_CHUNK !== 0) {
    throw new Error(
      `${nome}=${v} precisa ser múltiplo de ${TAMANHO_CHUNK}: a janela anda de chunk em chunk`,
    );
  }
}

function candidatoInicio(
  alturas: number[][],
  localX: number,
  localZ: number,
  origemX: number,
  origemZ: number,
  semente: number,
): boolean {
  const nivel = alturas[localZ][localX];
  if (!Number.isFinite(nivel) || nivel < 1 || nivel > 2) return false;
  return declive(origemX + localX, origemZ + localZ, semente) <= 0.5;
}

/** Varre anéis crescentes a partir do centro até achar terra baixa e plana. */
function procurarInicio(
  alturas: number[][],
  origemX: number,
  origemZ: number,
  semente: number,
): [number, number] {
  const raioMax = Math.max(
    CENTRO_X,
    LARGURA_JANELA - 1 - CENTRO_X,
    CENTRO_Z,
    ALTURA_JANELA - 1 - CENTRO_Z,
  );
  for (let raio = 0; raio <= raioMax; raio++) {
    const x0 = Math.max(0, CENTRO_X - raio);
    const x1 = Math.min(LARGURA_JANELA - 1, CENTRO_X + raio);
    const z0 = Math.max(0, CENTRO_Z - raio);
    const z1 = Math.min(ALTURA_JANELA - 1, CENTRO_Z + raio);

    for (let x = x0; x <= x1; x++) {
      if (candidatoInicio(alturas, x, z0, origemX, origemZ, semente)) return [x, z0];
    }
    if (z1 !== z0) {
      for (let x = x0; x <= x1; x++) {
        if (candidatoInicio(alturas, x, z1, origemX, origemZ, semente)) return [x, z1];
      }
    }
    for (let z = z0 + 1; z < z1; z++) {
      if (candidatoInicio(alturas, x0, z, origemX, origemZ, semente)) return [x0, z];
    }
    if (x1 !== x0) {
      for (let z = z0 + 1; z < z1; z++) {
        if (candidatoInicio(alturas, x1, z, origemX, origemZ, semente)) return [x1, z];
      }
    }
  }
  return [CENTRO_X, CENTRO_Z];
}

/**
 * Gera a janela e devolve também os chunks usados. `gerarJanela` é a porta
 * normal; este helper existe para o teste comparar chunk isolado × janela.
 */
export function gerarJanelaComChunks(
  origemX: number,
  origemZ: number,
  semente: number = SEMENTE_MUNDO,
): JanelaGerada {
  exigirOrigem(origemX, 'origemX');
  exigirOrigem(origemZ, 'origemZ');

  const linhas: string[][] = [];
  const alturas: number[][] = [];
  const biomas: string[][] = [];
  for (let z = 0; z < ALTURA_JANELA; z++) {
    linhas.push(new Array<string>(LARGURA_JANELA).fill('~'));
    alturas.push(new Array<number>(LARGURA_JANELA).fill(0));
    biomas.push(new Array<string>(LARGURA_JANELA).fill('oceano'));
  }
  const pesos = new Float32Array(CELULAS_JANELA * 4);
  const chunks: ChunkMapa[] = [];

  const baseCx = origemX / TAMANHO_CHUNK;
  const baseCz = origemZ / TAMANHO_CHUNK;
  for (let cz = 0; cz < CHUNKS_JANELA; cz++) {
    for (let cx = 0; cx < CHUNKS_JANELA; cx++) {
      const chunk = gerarChunk(baseCx + cx, baseCz + cz, semente);
      chunks.push(chunk);
      for (let iz = 0; iz < TAMANHO_CHUNK; iz++) {
        const lz = cz * TAMANHO_CHUNK + iz;
        for (let ix = 0; ix < TAMANHO_CHUNK; ix++) {
          const lx = cx * TAMANHO_CHUNK + ix;
          const i = iz * TAMANHO_CHUNK + ix;
          alturas[lz][lx] = chunk.nivel[i];
          const rotulo = rotuloDoIndice(chunk.bioma[i]);
          biomas[lz][lx] = rotulo;
          linhas[lz][lx] = materialDeBioma(rotulo);
          for (let k = 0; k < 4; k++) {
            pesos[k * CELULAS_JANELA + lz * LARGURA_JANELA + lx] =
              chunk.pesos[k * TAMANHO_CHUNK * TAMANHO_CHUNK + i];
          }
        }
      }
    }
  }

  const inicio = procurarInicio(alturas, origemX, origemZ, semente);
  const mapa: MapaGerado = {
    semente,
    origem: [origemX, origemZ],
    largura: LARGURA_JANELA,
    altura: ALTURA_JANELA,
    celula_px: 32,
    celulas: linhas.map((linha) => linha.join('')),
    alturas,
    biomas,
    pesos,
    objetos: [],
    inicio,
    relevo: campoDoJogo(origemX, origemZ, LARGURA_JANELA, ALTURA_JANELA, semente),
  };
  return { mapa, chunks };
}

/** Gera a janela ativa 80×80 a partir do canto de mundo `(origemX, origemZ)`. */
export function gerarJanela(
  origemX: number,
  origemZ: number,
  semente: number = SEMENTE_MUNDO,
): MapaGerado {
  return gerarJanelaComChunks(origemX, origemZ, semente).mapa;
}
