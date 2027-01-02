/**
 * P1: quanta lama há num ponto do mundo, para a regra das pegadas
 * (`sim/pegadas.ts`) decidir se a pata marca. Lê o que a casca de lama
 * (`relevo_view`) lê, sem a GPU:
 *
 * - o splat da `Superficie` (umidade G sob a neve: chuva, chão molhado e o
 *   banhado), pela mesma cobertura da casca (`cobreLama`, `lama_borda`);
 * - a lama da beira (a da beira dos rios, o bebedouro da CB3, a várzea), pelos
 *   atributos `beiraAgua` e `margemAgua` da malha do chunk, interpolados no
 *   triângulo como o WebGL faz, e a conta `lamaDaBeira` (a da casca sem o
 *   ruído da borda). Debaixo da água a do splat para onde ela para (`lamaEntra`).
 *
 * O ponto só é consultado quando uma pata toca o chão (~4 vezes por passada).
 */

import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import type { ChunkCena } from './montagem_chunk';
import { banhadoDosMateriais } from './sim/mapa/campo';
import { indicePesoJanela, type MapaGerado } from './sim/mapa/janela';
import { terraNua } from './sim/mapa/terra_nua';
import { lamaDaBeira, lamaEntra, lamaNoGramado } from './sim/pegadas';
import { cobreLama } from './sim/relevo';
import { clamp01 } from './sim/rng';
import type { Superficie } from './sim/superficie';

export const VOLUME = (superficieJson as { visual?: { volume?: unknown } }).visual?.volume ?? {};

const LONGE_DA_AGUA = { beira: 0, entra: 1 };
/** Pela malha do chunk que contém (x, z): a lama da beira e quanto a do splat ainda aparece (`lamaEntra`). */
function lamaDaMalha(chunks: readonly ChunkCena[], x: number, z: number): { beira: number; entra: number } {
  for (const c of chunks) {
    const geo = c.relevo?.mesh.geometry as THREE.BufferGeometry | undefined;
    const caixa = geo?.boundingBox;
    if (!geo || !caixa || x < caixa.min.x || x > caixa.max.x || z < caixa.min.z || z > caixa.max.z) continue;
    const beira = geo.getAttribute('beiraAgua') as THREE.BufferAttribute | undefined;
    const margem = geo.getAttribute('margemAgua') as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!beira || !margem || !pos || pos.count < 2) return LONGE_DA_AGUA;
    // A grade do terreno: (nx+1) × (nz+1) vértices, linha a linha, x crescente.
    const passo = pos.getX(1) - pos.getX(0);
    if (!(passo > 0)) return LONGE_DA_AGUA;
    const lado = Math.round((caixa.max.x - caixa.min.x) / passo) + 1;
    const linhas = Math.round(pos.count / lado);
    const fx = (x - pos.getX(0)) / passo, fz = (z - pos.getZ(0)) / passo;
    const i = Math.min(lado - 2, Math.max(0, Math.floor(fx)));
    const j = Math.min(linhas - 2, Math.max(0, Math.floor(fz)));
    const u = clamp01(fx - i), w = clamp01(fz - j);
    // Triângulos a→d→b e a→s→d (diagonal NW–SE), como na malha.
    const a = j * lado + i, b = a + 1, s = a + lado, d = s + 1;
    const pesos: Array<[number, number]> = u >= w
      ? [[a, 1 - u], [b, u - w], [d, w]]
      : [[a, 1 - w], [s, w - u], [d, u]];
    let be = 0, al = 0, ca = 0;
    for (const [k, p] of pesos) {
      be += beira.getX(k) * p;
      al += margem.getX(k) * p;
      ca += margem.getY(k) * p;
    }
    return { beira: lamaDaBeira(be, al, ca), entra: lamaEntra(be) };
  }
  return LONGE_DA_AGUA;
}

/** Lama no ponto de mundo (0..1): o maior entre o splat e a beira. `mapa`: a janela, para a da chuva só marcar, no gramado, a terra nua (B99); o banhado é lama também no seco. */
export function lamaNoPonto(
  superficie: Superficie | null,
  chunks: readonly ChunkCena[] | undefined,
  x: number,
  z: number,
  mapa?: MapaGerado | null
): number {
  const { beira, entra } = chunks ? lamaDaMalha(chunks, x, z) : LONGE_DA_AGUA;
  if (!superficie) return beira;
  const a = superficie.amostrar(x, z);
  // O banhado chega aqui pela umidade (o piso dele): só os baixos viram casca.
  const i = mapa ? Math.floor(x) - mapa.origem[0] : 0, k = mapa ? Math.floor(z) - mapa.origem[1] : 0;
  let chove = 1;
  if (mapa && a.umidade > 0 && mapa.celulas[k]?.[i] === ',') {
    const peso = (q: number): number => mapa.pesos[indicePesoJanela(i, k, q)];
    chove = lamaNoGramado(1 - banhadoDosMateriais(peso(0), peso(1), peso(3)), terraNua(x, z, mapa.semente));
  }
  return Math.max(cobreLama(a.umidade * entra * chove, a.neve, VOLUME), beira);
}
