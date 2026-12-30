/**
 * O CACHE DOS CHUNKS DA CENA (etapa 2, 2026-12-03) — dono único de quais chunks
 * existem, quem os usa e quando saem.
 *
 * Cada chunk é montado UMA vez e guardado: a janela seguinte reaproveita os 20
 * que continuam e só monta os 5 novos. Um chunk só entra aqui por `por` e
 * `trocar`, e só sai por `trocar`, `tirar` e `despejar`; quem sai vai para a
 * fila do descarte no mesmo passo. Um chunk trocado (cratera) se troca em TODAS
 * as janelas vivas, a atual e as em preparo: sem isso uma delas poria de volta
 * na tela a malha de antes do tiro.
 *
 * A janela põe na cena os chunks dela (`mundo_chunks.aplicar`); aqui só se mexe
 * em `grupo` por um chunk trocado, tirado ou despejado.
 */

import type * as THREE from 'three';
import type { FilaDescarte } from './fila_descarte';
import type { ChunkCena } from './montagem_chunk';
import { LARGURA_JANELA, TAMANHO_CHUNK, chaveChunk } from './sim/mapa/campo';

/** Chunks por lado da janela da cena (a mesma 5×5 da simulação). */
export const CHUNKS_JANELA_CENA = LARGURA_JANELA / TAMANHO_CHUNK;
/**
 * Chunks além da janela que continuam guardados depois de sair dela (fora da
 * tela): voltar até 1 chunk atrás não remonta nada (2026-12-03).
 */
export const RETENCAO_CHUNKS = 1;

export interface CacheDeChunks {
  readonly tamanho: number;
  pegar(cx: number, cz: number): ChunkCena | undefined;
  /** Guarda um chunk novo e o devolve. */
  por(c: ChunkCena): ChunkCena;
  /**
   * Uma janela viva passa a usar os chunks das listas (as duas são trocadas no
   * lugar quando um chunk é refeito). Devolve o liberar, idempotente.
   */
  usar(chunks: ChunkCena[], aMontar: ChunkCena[]): () => void;
  /** `velho` ainda é o chunk guardado no lugar dele? */
  vale(velho: ChunkCena): boolean;
  /**
   * M-L9: `novo` entra no lugar de `velho` no cache, nas janelas vivas e na
   * tela (se o velho estava nela, ou se `naJanela`: ele podia ainda montar).
   */
  trocar(velho: ChunkCena, novo: ChunkCena, naJanela: (c: ChunkCena) => boolean): void;
  /** Tira do cache e da cena. */
  tirar(c: ChunkCena): void;
  /** L4: chunks que `despejar` não solta (janelas em preparo, dados pedidos). */
  proteger(chaves: ReadonlySet<string>): void;
  /** Solta os chunks sem uso a mais de `RETENCAO_CHUNKS` da janela de canto `origem`. */
  despejar(origem: readonly [number, number]): void;
}

export function criarCacheDeChunks(grupo: THREE.Group, descarte: FilaDescarte): CacheDeChunks {
  const guardados = new Map<string, ChunkCena>();
  /** T6: como trocar um chunk em cada janela viva. */
  const trocasVivas = new Set<(velho: ChunkCena, novo: ChunkCena) => void>();
  let protegidos: ReadonlySet<string> = new Set();

  const tirar = (c: ChunkCena): void => {
    guardados.delete(c.chave);
    c.grupo.removeFromParent();
    descarte.soltar(c);
  };

  return {
    get tamanho(): number {
      return guardados.size;
    },
    pegar: (cx, cz) => guardados.get(chaveChunk(cx, cz)),
    por(c): ChunkCena {
      guardados.set(c.chave, c);
      return c;
    },
    usar(chunks, aMontar): () => void {
      for (const c of chunks) c.usos++;
      const trocar = (velho: ChunkCena, novo: ChunkCena): void => {
        const i = chunks.indexOf(velho);
        if (i >= 0) chunks[i] = novo;
        const j = aMontar.indexOf(velho);
        if (j >= 0) aMontar[j] = novo;
      };
      trocasVivas.add(trocar);
      let liberado = false;
      return () => {
        if (liberado) return;
        liberado = true;
        trocasVivas.delete(trocar);
        for (const c of chunks) c.usos = Math.max(0, c.usos - 1);
      };
    },
    vale: (velho) => guardados.get(velho.chave) === velho,
    trocar(velho, novo, naJanela): void {
      novo.usos = velho.usos;
      // Sem tirar a chave antes: o lugar dela no `Map` é a ordem do despejo.
      guardados.set(novo.chave, novo);
      for (const trocar of trocasVivas) trocar(velho, novo);
      // O novo entra antes de o velho sair: nenhum quadro sem chão.
      if (velho.grupo.parent === grupo || naJanela(novo)) grupo.add(novo.grupo);
      velho.grupo.removeFromParent();
      descarte.soltar(velho);
    },
    tirar,
    proteger(chaves): void {
      protegidos = chaves;
    },
    despejar(origem): void {
      const cx0 = Math.floor(origem[0] / TAMANHO_CHUNK) - RETENCAO_CHUNKS;
      const cz0 = Math.floor(origem[1] / TAMANHO_CHUNK) - RETENCAO_CHUNKS;
      const lado = CHUNKS_JANELA_CENA + 2 * RETENCAO_CHUNKS;
      for (const [chave, c] of guardados) {
        if (c.usos > 0 || protegidos.has(chave)) continue;
        const perto = c.cx >= cx0 && c.cx < cx0 + lado && c.cz >= cz0 && c.cz < cz0 + lado;
        if (!perto) tirar(c);
      }
    },
  };
}
