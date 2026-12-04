/**
 * Semente e origem vindas da URL (F4) — a mesma ilha/mundo por link.
 *
 * `?semente=42&x=-80&z=-64` (ou `?seed=42`). Fora do formato, cai na semente
 * padrão; a origem inválida vira `null` e a página decide onde abrir.
 */

import { LIMITE_COORDENADA, SEMENTE_MUNDO, TAMANHO_CHUNK } from './campo';

/** Sem borda do mundo: só o limite de sanidade das coordenadas (G1). */
const MEIA = LIMITE_COORDENADA;
const MAX_ORIGEM = MEIA - 80;

/** Semente inteira não negativa da query; inválida/ausente = `SEMENTE_MUNDO`. */
export function sementeDaBusca(search: string): number {
  const params = new URLSearchParams(search);
  const bruto = params.get('semente') ?? params.get('seed');
  if (bruto === null) return SEMENTE_MUNDO;
  const n = Number(bruto);
  return Number.isInteger(n) && n >= 0 && n <= 0x7fffffff ? n : SEMENTE_MUNDO;
}

/**
 * Perfil de flora do jogo. A F1 é a oficial desde 2026-12-04 (decisão do
 * operador); `?flora=antiga` só volta à flora de antes para comparar ou
 * diagnosticar.
 */
export function perfilFloraDaBusca(search: string): 'f1' | undefined {
  return new URLSearchParams(search).get('flora') === 'antiga' ? undefined : 'f1';
}

/**
 * Origem `[x, z]` da query, múltipla de 16 e dentro do mundo; senão `null`.
 * A origem é a célula de mundo do canto local `[0,0]`.
 */
export function origemDaBusca(search: string): [number, number] | null {
  const params = new URLSearchParams(search);
  const brutoX = params.get('x');
  const brutoZ = params.get('z');
  if (brutoX === null || brutoZ === null) return null;
  const x = Number(brutoX);
  const z = Number(brutoZ);
  if (!Number.isInteger(x) || !Number.isInteger(z)) return null;
  if (x % TAMANHO_CHUNK !== 0 || z % TAMANHO_CHUNK !== 0) return null;
  if (x < -MEIA || x > MAX_ORIGEM || z < -MEIA || z > MAX_ORIGEM) return null;
  return [x, z];
}
