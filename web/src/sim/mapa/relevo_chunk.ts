/** Dados de relevo por chunk: alturas com halo, pesos e normais no miolo.
 * Estrutura clonável/transferível. Separada de ChunkMapa (o kernel da regra
 * não paga nada por ela).
 */
import { criarCampoNiveis, alturaEm, inclinacaoEm, indiceNivel, normalDoVertice, type CampoNiveis } from '../niveis';
import { TAMANHO_CHUNK, SEMENTE_MUNDO, materiaisDoBioma } from './campo';
import { pesosHabitat } from './habitat';
import {
  alturaDoPerfil, alturaProcedural, elevacaoRelevo, pesosRelevo, pesosEmBytes,
  RESOLUCAO_RELEVO, NIVEL_MAR_RELEVO, VERSAO_RELEVO, type PerfilRelevo,
} from './relevo';
import { gerarRegiao, type MemoChunks } from './regiao';
import type { MapaGerado } from './janela';
import { aplicarEdicoes, crateras, terraDeCratera, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';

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

export interface OpcoesChunkRelevo {
  /**
   * Campo já pronto que cobre o chunk e o halo (o da janela): as alturas são
   * COPIADAS dele em vez de recalculadas. Mesma treliça global, mesmos valores.
   */
  fonte?: CampoNiveis;
  /** Recorte da regra `(x0−1, z0−1, 18×18)` já gerado (perfil `jogo`). */
  regiao?: MapaGerado;
  /** Memória de chunks da regra, para gerar o recorte sem refazer vizinhos. */
  memo?: MemoChunks;
  /**
   * T6: selos de cratera/aterro. Sem `fonte`, são somados ao campo do chunk;
   * com `fonte` (já editada), só a contagem dela é herdada.
   */
  edicoes?: readonly EdicaoRelevo[];
  /**
   * Lote 11: os pesos finais (`pesos` de um `ChunkRelevo` do mesmo chunk,
   * perfil `jogo`, com as crateras) já calculados — pelo Worker. Usados no lugar
   * de `pesosJogo` + crateras (que leem a hidrografia nas células de água).
   */
  pesos?: Uint8Array;
}

/** Lado do recorte da regra que os pesos do perfil `jogo` leem (chunk + 1 de cada lado). */
export const LADO_REGIAO_PESOS = TAMANHO_CHUNK + 2;

/** O recorte de células da regra que o chunk precisa para os pesos (`jogo`). */
export function regiaoDosPesos(cx: number, cz: number, semente: number, memo?: MemoChunks): MapaGerado {
  return gerarRegiao(
    cx * TAMANHO_CHUNK - 1,
    cz * TAMANHO_CHUNK - 1,
    LADO_REGIAO_PESOS,
    LADO_REGIAO_PESOS,
    semente,
    memo,
  );
}

/**
 * Pesos do perfil `jogo`: os pesos das CÉLULAS da regra, interpolados na
 * treliça de 0,5. O centro da célula (vértice ímpar) recebe o peso dela; a
 * aresta, a média de duas; o canto, a de quatro.
 *
 * O plano 0 (o antigo "areia" da costa, sem uso desde que o mar saiu) é a
 * TERRA: leito de lago e rio e fundo de cratera. A célula de água fixa leva
 * terra com um quarto do bioma que ela teria em seco, então a margem sai
 * terrosa e curta, no mesmo recorte orgânico do resto — não uma faixa de areia
 * clara (pedido do operador, 2026-12-04: a margem que convence é a da poça da
 * cratera).
 */
function pesosJogo(regiao: MapaGerado, r: number, lado: number): Uint8Array {
  const n = regiao.largura * regiao.altura;
  if (regiao.largura !== LADO_REGIAO_PESOS || regiao.altura !== LADO_REGIAO_PESOS) {
    throw new Error('recorte de pesos com tamanho errado');
  }
  // Pesos por célula do recorte (água fixa = terra + um pouco do bioma), 4 planos.
  const celula = new Float32Array(n * 4);
  for (let z = 0; z < regiao.altura; z++) {
    for (let x = 0; x < regiao.largura; x++) {
      const i = z * regiao.largura + x;
      if (regiao.biomas[z][x] === 'oceano') {
        const seco = materiaisDoBioma(pesosHabitat(regiao.origem[0] + x, regiao.origem[1] + z, undefined, undefined, undefined, undefined, undefined, regiao.semente));
        const somaSeco = seco[0] + seco[1] + seco[2] + seco[3];
        for (let k = 0; k < 4; k++) {
          celula[i * 4 + k] = (k === 0 ? 0.75 : 0) + (somaSeco > 0 ? 0.25 * seco[k] / somaSeco : k === 3 ? 0.25 : 0);
        }
        continue;
      }
      let soma = 0;
      for (let k = 0; k < 4; k++) soma += regiao.pesos[k * n + i];
      for (let k = 0; k < 4; k++) celula[i * 4 + k] = soma > 0 ? regiao.pesos[k * n + i] / soma : k === 3 ? 1 : 0;
    }
  }
  const out = new Uint8Array(lado * lado * 4);
  const p = [0, 0, 0, 0];
  for (let iz = 0; iz < lado; iz++) {
    // coordenada no espaço de células do recorte: o centro da célula k do chunk
    // (vértice 2k+1) é a célula k+1 do recorte.
    const u = iz / r - 0.5 + 1;
    const z0 = Math.floor(u), fz = u - z0;
    for (let ix = 0; ix < lado; ix++) {
      const v = ix / r - 0.5 + 1;
      const x0 = Math.floor(v), fx = v - x0;
      const x1 = Math.min(regiao.largura - 1, x0 + 1), z1 = Math.min(regiao.altura - 1, z0 + 1);
      const a = (z0 * regiao.largura + x0) * 4, b = (z0 * regiao.largura + x1) * 4;
      const c = (z1 * regiao.largura + x0) * 4, d = (z1 * regiao.largura + x1) * 4;
      for (let k = 0; k < 4; k++) {
        p[k] = (celula[a + k] * (1 - fx) + celula[b + k] * fx) * (1 - fz) +
          (celula[c + k] * (1 - fx) + celula[d + k] * fx) * fz;
      }
      out.set(pesosEmBytes(p), (iz * lado + ix) * 4);
    }
  }
  return out;
}

export function gerarChunkRelevo(
  cx: number,
  cz: number,
  semente = SEMENTE_MUNDO,
  perfil: PerfilRelevo = 'referencia',
  opcoes: OpcoesChunkRelevo = {},
): ChunkRelevo {
  if (![cx, cz, semente].every(Number.isInteger)) throw new Error('chunk/semente precisam ser inteiros');
  const r = RESOLUCAO_RELEVO, n = TAMANHO_CHUNK * r, lado = n + 1;
  const ox = cx * TAMANHO_CHUNK, oz = cz * TAMANHO_CHUNK;
  const jogo = perfil === 'jogo';
  let pesos: Uint8Array = new Uint8Array(lado * lado * 4);
  const fonte = opcoes.fonte;
  let campo: CampoNiveis;
  if (fonte) {
    if (fonte.resolucao !== r) throw new Error('fonte com outra resolução');
    const fx = (ox - fonte.origem[0]) * r, fz = (oz - fonte.origem[1]) * r;
    const nfx = fonte.largura * r, nfz = fonte.altura * r;
    if (fx < 0 || fz < 0 || fx + n > nfx || fz + n > nfz) throw new Error('fonte não cobre o chunk');
    campo = criarCampoNiveis([ox, oz], TAMANHO_CHUNK, TAMANHO_CHUNK, r, () => 0);
    for (let z = -1; z <= n + 1; z++) {
      for (let x = -1; x <= n + 1; x++) {
        campo.base[indiceNivel(campo, x, z)] = fonte.base[indiceNivel(fonte, fx + x, fz + z)];
      }
    }
    const feitas = (fonte as CampoEditavel).edicoes;
    if (feitas !== undefined) (campo as CampoEditavel).edicoes = feitas;
    // B14: os selos da janela, para a altura fora do campo (`chaoDoChunk`).
    const selos = (fonte as CampoEditavel).selos;
    if (selos !== undefined) (campo as CampoEditavel).selos = selos;
  } else {
    campo = criarCampoNiveis([ox, oz], TAMANHO_CHUNK, TAMANHO_CHUNK, r, (x, z) => {
      if (jogo) return alturaProcedural(x, z, semente, 'jogo');
      const h = elevacaoRelevo(x, z, semente, perfil);
      const ix = (x - ox) * r, iz = (z - oz) * r;
      if (ix >= 0 && iz >= 0 && ix <= n && iz <= n) {
        pesos.set(pesosEmBytes(pesosRelevo(x, z, h, semente)), (iz * lado + ix) * 4);
      }
      return alturaDoPerfil(h, perfil);
    });
    if (jogo && opcoes.edicoes?.length) aplicarEdicoes(campo, opcoes.edicoes);
  }
  if (jogo && opcoes.pesos) {
    if (opcoes.pesos.length !== lado * lado * 4) throw new Error('pesos do chunk com tamanho errado');
    pesos = opcoes.pesos;
  } else if (jogo) {
    pesos = pesosJogo(opcoes.regiao ?? regiaoDosPesos(cx, cz, semente, opcoes.memo), r, lado);
    // Fundo de cratera: terra revolvida, sem a cor do bioma.
    const crs = fonte ? (fonte as CampoEditavel).crateras ?? [] : crateras(opcoes.edicoes ?? []);
    if (crs.length) {
      const p = [0, 0, 0, 0];
      for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) {
        const t = terraDeCratera(crs, ox + ix / r, oz + iz / r);
        if (t <= 0) continue;
        const k = (iz * lado + ix) * 4;
        for (let c = 0; c < 4; c++) p[c] = (pesos[k + c] / 255) * (1 - t) + (c === 0 ? t : 0);
        pesos.set(pesosEmBytes(p), k);
      }
    }
  } else if (fonte) {
    for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) {
      const x = ox + ix / r, z = oz + iz / r;
      pesos.set(pesosEmBytes(pesosRelevo(x, z, elevacaoRelevo(x, z, semente, perfil), semente)), (iz * lado + ix) * 4);
    }
  }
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
