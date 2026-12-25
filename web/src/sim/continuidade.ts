/**
 * CONTINUIDADE NA TROCA DE JANELA (B1, decisão do operador 2026-12-02:
 * "manter só o que continua visível, por enquanto").
 *
 * Quando a janela de 80×80 anda, a `Mundo`, a `Superficie` e o campo de `Agua`
 * da janela nova nascem do mapa (estado inicial). Esta função leva para as duas
 * últimas (a `Mundo` não guarda edição a herdar) o
 * que aconteceu na janela ANTERIOR só onde as duas se sobrepõem:
 * neve/umidade/serapilheira/pegada e a água com seu movimento. O que saiu da
 * janela nova se perde — não há histórico nem save guardando o mundo de fora.
 * Exceção (A7c): a faixa nova recebe a película de chuva e a umidade TÍPICAS
 * da anterior (medianas), porque a chuva molha a janela inteira.
 *
 * É chamada no INSTANTE da troca (não no preparo da janela seguinte): o que o
 * animal fez enquanto o preparo esperava também atravessa. Pura: sem DOM e sem
 * `three`; põe o chão da anterior em dia (`Superficie`), lê o resto e escreve na nova (nenhuma referência é mantida).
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
  texels: number;
  celulasAgua: number;
}

/** A superfície e a água da anterior passam para a nova onde as duas se sobrepõem. */
export function herdarSobreposicao(anterior: EstadoJanela, nova: EstadoJanela): Herdado {
  const dx = nova.origem.x - anterior.origem.x;
  const dz = nova.origem.y - anterior.origem.y;
  const herdado = {
    texels: nova.superficie.copiarSobreposicaoDe(anterior.superficie),
    celulasAgua: nova.agua.copiarSobreposicaoDe(anterior.agua, dx, dz),
  };
  // A7c: a chuva cai na janela inteira, então a faixa NOVA (fora da
  // sobreposição) não nasce seca: recebe a película e a umidade típicas (medianas) da
  // anterior (água de grade e chão molhado do splat).
  nova.agua.preencherFaixaNova(anterior.agua, dx, dz);
  nova.superficie.preencherUmidadeFora(anterior.superficie);
  return herdado;
}

/** A janela que saiu e a que entrou (m, mundo; o lado é o mesmo). */
export interface TrocaDeJanela { antes: readonly [number, number]; agora: readonly [number, number]; largura: number; altura: number }

/**
 * DS20: o que se leu em `(x, z)`, com o entorno até `folga`, vale depois da
 * troca? Vale dentro das duas janelas (o mesmo chão e as mesmas árvores) e fora
 * das duas (a mesma conta, sem janela); quem entrou numa ou saiu da outra relê.
 */
export function leituraContinua(t: TrocaDeJanela, x: number, z: number, folga: number): boolean {
  /** 1 dentro com a folga, -1 fora com ela, 0 na beira. */
  const lado = ([ox, oz]: readonly [number, number]): number => {
    const d = Math.min(x - ox, z - oz, ox + t.largura - x, oz + t.altura - z);
    return d >= folga ? 1 : d <= -folga ? -1 : 0;
  };
  const a = lado(t.antes);
  return a !== 0 && a === lado(t.agora);
}
