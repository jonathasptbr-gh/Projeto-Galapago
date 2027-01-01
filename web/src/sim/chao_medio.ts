/** O CHÃO MÉDIO de uma região: a altitude que conta para quem voa alto sobre ela. Lógica pura. */
import type { Mundo } from './mundo';
import type { Vec2 } from './vec';

/**
 * Até onde o chão entra na média (m), cada vez menos longe do meio: metade do peso está a menos de 9 m. Um barranco ou uma vala somem nela, e
 * uma encosta comprida, não. Cabe na janela, que troca a 24 m da borda.
 */
export const REGIAO_M = 20;
/** De quanto em quanto ela o lê (m). Os pontos são do mundo, e não de quem pergunta: andando, cada um entra e sai aos poucos. */
const MALHA_M = 4;

/** A altitude média (m) do chão, ou da água, em volta de `p`. Contínua: um degrau no chão não dá degrau nela. */
export function chaoMedio(mundo: Mundo, p: Vec2): number {
  const px = mundo.celulaPx, { x: ox, y: oz } = mundo.origem, x = ox + p.x / px, z = oz + p.y / px, r2 = REGIAO_M * REGIAO_M, q = { x: 0, y: 0 };
  let soma = 0, peso = 0;
  for (let i = Math.ceil((x - REGIAO_M) / MALHA_M) * MALHA_M; i < x + REGIAO_M; i += MALHA_M) for (let k = Math.ceil((z - REGIAO_M) / MALHA_M) * MALHA_M; k < z + REGIAO_M; k += MALHA_M) {
    const d = 1 - ((i - x) ** 2 + (k - z) ** 2) / r2;
    if (d <= 0) continue;
    q.x = (i - ox) * px;
    q.y = (k - oz) * px;
    soma += d * d * Math.max(mundo.alturaEm(q), mundo.agua?.lamina(q) ?? -Infinity);
    peso += d * d;
  }
  return soma / peso;
}
