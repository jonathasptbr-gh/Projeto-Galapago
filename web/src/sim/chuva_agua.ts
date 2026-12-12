/** Chuva líquida no campo de água da janela. Pura, sem sorteio global.
 * A7c (operador, 2026-12-12): chove na JANELA INTEIRA, não só em volta do
 * animal (antes eram 24×24 células; ao andar para longe na chuva, o chão de lá
 * estava seco). A cada passo molha 1/`CICLO_CHUVA` das células — as de índice
 * `i ≡ passo (mod CICLO_CHUVA)` —, então em `CICLO_CHUVA` passos cobre a grade
 * toda, um pulso por célula a cada 0,3 s, como antes. A vazão compensada
 * conserva o volume por área sem percorrer a grade inteira a cada subpasso.
 * A chuva da neve NÃO entra aqui: o clima já separa os dois canais.
 */
import type { Agua } from './agua';
import aguaJson from '../data/agua.json';

/** Passos por ciclo: cada célula recebe um pulso a cada `CICLO_CHUVA` passos. */
export const CICLO_CHUVA = 9;
export const VAZAO_CHUVA = aguaJson.campo.chuva_vazao; // profundidade por segundo de chuva cheia

/** Profundidade de um pulso (a chuva de `CICLO_CHUVA` passos de uma vez). */
export function pulsoChuva(intensidade: number, dt: number): number {
  if (!Number.isFinite(intensidade) || intensidade <= 0 || !Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(1, intensidade) * VAZAO_CHUVA * dt * CICLO_CHUVA;
}

/** Devolve o volume efetivamente entregue à terra (mar/rio o absorvem). */
export function chover(agua: Agua, intensidade: number, dt: number, passo: number): number {
  const pulso = pulsoChuva(intensidade, dt);
  if (pulso <= 0 || !Number.isInteger(passo)) return 0;
  const fase = ((passo % CICLO_CHUVA) + CICLO_CHUVA) % CICLO_CHUVA;
  return agua.chuvaEmFaixa(fase, CICLO_CHUVA, pulso);
}
