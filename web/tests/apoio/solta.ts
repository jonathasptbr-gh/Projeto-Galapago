/** Uma pedra solta, um tronco antigo e uma árvore cortada do peso que se pede, com a forma, o rumo e a ponta sorteados. */
import type { FloraAsset } from '../../src/flora_detalhada';
import { itensDeitados, troncoCortado, type CaidaDoPlano, type Queda } from '../../src/sim/corte';
import { copaCaidaDoTronco, medidaCortada } from '../../src/sim/flora_plano';
import { pesoDaPedra, type PedraDoPlano } from '../../src/sim/pedra_solta';
import type { Rng } from '../../src/sim/rng';
import { pesoDoTronco, varaDe } from '../../src/sim/tronco_levado';
import type { ForaDoLugar } from '../../src/sistemas/tipos';

type Lugar = { x: number; z: number; y?: number };
export function pedraDe(r: Rng, kg: number, { x, z, y = 0 }: Lugar): PedraDoPlano {
  const e = r.range(0.2, 0.4);
  let it: PedraDoPlano = { tipo: 'rocha', malha: `Soltas_${r.int(0, 5)}`, x, y: y - 0.02, z, giro: r.range(0, 6.28), escala: [e, e * r.range(0.8, 1.2), e], cor: 1, sombra: true };
  // A miúda e a grande têm malhas de tamanhos diferentes: o peso se procura.
  for (let i = 0; i < 6; i++) { const k = Math.cbrt(kg / pesoDaPedra(it)), [a, b, c] = it.escala; it = { ...it, escala: [a * k, b * k, c * k] }; }
  return it;
}
/** A árvore cortada, com a copa e de `comprimento` m de tronco, deitada sobre o toco. */
export function cortadaDe(r: Rng, asset: FloraAsset, kg: number, { x, z, y = 0 }: Lugar, { parte = [0.4, 0.6], comprimento = r.range(2.5, 5), tronco = ['Troncos_Carvalho_1', 'Troncos_Macieira_0', 'Troncos_Betula_0'][r.int(0, 2)], rumo = r.range(0, 6.28) }: { parte?: readonly [number, number]; comprimento?: number; tronco?: string; rumo?: number } = {}): ForaDoLugar {
  const desenho = { tronco, giro: r.range(0, 6.28), cor: 0xffffff, copa: medidaCortada(asset, tronco)?.k ?? 1 };
  const em = (raio: number, x0: number, z0: number): { queda: Queda; de: CaidaDoPlano } => { const queda: Queda = { x: x0, z: z0, raio, escala: comprimento / 5.4, rumo, desce: 0, y }; return { queda, de: troncoCortado(queda, tronco, copaCaidaDoTronco(asset, tronco) ?? undefined) }; };
  const raio = 0.1 * Math.sqrt(kg / pesoDoTronco(em(0.1, 0, 0).de)), t = r.range(...parte) * varaDe(em(raio, 0, 0).de).L, { queda, de } = em(raio, x - Math.cos(rumo) * t, z - Math.sin(rumo) * t), itens = itensDeitados(queda, desenho);
  return { de: { ...de, cor: desenho.cor, peca: itens[0].malha }, itens, onde: { lugar: { x: de.x, y, z: de.z, giro: de.giro, sobe: 0 } } };
}
/** Com o lugar dado numa parte qualquer do comprimento dele, entre as de `parte`. */
export function troncoDe(r: Rng, kg: number, { x, z, y = 0 }: Lugar, parte: readonly [number, number] = [0.4, 0.6]): CaidaDoPlano {
  const it: CaidaDoPlano = { tipo: 'tronco_caido', malha: `Troncos_caidos${['', '_1', '_2', '_3'][r.int(0, 3)]}`, x, y: y - 0.05, z, giro: r.range(0, 6.28), escala: [1, 1, 1], cor: 1 };
  const k = Math.cbrt(kg / pesoDoTronco(it)), novo: CaidaDoPlano = { ...it, escala: [k, k, k] }, v = varaDe(novo), t = r.range(...parte) * v.L;
  return { ...novo, x: x - v.dx * t, z: z - v.dz * t };
}
