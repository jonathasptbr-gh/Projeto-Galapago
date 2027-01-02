/**
 * QUANTO PESA A ÁRVORE CORTADA (docs/guias/forca.md): a madeira verde do tronco dela, pela grossura que tinha no corte, e a copa, que
 * fica na ponta. Os números são de `dados/corte.json`, por espécie. Lógica pura, em metros e quilos.
 */
import corteJson from '../../../dados/corte.json';
import { DEITADA } from './arvore_deitada';
import type { ItemCaida } from './caidas';
import { RECENTE } from './caidos_malha';

interface Madeira { readonly kg_m3: number; readonly copa: number }
const { forma, outra, queimada_kg_m3, madeira } = corteJson.peso as { forma: number; outra: Madeira; queimada_kg_m3: number; madeira: Readonly<Record<string, Madeira>> };
const madeiraDe = (malha: string): Madeira => madeira[/Troncos_([A-Za-z]+)_\d+$/.exec(malha)?.[1].toLowerCase() ?? ''] ?? outra;

/** O peso do tronco e o da copa, e onde, da raiz, fica o meio do da copa (m). `corte`: o raio do tronco no corte (m). */
export function pesoDaCortada({ malha, escala, copaVista }: Pick<ItemCaida, 'malha' | 'escala' | 'copaVista'>, corte: number): { tronco: number; copa: number; meioDaCopa: number } {
  const s = Math.abs(escala[0]) || 1, { kg_m3, copa } = madeiraDe(malha), nua = copaVista === null;
  const tronco = forma * Math.PI * corte * corte * DEITADA.fim * s * (nua ? queimada_kg_m3 : kg_m3);
  return { tronco, copa: nua ? 0 : tronco * copa, meioDaCopa: (copaVista?.[0] ?? RECENTE.centroCopa) * s };
}
