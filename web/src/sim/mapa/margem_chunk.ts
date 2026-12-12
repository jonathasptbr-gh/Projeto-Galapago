/**
 * RELEVO E MARGEM D'ÁGUA DE UM CHUNK — a parte pura da montagem do terreno.
 *
 * Vive aqui (sem `three`) para o Worker da pré-construção calcular o mesmo que
 * a thread principal: `relevoDoChunkNaJanela` é a chamada que a cena faz para
 * o relevo do chunk, e `margemDoCampo` é a distância com sinal à margem da água
 * fixa nos vértices (a conta pesada: um `aguaComBordaEm` por vértice do halo e
 * o campo de distância). Mesmas funções nos dois lados: o resultado é byte a
 * byte o mesmo.
 */

import { aguaComBordaEm, aguaPodeTocarArea } from './relevo';
import { alturaChao } from './altura_jogo';
import { MARGEM_MAX, distanciaMargem, haloMargem } from '../agua_margem';
import { TAMANHO_CHUNK } from './campo';
import { gerarRegiao, type MemoChunks } from './regiao';
import { gerarChunkRelevo, LADO_REGIAO_PESOS, type ChunkRelevo } from './relevo_chunk';
import type { MapaGerado } from './janela';
import type { EdicaoRelevo } from './edicao_relevo';

/**
 * Região de pesos (1 célula de margem) e relevo do chunk `(cx, cz)` dentro da
 * janela `mapa`: as alturas vêm do campo da janela quando ele cobre o chunk
 * (já editado); senão o chunk avulso soma os selos `edicoes`.
 */
export function relevoDoChunkNaJanela(
  cx: number,
  cz: number,
  mapa: MapaGerado,
  memo: MemoChunks,
  edicoes: readonly EdicaoRelevo[],
): { regiao: MapaGerado; relevo: ChunkRelevo } {
  const x0 = cx * TAMANHO_CHUNK;
  const z0 = cz * TAMANHO_CHUNK;
  const regiao = gerarRegiao(x0 - 1, z0 - 1, LADO_REGIAO_PESOS, LADO_REGIAO_PESOS, mapa.semente, memo);
  const fonte = mapa.relevo;
  const cobre =
    fonte &&
    x0 >= fonte.origem[0] &&
    z0 >= fonte.origem[1] &&
    x0 + TAMANHO_CHUNK <= fonte.origem[0] + fonte.largura &&
    z0 + TAMANHO_CHUNK <= fonte.origem[1] + fonte.altura;
  const relevo = gerarChunkRelevo(cx, cz, mapa.semente, 'jogo', {
    fonte: cobre ? fonte : undefined,
    regiao,
    // T6: o campo da janela já vem editado; o chunk avulso soma os selos.
    edicoes: cobre ? undefined : edicoes,
  });
  return { regiao, relevo };
}

/**
 * Distância com sinal à margem da água fixa (`sim/agua_margem`) nos vértices
 * do chunk (`(nx+1) × (nz+1)`), ou `null` sem água por perto. Calculada com
 * halo, então os dois lados da divisa concordam.
 */
export function margemDoCampo(c: ChunkRelevo): Float32Array | null {
  const r = c.campo.resolucao;
  const passo = 1 / r;
  const h = haloMargem(passo);
  const nx = c.campo.largura * r, nz = c.campo.altura * r;
  const [ox, oz] = c.campo.origem;
  if (!aguaPodeTocarArea(ox - h * passo, oz - h * passo, c.campo.largura + 2 * h * passo,
    c.campo.altura + 2 * h * passo, c.semente)) return null;
  const ladoH = nx + 1 + 2 * h, linhasH = nz + 1 + 2 * h;
  const nivel = new Float32Array(ladoH * linhasH).fill(Number.NaN);
  const chao = new Float32Array(ladoH * linhasH);
  const borda = new Float32Array(ladoH * linhasH);
  let algum = false;
  for (let z = 0; z < linhasH; z++) for (let x = 0; x < ladoH; x++) {
    // Coordenada exata da treliça global (mesma conta da lâmina).
    const wx = (ox * r + x - h) / r, wz = (oz * r + z - h) / r;
    const i = z * ladoH + x;
    chao[i] = alturaChao(c.campo, wx, wz, c.semente);
    const { agua: a, borda: b } = aguaComBordaEm(wx, wz, c.semente);
    borda[i] = b;
    if (a) { nivel[i] = a.nivel; algum = true; }
  }
  if (!algum) return null;
  // A5c: o contorno analítico põe a linha d'água entre os vértices onde o
  // chão segue abaixo do nível (sem ele, a margem andava em escada).
  const d = distanciaMargem(nivel, chao, ladoH, linhasH, passo, MARGEM_MAX, borda);
  const res = new Float32Array((nx + 1) * (nz + 1));
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    res[z * (nx + 1) + x] = d[(z + h) * ladoH + x + h];
  }
  return res;
}
