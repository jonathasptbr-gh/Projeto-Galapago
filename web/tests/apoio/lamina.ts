/** B60: a lâmina no ar das lagoas de baixada, medida ponto a ponto. */
import type { Passagem } from '../../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural } from '../../src/sim/mapa/relevo';

/** O maior tanto (u) que a água fica acima do vizinho, onde, e quantos pontos têm água. */
export interface Lamina { alto: number; x: number; z: number; molhados: number }

/** Passo (u) da varredura: o da malha do relevo. */
const PASSO = 0.5;

/** A lâmina no ar em volta da lagoa da baixada `pa`: a água contra o vizinho seco ou a água vizinha. */
export function laminaDaBaixada(pa: Passagem, semente: number): Lamina {
  const pior: Lamina = { alto: 0, x: 0, z: 0, molhados: 0 };
  const [x0, z0, x1, z1] = pa.caixa.map(Math.round);
  const n = (x1 - x0) / PASSO + 1;
  let antes: Array<[number, number]> = [];
  for (let z = z0; z <= z1; z += PASSO) {
    const linha: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + i * PASSO;
      const { agua } = aguaComBordaEm(x, z, semente);
      const aqui: [number, number] = [alturaProcedural(x, z, semente), agua ? agua.nivel : Number.NaN];
      if (agua) pior.molhados++;
      for (const v of [linha[i - 1], antes[i]]) {
        if (!v || (Number.isNaN(v[1]) && Number.isNaN(aqui[1]))) continue;
        const alto = Number.isNaN(v[1]) ? aqui[1] - v[0] : Number.isNaN(aqui[1]) ? v[1] - aqui[0] : Math.abs(v[1] - aqui[1]);
        if (alto > pior.alto) Object.assign(pior, { alto, x, z });
      }
      linha.push(aqui);
    }
    antes = linha;
  }
  return pior;
}
