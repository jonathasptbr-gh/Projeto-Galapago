import { gerarJanela, type MapaGerado } from '../../src/sim/mapa/janela';
import { gerarVegetacao, type VegetacaoMapa } from '../../src/sim/mapa/vegetacao';

/** As janelas `[semente, x, z]` em que os testes da flora provam a regra, e a vegetação delas. */

export type JanelaDeTeste = readonly [semente: number, x: number, z: number];

export const JANELAS_3_SEMENTES: readonly JanelaDeTeste[] = [[42, 96, 144], [42, 0, 0], [7, 48, 48], [1234, -64, 32]];
export const JANELAS_4_SEMENTES: readonly JanelaDeTeste[] = [[42, 96, 144], [7, 48, 48], [1234, -64, 32], [99, 160, -96]];

const guardadas = new Map<string, { mapa: MapaGerado; veg: VegetacaoMapa }>();
/** A janela e a vegetação dela, guardadas: só para ler. `densidade`: a das árvores (1 é a da regra pura). */
export function janelaComVegetacao(s: number, x: number, z: number, densidade = 1): { mapa: MapaGerado; veg: VegetacaoMapa } {
  const k = `${s},${x},${z},${densidade}`;
  if (!guardadas.has(k)) {
    const mapa = gerarJanela(x, z, s);
    guardadas.set(k, { mapa, veg: gerarVegetacao(mapa, s, { densidade }) });
  }
  return guardadas.get(k)!;
}
