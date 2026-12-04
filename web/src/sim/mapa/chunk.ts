/**
 * Chunk 16×16 do mundo procedural.
 *
 * O conteúdo é gerado só por `(cx, cz, semente)`; o halo de 1 célula em volta
 * serve para costurar com os vizinhos e é o que o teste de emenda compara com o
 * miolo do chunk ao lado. Não há cache global: gerar o mesmo chunk duas vezes
 * dá arrays iguais.
 */

import {
  BIOMA_OCEANO,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
  elevacao,
  indiceBioma,
  materiaisDoBioma,
  nivelDeJogo,
  rotuloBioma,
  rotuloDoIndice,
  ruidoBordaH,
  ruidoBordaU,
  umidade,
} from './campo';
import type { Bioma } from './campo';
import { aguaFixaEm } from './relevo';
import { pesosHabitat } from './habitat';

const LADO_CONTEUDO = TAMANHO_CHUNK;
const LADO_HALO = TAMANHO_CHUNK + 2; // 18: células de mundo cx*16-1 .. cx*16+16
const LADO_AMOSTRA = TAMANHO_CHUNK + 4; // 20: +1 para a diferença central do halo
const MARGEM_AMOSTRA = 2;
const CELULAS_CONTEUDO = LADO_CONTEUDO * LADO_CONTEUDO;
const CELULAS_HALO = LADO_HALO * LADO_HALO;

export interface ChunkMapa {
  cx: number;
  cz: number;
  /** Altura contínua do miolo 16×16, linha-major `z*16+x`. */
  h: Float32Array;
  /** Nível de jogo (0 no mar, 1..8 na terra, passo 0,25) do miolo. */
  nivel: Float32Array;
  /** Índice do bioma dominante do miolo (0..3 terra, 4 água fixa, 5 pântano). */
  bioma: Uint8Array;
  /**
   * Pesos de MATERIAL do chão 4×16×16 por plano `[terra,rocha,mata,campo]`
   * (`materiaisDoBioma`; G2). Água fixa = quatro zeros.
   */
  pesos: Float32Array;
  /** Halo 18×18: altura (índice `hz*18+hx`, mundo `cx*16-1+hx`). */
  haloH: Float32Array;
  /** Halo 18×18 do nível. */
  haloNivel: Float32Array;
  /** Halo 18×18 do índice de bioma. */
  haloBioma: Uint8Array;
}

export interface ValorMapa {
  h: number;
  nivel: number;
  bioma: Bioma;
}

export interface ChunkCoord {
  cx: number;
  cz: number;
}

/** Índice de `pesos` do chunk (plano `k`, célula local `ix, iz`). */
export function indicePesoChunk(ix: number, iz: number, k: number): number {
  return k * CELULAS_CONTEUDO + iz * LADO_CONTEUDO + ix;
}

/** Chunk que contém a célula de mundo `(x, z)`. */
export function chunkDeCelula(x: number, z: number): ChunkCoord {
  return { cx: Math.floor(x / TAMANHO_CHUNK), cz: Math.floor(z / TAMANHO_CHUNK) };
}

