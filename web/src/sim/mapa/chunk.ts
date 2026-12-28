/**
 * Chunk 16×16 do mundo procedural.
 *
 * O conteúdo é gerado só por `(cx, cz, semente)`, e cada célula só pela
 * coordenada de mundo dela: vizinhos emendam sem se ver. Não há cache global:
 * gerar o mesmo chunk duas vezes dá arrays iguais.
 */

import {
  BIOMA_OCEANO,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
  altitudeDeBorda,
  elevacao,
  indiceBioma,
  materiaisDoBioma,
  nivelDeJogo,
  rotuloBioma,
  rotuloDoIndice,
  ruidoBordaU,
  umidade,
} from './campo';
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import type { Bioma } from './campo';
import { aguaFixaEm } from './relevo';
import { pesosHabitat } from './habitat';

const LADO_CONTEUDO = TAMANHO_CHUNK;
const CELULAS_CONTEUDO = LADO_CONTEUDO * LADO_CONTEUDO;

export interface ChunkMapa {
  cx: number;
  cz: number;
  /** Nível de jogo (0 na água fixa, 1..8 na terra, passo 0,25), linha-major `z*16+x`. */
  nivel: Float32Array;
  /** Índice do bioma dominante (0..3 terra, 4 água fixa, 5 pântano). */
  bioma: Uint8Array;
  /**
   * Pesos de MATERIAL do chão 4×16×16 por plano `[terra,rocha,mata,campo]`
   * (`materiaisDoBioma`; G2). Água fixa = quatro zeros.
   */
  pesos: Float32Array;
}

export interface ValorMapa {
  nivel: number;
  bioma: Bioma;
}

export interface ChunkCoord {
  cx: number;
  cz: number;
}

/**
 * Chunk que contém a célula de mundo `(x, z)`.
 * @soTeste acha o chunk de um lugar escolhido pelo teste.
 */
export function chunkDeCelula(x: number, z: number): ChunkCoord {
  return { cx: Math.floor(x / TAMANHO_CHUNK), cz: Math.floor(z / TAMANHO_CHUNK) };
}

function exigirInteiro(v: number, nome: string): void {
  if (!Number.isInteger(v)) throw new Error(`${nome} precisa ser inteiro; recebeu ${v}`);
}

/**
 * Gera um chunk puro. Só lê `(cx, cz, semente)`.
 *
 * A elevação é amostrada uma vez por célula e arredondada para Float32: é
 * esse valor que as regras leem. A umidade e os ruídos de borda são calculados
 * só para a terra.
 */
export function gerarChunk(cx: number, cz: number, semente: number = SEMENTE_MUNDO): ChunkMapa {
  return deUmaVez(gerarChunkAosPoucos(cx, cz, semente));
}

/** B115: `gerarChunk` que para a cada meia linha. */
export function* gerarChunkAosPoucos(cx: number, cz: number, semente: number): AosPoucos<ChunkMapa> {
  exigirInteiro(cx, 'cx');
  exigirInteiro(cz, 'cz');
  const nivel = new Float32Array(CELULAS_CONTEUDO);
  const bioma = new Uint8Array(CELULAS_CONTEUDO);
  const pesos = new Float32Array(CELULAS_CONTEUDO * 4);
  const material = new Float32Array(4);

  for (let i = 0; i < CELULAS_CONTEUDO; i++) {
    if (i && i % (LADO_CONTEUDO / 2) === 0) yield;
    const x = cx * TAMANHO_CHUNK + (i % LADO_CONTEUDO);
    const z = cz * TAMANHO_CHUNK + Math.floor(i / LADO_CONTEUDO);
    // O selo vive em coordenadas de mundo: a mesma célula é rio/lago no chunk
    // isolado e em qualquer janela. A água fixa fica com nível e pesos zero.
    if (aguaFixaEm(x + 0.5, z + 0.5, semente)) {
      bioma[i] = BIOMA_OCEANO;
      continue;
    }
    // A altura original, para as cotas de bioma; a escavação visível vem do
    // campo de relevo.
    const h = Math.fround(elevacao(x, z, semente));
    nivel[i] = nivelDeJogo(h);
    const u = umidade(x, z, h, semente);
    const hb = altitudeDeBorda(x, z, h, semente);
    const ub = u + ruidoBordaU(x, z, semente);
    const habitat = pesosHabitat(x, z, h, u, hb, ub, semente);
    bioma[i] = indiceBioma(rotuloBioma(habitat));
    materiaisDoBioma(habitat, material);
    for (let k = 0; k < 4; k++) pesos[k * CELULAS_CONTEUDO + i] = material[k];
  }

  return { cx, cz, nivel, bioma, pesos };
}

/**
 * Valor de uma célula de mundo do chunk; lança erro fora dele.
 * @soTeste lê uma célula do chunk para comparar com a regra pura.
 */
export function valorConteudo(chunk: ChunkMapa, x: number, z: number): ValorMapa {
  exigirInteiro(x, 'x');
  exigirInteiro(z, 'z');
  const ix = x - chunk.cx * TAMANHO_CHUNK;
  const iz = z - chunk.cz * TAMANHO_CHUNK;
  if (ix < 0 || ix >= LADO_CONTEUDO || iz < 0 || iz >= LADO_CONTEUDO) {
    throw new Error(
      `célula (${x},${z}) fora do chunk (${chunk.cx},${chunk.cz}); ` +
        `ele cobre ${chunk.cx * TAMANHO_CHUNK}..${chunk.cx * TAMANHO_CHUNK + TAMANHO_CHUNK - 1}`,
    );
  }
  const i = iz * LADO_CONTEUDO + ix;
  return { nivel: chunk.nivel[i], bioma: rotuloDoIndice(chunk.bioma[i]) };
}

function fnv1a(bytes: Uint8Array, inicial: number): number {
  let hash = inicial;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash;
}

/**
 * Hash FNV-1a dos arrays do chunk (nível, bioma e pesos).
 * @soTeste a assinatura que prova que o chunk sai igual.
 */
export function hashChunk(chunk: ChunkMapa): string {
  let hash = 0x811c9dc5;
  const arrays: Array<Float32Array | Uint8Array> = [chunk.nivel, chunk.bioma, chunk.pesos];
  for (const arr of arrays) {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    hash = fnv1a(bytes, hash);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
