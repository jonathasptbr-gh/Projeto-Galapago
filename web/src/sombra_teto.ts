import { AJUSTE_CACHE } from './sombra_cache';

/*
 * TETO DA SOMBRA GUARDADA (AC6b, 2026-12-16).
 *
 * O cache do mapa de sombra (L3.5) redesenhava o mapa inteiro a cada ≤ 8
 * quadros mesmo sem mudança (o teto de 7 remendos, lote 3, sem motivo
 * escrito). A prova do AC6b (`e2e/sombra_teto.spec.mjs`) compara, sem o teto,
 * o mapa guardado com um redesenho completo depois de cada evento do jogo
 * (sol, fogo, cratera, aterro, porte do lobo, queda T3, chuva, neve,
 * caminhada pela flora, streaming):
 * nenhum texel difere — os motivos concretos (assinatura exata da cena,
 * invalidação, uniforme vigiado, sol, vista, borda, faixa) já pegam tudo.
 *
 * Opção de teste do operador (⚙ > SOMBRA (TESTE) > TETO DA SOMBRA, ou
 * `?tetoSombra=8|32|0`): 8 quadros (o de antes), 32, ou sem teto (padrão).
 * O registro mostra o teto e os motivos dos redesenhos (`sombra.cache`).
 */

/** Tetos do botão, em quadros (0 = sem teto). O primeiro é o padrão. */
export const TETOS_SOMBRA = [0, 8, 32] as const;
export type TetoSombra = (typeof TETOS_SOMBRA)[number];

function valido(n: number): n is TetoSombra {
  return (TETOS_SOMBRA as readonly number[]).includes(n);
}

/** O teto pedido pelo endereço (`?tetoSombra=`), senão o guardado, senão o padrão. */
export function tetoInicial(busca: string, salvo: string | null): TetoSombra {
  const daUrl = new URLSearchParams(busca).get('tetoSombra');
  for (const t of [daUrl, salvo]) {
    if (t === null || t.trim() === '') continue;
    const n = Number(t);
    if (valido(n)) return n;
  }
  return TETOS_SOMBRA[0];
}

/** Remendos seguidos permitidos com o teto de `quadros` (o último quadro redesenha). */
export function remendosDoTeto(quadros: TetoSombra): number {
  return quadros > 0 ? quadros - 1 : Infinity;
}

/** O teto em uso (quadros; 0 = sem teto). */
export function tetoAtual(): TetoSombra {
  const r = AJUSTE_CACHE.remendosMax;
  return Number.isFinite(r) ? ((r + 1) as TetoSombra) : 0;
}

export function aplicarTeto(quadros: TetoSombra): void {
  AJUSTE_CACHE.remendosMax = remendosDoTeto(quadros);
}

/** O botão: sem teto → 8 → 32 → sem teto. */
export function proximoTeto(atual: TetoSombra): TetoSombra {
  const i = TETOS_SOMBRA.indexOf(atual);
  return TETOS_SOMBRA[(i + 1) % TETOS_SOMBRA.length];
}

export function rotuloTeto(quadros: TetoSombra): string {
  return quadros > 0 ? `${quadros} QUADROS` : 'SEM';
}
