/**
 * Semente e origem vindas da URL (F4) — a mesma ilha/mundo por link — e da
 * tela de abertura (S1), que valida pela mesma regra.
 *
 * `?semente=42&x=-80&z=-64` (ou `?seed=42`). Fora do formato, cai na semente
 * padrão; a origem inválida vira `null` e a página decide onde abrir.
 */

import { LIMITE_COORDENADA, SEMENTE_MUNDO, TAMANHO_CHUNK } from './campo';

/** Sem borda do mundo: só o limite de sanidade das coordenadas (G1). */
const MEIA = LIMITE_COORDENADA;
const MAX_ORIGEM = MEIA - 80;

/** Maior semente aceita (inteiro de 31 bits); a menor é 0. */
export const SEMENTE_MAX = 0x7fffffff;

/**
 * A regra única da semente (URL e tela de abertura): texto sem espaços nas
 * pontas, número inteiro entre 0 e `SEMENTE_MAX`; senão `null`. Vazio não é 0.
 */
export function normalizarSemente(bruto: string): number | null {
  const texto = bruto.trim();
  if (texto === '') return null;
  const n = Number(texto);
  return Number.isInteger(n) && n >= 0 && n <= SEMENTE_MAX ? n : null;
}

/** O texto cru da semente na query (`semente` ou `seed`); ausente = `null`. */
export function sementeCruaDaBusca(search: string): string | null {
  const params = new URLSearchParams(search);
  return params.get('semente') ?? params.get('seed');
}

/** Semente inteira não negativa da query; inválida/ausente = `SEMENTE_MUNDO`. */
export function sementeDaBusca(search: string): number {
  const bruto = sementeCruaDaBusca(search);
  return (bruto === null ? null : normalizarSemente(bruto)) ?? SEMENTE_MUNDO;
}

/** Semente sorteada a partir de uma fração `[0, 1)` (o sorteio fica fora da sim). */
export function sementeDaFracao(r: number): number {
  const f = Number.isFinite(r) ? Math.min(Math.max(r, 0), 1 - Number.EPSILON) : 0;
  return Math.floor(f * (SEMENTE_MAX + 1));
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
