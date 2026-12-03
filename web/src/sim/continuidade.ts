/**
 * CONTINUIDADE NA TROCA DE JANELA (B1, decisão do operador 2026-12-02:
 * "manter só o que continua visível, por enquanto").
 *
 * Quando a janela de 80×80 anda, a `Mundo`, a `Superficie` e o campo de `Agua`
 * da janela nova nascem do mapa (estado inicial). Esta função leva para eles o
 * que aconteceu na janela ANTERIOR só onde as duas se sobrepõem: escavações,
 * neve/umidade/serapilheira/pegada e a água com seu movimento. O que saiu da
 * janela nova se perde — não há histórico nem save guardando o mundo de fora.
 *
 * É chamada no INSTANTE da troca (não no preparo da janela seguinte): o que o
 * animal fez enquanto o preparo esperava também atravessa. Pura: sem DOM e sem
 * `three`; só lê a anterior e escreve na nova (nenhuma referência é mantida).
 */

import type { Agua } from './agua';
import type { Mundo } from './mundo';
import type { Superficie } from './superficie';

export interface EstadoJanela {
  /** Canto da janela em células de mundo (x, z). */
  origem: { x: number; y: number };
  mundo: Mundo;
  superficie: Superficie;
  agua: Agua;
}

export interface Herdado {
  escavadas: number;
  texels: number;
  celulasAgua: number;
}

export function herdarSobreposicao(anterior: EstadoJanela, nova: EstadoJanela): Herdado {
  const dx = nova.origem.x - anterior.origem.x;
  const dz = nova.origem.y - anterior.origem.y;
  return {
    escavadas: nova.mundo.copiarEscavadasDe(anterior.mundo),
    texels: nova.superficie.copiarSobreposicaoDe(anterior.superficie),
    celulasAgua: nova.agua.copiarSobreposicaoDe(anterior.agua, dx, dz),
  };
}
