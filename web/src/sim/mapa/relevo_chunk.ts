/** Dados T1, separados de ChunkMapa para custo ZERO no caminho do jogo.
 * Estrutura clonável/transferível: alturas com halo, pesos e normais no miolo.
 */
import { criarCampoNiveis, alturaEm, inclinacaoEm, normalDoVertice, type CampoNiveis } from '../niveis';
import { TAMANHO_CHUNK, SEMENTE_MUNDO } from './campo';
import {
  alturaDoPerfil, elevacaoRelevo, pesosRelevo, pesosEmBytes,
  RESOLUCAO_RELEVO, NIVEL_MAR_RELEVO, VERSAO_RELEVO, type PerfilRelevo,
} from './relevo';

export interface ChunkRelevo {
  cx: number;
  cz: number;
  semente: number;
  perfil: PerfilRelevo;
  versao: number;
  campo: CampoNiveis;
  pesos: Uint8Array; // RGBA intercalado, 33×33; soma de cada vértice = 255
  normais: Float32Array; // xyz intercalado, mesmos vértices; halo evita emenda de luz
}

export function gerarChunkRelevo(cx: number, cz: number, semente = SEMENTE_MUNDO, perfil: PerfilRelevo = 'referencia'): ChunkRelevo {
  if (![cx, cz, semente].every(Number.isInteger)) throw new Error('chunk/semente precisam ser inteiros');
  const r = RESOLUCAO_RELEVO, n = TAMANHO_CHUNK * r, lado = n + 1;
  const pesos = new Uint8Array(lado * lado * 4);
  const ox = cx * TAMANHO_CHUNK, oz = cz * TAMANHO_CHUNK;
  const campo = criarCampoNiveis([ox, oz], TAMANHO_CHUNK, TAMANHO_CHUNK, r, (x, z) => {
    const h = elevacaoRelevo(x, z, semente);
    const ix = (x - ox) * r, iz = (z - oz) * r;
    if (ix >= 0 && iz >= 0 && ix <= n && iz <= n) {
      pesos.set(pesosEmBytes(pesosRelevo(x, z, h, semente)), (iz * lado + ix) * 4);
    }
    return alturaDoPerfil(h, perfil);
  });
  const normais = new Float32Array(lado * lado * 3);
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
    const normal = normalDoVertice(campo, x, z);
    normais.set([normal.x, normal.y, normal.z], (z * lado + x) * 3);
  }
  return { cx, cz, semente, perfil, versao: VERSAO_RELEVO, campo, pesos, normais };
}

export function buffersRelevo(chunks: readonly ChunkRelevo[]): ArrayBuffer[] {
  return chunks.flatMap((c) => [c.campo.base.buffer, c.pesos.buffer, c.normais.buffer] as ArrayBuffer[]);
}

export interface EstatisticasRelevo {
  amostras: number;
  terra: number;
  min: number;
  max: number;
  /** Faixas absolutas: <mar, mar..1, 1..2, 2..5, 5..8, 8..12, >=12 u. */
  alturas: number[];
  /** Só terra: <5, 5..15, 15..35, 35..45, >=45 graus. */
  inclinacoes: number[];
}

/** Um ponto no interior de CADA triângulo: sem duplicar bordas entre chunks.
 * Histograma de área, não de vértices; máximo/mínimo também incluem vértices.
 */
export function medirRelevo(chunks: readonly ChunkRelevo[]): EstatisticasRelevo {
  if (!chunks.length) throw new Error('medição sem chunks');
  const out: EstatisticasRelevo = { amostras: 0, terra: 0, min: Infinity, max: -Infinity, alturas: Array(7).fill(0), inclinacoes: Array(5).fill(0) };
  const faixa = (v: number, limites: number[]): number => {
    const i = limites.findIndex((limite) => v < limite);
    return i < 0 ? limites.length : i;
  };
  for (const { campo: c } of chunks) {
    const r = c.resolucao, n = c.largura * r;
    for (let z = 0; z <= c.altura * r; z++) for (let x = 0; x <= n; x++) {
      const h = c.base[(z + 1) * (n + 3) + x + 1];
      out.min = Math.min(out.min, h); out.max = Math.max(out.max, h);
    }
    for (let z = 0; z < c.altura * r; z++) for (let x = 0; x < n; x++) {
      for (const [fx, fz] of [[2 / 3, 1 / 3], [1 / 3, 2 / 3]]) {
        const wx = c.origem[0] + (x + fx) / r, wz = c.origem[1] + (z + fz) / r;
        const h = alturaEm(c, wx, wz);
        out.amostras++;
        out.alturas[faixa(h, [NIVEL_MAR_RELEVO, 1, 2, 5, 8, 12])]++;
        if (h >= NIVEL_MAR_RELEVO) {
          out.terra++;
          out.inclinacoes[faixa(inclinacaoEm(c, wx, wz), [5, 15, 35, 45])]++;
        }
      }
    }
  }
  return out;
}