/** Chave estável de chunk para cache local de consumidores. */
export function chaveChunk(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function exigirInteiro(v: number, nome: string): void {
  if (!Number.isInteger(v)) throw new Error(`${nome} precisa ser inteiro; recebeu ${v}`);
}

/**
 * Gera um chunk puro. Só lê `(cx, cz, semente)`.
 *
 * `h` é amostrada uma vez numa grade 20×20 (halo + 1 célula para a diferença
 * central); o gradiente de cada célula sai do próprio array, sem chamar
 * `declive` de novo. `u` e os ruídos de borda são calculados só para a terra.
 */
export function gerarChunk(cx: number, cz: number, semente: number = SEMENTE_MUNDO): ChunkMapa {
  exigirInteiro(cx, 'cx');
  exigirInteiro(cz, 'cz');
  const baseX = cx * TAMANHO_CHUNK;
  const baseZ = cz * TAMANHO_CHUNK;

  // 1) Altura contínua numa grade 20×20: halo 18×18 + 1 célula de cada lado,
  //    o suficiente para a diferença central do halo ser idêntica à de
  //    `campo.declive` (e, portanto, à do chunk vizinho).
  const amostra = new Float32Array(LADO_AMOSTRA * LADO_AMOSTRA);
  for (let az = 0; az < LADO_AMOSTRA; az++) {
    const z = baseZ + az - MARGEM_AMOSTRA;
    for (let ax = 0; ax < LADO_AMOSTRA; ax++) {
      const x = baseX + ax - MARGEM_AMOSTRA;
      amostra[az * LADO_AMOSTRA + ax] = elevacao(x, z, semente);
    }
  }

  // 2) Halo 18×18: h, nível, bioma e os pesos (que o miolo copia).
  const haloH = new Float32Array(CELULAS_HALO);
  const haloNivel = new Float32Array(CELULAS_HALO);
  const haloBioma = new Uint8Array(CELULAS_HALO);
  const pesosHalo = new Float32Array(CELULAS_HALO * 4);
  const material = new Float32Array(4);

  for (let hz = 0; hz < LADO_HALO; hz++) {
    const az = hz + 1;
    const z = baseZ + hz - 1;
    for (let hx = 0; hx < LADO_HALO; hx++) {
      const ax = hx + 1;
      const x = baseX + hx - 1;
      const i = hz * LADO_HALO + hx;
      const h = amostra[az * LADO_AMOSTRA + ax];
      haloH[i] = h;
      haloNivel[i] = nivelDeJogo(h);

      // O selo vive em coordenadas de mundo: a mesma célula é rio/lago no
      // halo, no chunk isolado e em qualquer janela. Mantém h original para
      // as cotas de bioma; a escavação visível vem do campo de relevo.
      if (h > 0 && aguaFixaEm(x + 0.5, z + 0.5, semente)) {
        haloNivel[i] = 0;
        haloBioma[i] = BIOMA_OCEANO;
        continue;
      }
      if (h <= 0) {
        haloBioma[i] = BIOMA_OCEANO;
        continue;
      }

      const dx =
        (amostra[az * LADO_AMOSTRA + ax + 1] - amostra[az * LADO_AMOSTRA + ax - 1]) / 2;
      const dz =
        (amostra[(az + 1) * LADO_AMOSTRA + ax] - amostra[(az - 1) * LADO_AMOSTRA + ax]) / 2;
      const grad = Math.hypot(dx, dz);
      const u = umidade(x, z, h, semente);
      const hb = h + ruidoBordaH(x, z, semente);
      const ub = u + ruidoBordaU(x, z, semente);
      const habitat = pesosHabitat(x, z, h, u, grad, hb, ub, semente);
      haloBioma[i] = indiceBioma(rotuloBioma(habitat, h));
      materiaisDoBioma(habitat, material);
      const p = i * 4;
      pesosHalo[p] = material[0];
      pesosHalo[p + 1] = material[1];
      pesosHalo[p + 2] = material[2];
      pesosHalo[p + 3] = material[3];
    }
  }

  // 3) Miolo 16×16: copiado do halo, para o teste de emenda ser exato.
  const h = new Float32Array(CELULAS_CONTEUDO);
  const nivel = new Float32Array(CELULAS_CONTEUDO);
  const bioma = new Uint8Array(CELULAS_CONTEUDO);
  const pesos = new Float32Array(CELULAS_CONTEUDO * 4);
  for (let iz = 0; iz < LADO_CONTEUDO; iz++) {
    const hz = iz + 1;
    for (let ix = 0; ix < LADO_CONTEUDO; ix++) {
      const hx = ix + 1;
      const ci = iz * LADO_CONTEUDO + ix;
      const hi = hz * LADO_HALO + hx;
      h[ci] = haloH[hi];
      nivel[ci] = haloNivel[hi];
      bioma[ci] = haloBioma[hi];
      for (let k = 0; k < 4; k++) {
        pesos[k * CELULAS_CONTEUDO + ci] = pesosHalo[hi * 4 + k];
      }
    }
  }

  return { cx, cz, h, nivel, bioma, pesos, haloH, haloNivel, haloBioma };
}

function valorDoHalo(chunk: ChunkMapa, x: number, z: number): ValorMapa {
  const hx = x - chunk.cx * TAMANHO_CHUNK + 1;
  const hz = z - chunk.cz * TAMANHO_CHUNK + 1;
  if (hx < 0 || hx >= LADO_HALO || hz < 0 || hz >= LADO_HALO) {
    throw new Error(
      `célula (${x},${z}) fora do halo do chunk (${chunk.cx},${chunk.cz}); ` +
        `o halo cobre ${chunk.cx * TAMANHO_CHUNK - 1}..${chunk.cx * TAMANHO_CHUNK + TAMANHO_CHUNK}`,
    );
  }
  const i = hz * LADO_HALO + hx;
  return { h: chunk.haloH[i], nivel: chunk.haloNivel[i], bioma: rotuloDoIndice(chunk.haloBioma[i]) };
}

/** Valor do halo 18×18 (célula de mundo); lança erro fora do halo. */
export function valorComHalo(chunk: ChunkMapa, x: number, z: number): ValorMapa {
  exigirInteiro(x, 'x');
  exigirInteiro(z, 'z');
  return valorDoHalo(chunk, x, z);
}

/** Valor do miolo 16×16 (célula de mundo); lança erro fora do miolo. */
export function valorConteudo(chunk: ChunkMapa, x: number, z: number): ValorMapa {
  exigirInteiro(x, 'x');
  exigirInteiro(z, 'z');
  const ix = x - chunk.cx * TAMANHO_CHUNK;
  const iz = z - chunk.cz * TAMANHO_CHUNK;
  if (ix < 0 || ix >= LADO_CONTEUDO || iz < 0 || iz >= LADO_CONTEUDO) {
    throw new Error(
      `célula (${x},${z}) fora do miolo do chunk (${chunk.cx},${chunk.cz}); ` +
        `o miolo cobre ${chunk.cx * TAMANHO_CHUNK}..${chunk.cx * TAMANHO_CHUNK + TAMANHO_CHUNK - 1}`,
    );
  }
  const i = iz * LADO_CONTEUDO + ix;
  return { h: chunk.h[i], nivel: chunk.nivel[i], bioma: rotuloDoIndice(chunk.bioma[i]) };
}

function fnv1a(bytes: Uint8Array, inicial: number): number {
  let hash = inicial;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash;
}

/** Hash FNV-1a dos arrays de CONTEÚDO (h, nível, bioma e pesos). */
export function hashChunk(chunk: ChunkMapa): string {
  let hash = 0x811c9dc5;
  const arrays: Array<Float32Array | Uint8Array> = [chunk.h, chunk.nivel, chunk.bioma, chunk.pesos];
  for (const arr of arrays) {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    hash = fnv1a(bytes, hash);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
