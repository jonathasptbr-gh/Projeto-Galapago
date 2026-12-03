/** Chuva líquida no campo de água da janela. Pura, sem sorteio global.
 * A cada passo molha 1/9 das 24×24 células ao redor do animal. Em nove passos
 * cobre a área inteira: a vazão compensada conserva o volume por área, mas
 * evita percorrer 576 células a cada subpasso (inclusive em tempo seco).
 * A chuva da neve NÃO entra aqui: o clima já separa os dois canais.
 */
import { Agua } from './agua';
import type { Vec2i } from './vec';
import aguaJson from '../data/agua.json';

export const LADO_CHUVA = 24;
export const AMOSTRAS_CHUVA = 64;
export const VAZAO_CHUVA = aguaJson.campo.chuva_vazao; // profundidade por segundo de chuva cheia

/** Devolve o volume efetivamente entregue à terra (mar/rio o absorvem). */
export function chover(
  agua: Agua,
  centro: Vec2i,
  intensidade: number,
  dt: number,
  passo: number,
): number {
  if (!Number.isFinite(intensidade) || intensidade <= 0 || !Number.isFinite(dt) || dt <= 0 || !Number.isInteger(passo)) return 0;
  const lado = LADO_CHUVA;
  const area = lado * lado;
  const volume = Math.min(1, intensidade) * VAZAO_CHUVA * dt * area / AMOSTRAS_CHUVA;
  const x0 = centro.x - lado / 2;
  const z0 = centro.y - lado / 2;
  let aplicado = 0;
  for (let i = 0; i < AMOSTRAS_CHUVA; i++) {
    // 233 é coprimo com 576: uma permutação da área, sem pontos repetidos.
    const celula = (((passo % (area / AMOSTRAS_CHUVA) + area / AMOSTRAS_CHUVA) % (area / AMOSTRAS_CHUVA)) * AMOSTRAS_CHUVA + i) * 233 % area;
    aplicado += agua.adicionarAgua({ x: x0 + celula % lado, y: z0 + Math.floor(celula / lado) }, volume, 0.9);
  }
  return aplicado;
}
