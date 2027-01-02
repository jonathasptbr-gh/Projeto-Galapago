/** Uma pedra solta e um tronco antigo do peso que se pede, com a forma, o rumo e a ponta sorteados. */
import type { CaidaDoPlano } from '../../src/sim/corte';
import { pesoDaPedra, type PedraDoPlano } from '../../src/sim/pedra_solta';
import type { Rng } from '../../src/sim/rng';
import { pesoDoTronco, varaDe } from '../../src/sim/tronco_levado';

type Lugar = { x: number; z: number; y?: number };
export function pedraDe(r: Rng, kg: number, { x, z, y = 0 }: Lugar): PedraDoPlano {
  const e = r.range(0.2, 0.4);
  let it: PedraDoPlano = { tipo: 'rocha', malha: `Soltas_${r.int(0, 5)}`, x, y: y - 0.02, z, giro: r.range(0, 6.28), escala: [e, e * r.range(0.8, 1.2), e], cor: 1, sombra: true };
  // A miúda e a grande têm malhas de tamanhos diferentes: o peso se procura.
  for (let i = 0; i < 6; i++) { const k = Math.cbrt(kg / pesoDaPedra(it)), [a, b, c] = it.escala; it = { ...it, escala: [a * k, b * k, c * k] }; }
  return it;
}
/** Com o lugar dado numa parte qualquer do comprimento dele, entre as de `parte`. */
export function troncoDe(r: Rng, kg: number, { x, z, y = 0 }: Lugar, parte: readonly [number, number] = [0.4, 0.6]): CaidaDoPlano {
  const it: CaidaDoPlano = { tipo: 'tronco_caido', malha: `Troncos_caidos${['', '_1', '_2', '_3'][r.int(0, 3)]}`, x, y: y - 0.05, z, giro: r.range(0, 6.28), escala: [1, 1, 1], cor: 1 };
  const k = Math.cbrt(kg / pesoDoTronco(it)), novo: CaidaDoPlano = { ...it, escala: [k, k, k] }, v = varaDe(novo), t = r.range(...parte) * v.L;
  return { ...novo, x: x - v.dx * t, z: z - v.dz * t };
}
