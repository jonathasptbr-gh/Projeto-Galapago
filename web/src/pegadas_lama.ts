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
 * E o fundo da água ali (`fundoNoPonto`), pela mesma malha, para quem pisa nele.
 *
 * O ponto só é consultado quando uma pata toca o chão (~4 vezes por passada).
 */

import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import type { ChunkCena } from './montagem_chunk';
import { LEITO_ENTRA } from './relevo_view';
import { MARGEM_MAX } from './sim/agua_margem';
import { SEM_FUNDO, type FundoDaAgua } from './sim/cor_do_chao';
import { banhadoDosMateriais } from './sim/mapa/campo';
import { indicePesoJanela, type MapaGerado } from './sim/mapa/janela';
import { terraNua } from './sim/mapa/terra_nua';
import { lamaDaBeira, lamaEntra, lamaNoGramado } from './sim/pegadas';
import { cobreLama } from './sim/relevo';
import { clamp01, smoothstep } from './sim/rng';
import type { Superficie } from './sim/superficie';

export const VOLUME = (superficieJson as { visual?: { volume?: unknown } }).visual?.volume ?? {};

type Canal = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
/** A malha do chunk que contém (x, z) e os três vértices em volta, com o peso de cada um; `null` sem malha ali. */
function naMalha(chunks: readonly ChunkCena[], x: number, z: number): { geo: THREE.BufferGeometry; pesos: readonly (readonly [number, number])[] } | null {
  for (const c of chunks) {
    const geo = c.relevo?.mesh.geometry as THREE.BufferGeometry | undefined;
    const caixa = geo?.boundingBox;
    if (!geo || !caixa || x < caixa.min.x || x > caixa.max.x || z < caixa.min.z || z > caixa.max.z) continue;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos || pos.count < 2) return null;
    // A grade do terreno: (nx+1) × (nz+1) vértices, linha a linha, x crescente.
    const passo = pos.getX(1) - pos.getX(0);
    if (!(passo > 0)) return null;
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
    return { geo, pesos };
  }
  return null;
}
/** O canal `n` do atributo ali; 0 sem ele, como no WebGL. */
function canal({ geo, pesos }: NonNullable<ReturnType<typeof naMalha>>, nome: string, n = 0): number {
  const a = geo.getAttribute(nome) as Canal | undefined;
  return a ? pesos.reduce((s, [k, p]) => s + a.getComponent(k, n) * p, 0) : 0;
}

/** A lama da beira e quanto a do splat ainda aparece (`lamaEntra`). */
function lamaDaMalha(chunks: readonly ChunkCena[], x: number, z: number): { beira: number; entra: number } {
  const em = naMalha(chunks, x, z), be = em ? canal(em, 'beiraAgua') : 0;
  return em ? { beira: lamaDaBeira(be, canal(em, 'margemAgua'), canal(em, 'margemAgua', 1)), entra: lamaEntra(be) } : { beira: 0, entra: 1 };
}

/** O fundo da água que o chão desenha em (x, z): os canais que o shader dele lê, sem o ruído da borda. Em terra, `quanto` é 0. */
export function fundoNoPonto(chunks: readonly ChunkCena[] | undefined, x: number, z: number): FundoDaAgua {
  const em = chunks ? naMalha(chunks, x, z) : null, be = em ? canal(em, 'beiraAgua') : 0;
  if (!em || be < 0.001) return SEM_FUNDO;
  return {
    quanto: smoothstep(LEITO_ENTRA[0], LEITO_ENTRA[1], (be - 1) * MARGEM_MAX), lama: canal(em, 'margemVarzea'), laje: smoothstep(0.15, 0.6, canal(em, 'margemLaje')),
    folhas: canal(em, 'fundoLago'), plantas: canal(em, 'fundoLago', 1), pedra: canal(em, 'fundoLago', 2), areia: canal(em, 'fundoLago', 3),
  };
}

/** Lama no ponto de mundo (0..1): o maior entre o splat e a beira. `mapa`: a janela, para a da chuva só marcar, no gramado, a terra nua (B99); o banhado é lama também no seco. */
export function lamaNoPonto(
  superficie: Superficie | null,
  chunks: readonly ChunkCena[] | undefined,
  x: number,
  z: number,
  mapa?: MapaGerado | null
): number {
  const { beira, entra } = lamaDaMalha(chunks ?? [], x, z);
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
