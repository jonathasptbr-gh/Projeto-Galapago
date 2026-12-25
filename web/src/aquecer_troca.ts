/**
 * L7 (item 4): a primeira troca de janela da sessão levava 14–17 ms de rebase
 * e 11–15 ms de herança no aparelho; as seguintes, 1–3 ms. É código frio: a
 * herança (`herdarSobreposicao`) e a do fogo varrem as grades 80×80 pela
 * primeira vez no quadro da troca. Aqui elas rodam no boot, atrás da tela de
 * carregamento, sobre CÓPIAS descartáveis (Mundo, Superfície, Água e fogo
 * feitos de novo, com o canto deslocado): o estado do jogo só é lido.
 */

import type { EstaticoJanela } from './sim/mapa/estatico_janela';
import type { MapaGerado } from './sim/mapa/janela';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import type { Mundo } from './sim/mundo';
import type { Superficie } from './sim/superficie';
import type { Agua } from './sim/agua';
import type { Fogo } from './sim/fogo';
import { herdarSobreposicao, type EstadoJanela } from './sim/continuidade';
import { TAMANHO_CHUNK } from './sim/mapa/campo';

/**
 * O estático que o Worker mandou, valendo para a cópia deslocada: a troca de
 * verdade também recebe o dela pronto, e só este caminho precisa ficar quente.
 */
export function estaticoNoCanto(e: EstaticoJanela | undefined, origem: readonly [number, number]): EstaticoJanela | undefined {
  if (!e?.superficie) return e;
  const chave = JSON.parse(e.superficie.chave) as unknown[];
  chave.splice(1, 2, origem[0], origem[1]);
  return { ...e, superficie: { ...e.superficie, chave: JSON.stringify(chave) } };
}

export interface ConstrutoresAquecer {
  mundo(mapa: MapaGerado, vegetacao: VegetacaoMapa): Mundo;
  superficie(mapa: MapaGerado, vegetacao: VegetacaoMapa): Superficie;
  agua(mapa: MapaGerado): Agua;
  fogo(mapa: MapaGerado, vegetacao: VegetacaoMapa): Fogo;
}

/** Os deslocamentos de uma troca (leste, sul, oeste com norte): os ramos da herança. */
const DESLOCAMENTOS: ReadonlyArray<readonly [number, number]> = [
  [TAMANHO_CHUNK, 0],
  [0, TAMANHO_CHUNK],
  [-TAMANHO_CHUNK, -TAMANHO_CHUNK],
];

/**
 * Roda a herança da troca (e a do fogo) da janela `atual` para cópias dela
 * deslocadas, uma vez por direção. Devolve os ms gastos. `atual` e `fogo` só
 * são lidos: no boot o chão vivo ainda não deve passo nenhum (`quitar`).
 */
export function aquecerTroca(
  atual: EstadoJanela,
  fogo: Fogo | null,
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  construir: ConstrutoresAquecer,
): number {
  const t0 = performance.now();
  // Descartáveis, reaproveitados entre as direções (a herança só escreve neles).
  const mundo = construir.mundo(mapa, vegetacao);
  const agua = construir.agua(mapa);
  for (const [dx, dz] of DESLOCAMENTOS) {
    // A mesma janela com o canto deslocado: as grades têm o mesmo tamanho e a
    // herança copia a sobreposição e preenche a faixa nova, como na troca.
    // A Superfície e o fogo guardam o canto (o mapa deslocado só muda o
    // canto deles); a `Mundo` e a Água leem o relevo pelo mundo e ficam no
    // mapa de verdade (a Água recebe o deslocamento da origem do estado).
    const deslocado: MapaGerado = { ...mapa, origem: [mapa.origem[0] + dx, mapa.origem[1] + dz] };
    const nova: EstadoJanela = {
      origem: { x: atual.origem.x + dx, y: atual.origem.y + dz },
      mundo,
      superficie: construir.superficie(deslocado, vegetacao),
      agua,
    };
    herdarSobreposicao(atual, nova);
    if (fogo) construir.fogo(deslocado, vegetacao).copiarSobreposicaoDe(fogo, dx, dz);
  }
  return performance.now() - t0;
}
