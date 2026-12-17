/**
 * BOCAS DA JANELA (2026-12-17): as bocas dos rios que a correnteza do rastro
 * (`correnteVisualEm`, na fluidez do quadro) lê, calculadas no Worker junto
 * com o estático da janela.
 *
 * A thread principal pedia `bocasDoRelevo` numa caixa de 96 × 96 em volta da
 * célula de `PASSO_BOCAS` do animal, toda vez que ele mudava de célula dentro
 * da água fixa. Perto da borda de uma bacia (`PASSO_BACIA`), a caixa cruza a
 * divisa e pede uma fileira de bacias que a thread principal ainda não tinha
 * (a memória da hidrografia é por thread): ~80 ms num quadro só (Node; 90 ms
 * da fase `luz_agua` no S24, 2,5 s depois de uma troca). Aqui ficam as MESMAS
 * consultas, por célula da janela, com as bocas na mesma ordem; a thread
 * principal só as lê (`bocasDaTabela`) e, fora da tabela, consulta como antes.
 */

import type { BocaRio } from './hidrografia';
import { bocasDoRelevo } from './relevo';

/** Lado da célula das bocas (a chave da memória do rastro). */
export const PASSO_BOCAS = 32;
/** Números de cada boca na tabela (os campos de `BocaRio`, na ordem de `CAMPOS`). */
const CAMPOS = ['x', 'z', 'dx', 'dz', 'meiaLargura', 'declive', 'lagoX', 'lagoZ', 'margem'] as const;
const N_CAMPOS = CAMPOS.length;

export interface BocasJanela {
  semente: number;
  /** Chave (canto, em mundo) da primeira célula. */
  cx0: number;
  cz0: number;
  nx: number;
  nz: number;
  /** Por célula (linha a linha), o índice da primeira boca; `nx·nz + 1` entradas. */
  inicio: Int32Array;
  /** As bocas, `N_CAMPOS` números cada. */
  dados: Float64Array;
}

/** O canto da célula de `PASSO_BOCAS` que contém `v` (mundo). */
export function chaveBocas(v: number): number {
  return Math.floor(v / PASSO_BOCAS) * PASSO_BOCAS;
}

/** As bocas da célula de canto `(cx, cz)`: a caixa de 96 × 96 em volta dela. */
export function bocasDaChave(cx: number, cz: number, semente: number): BocaRio[] {
  return bocasDoRelevo(cx - PASSO_BOCAS, cz - PASSO_BOCAS, cx + 2 * PASSO_BOCAS, cz + 2 * PASSO_BOCAS, semente);
}

/** As bocas de toda célula que um ponto da janela `[ox, ox + largura] × [oz, oz + altura]` pode pedir. */
export function bocasDaJanela(
  origem: readonly [number, number], largura: number, altura: number, semente: number,
): BocasJanela {
  const cx0 = chaveBocas(origem[0]), cz0 = chaveBocas(origem[1]);
  const nx = (chaveBocas(origem[0] + largura) - cx0) / PASSO_BOCAS + 1;
  const nz = (chaveBocas(origem[1] + altura) - cz0) / PASSO_BOCAS + 1;
  const inicio = new Int32Array(nx * nz + 1);
  const listas: BocaRio[][] = [];
  let n = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const l = bocasDaChave(cx0 + i * PASSO_BOCAS, cz0 + j * PASSO_BOCAS, semente);
      inicio[j * nx + i] = n;
      n += l.length;
      listas.push(l);
    }
  }
  inicio[nx * nz] = n;
  const dados = new Float64Array(n * N_CAMPOS);
  let k = 0;
  for (const l of listas) {
    for (const b of l) for (const c of CAMPOS) dados[k++] = b[c];
  }
  return { semente, cx0, cz0, nx, nz, inicio, dados };
}

/**
 * As bocas da célula de canto `(cx, cz)` lidas da tabela (objetos novos, na
 * ordem da consulta); `null` se a tabela não cobre a célula ou a semente.
 */
export function bocasDaTabela(t: BocasJanela, cx: number, cz: number, semente: number): BocaRio[] | null {
  if (t.semente !== semente) return null;
  const i = (cx - t.cx0) / PASSO_BOCAS, j = (cz - t.cz0) / PASSO_BOCAS;
  if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i >= t.nx || j >= t.nz) return null;
  const c = j * t.nx + i;
  const out: BocaRio[] = [];
  for (let b = t.inicio[c]; b < t.inicio[c + 1]; b++) {
    const o = b * N_CAMPOS;
    const d = t.dados;
    out.push({
      x: d[o], z: d[o + 1], dx: d[o + 2], dz: d[o + 3], meiaLargura: d[o + 4],
      declive: d[o + 5], lagoX: d[o + 6], lagoZ: d[o + 7], margem: d[o + 8],
    });
  }
  return out;
}
