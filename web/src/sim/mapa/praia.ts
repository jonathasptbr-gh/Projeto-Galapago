/** A PRAIA do banco de cascalho: até onde ela vai, num número só para quem a cobre de grama ou de lama. Puro. */
import { LARGURA_BANCO } from './hidrografia';

/** Largura (u, da linha d'água) da praia pintada no banco de cascalho (a conta de `terreno_relevo_view`). */
export const larguraDaPraia = (cascalho: number): number => 0.55 + LARGURA_BANCO * cascalho;

/**
 * B22 (lote L11): no banco de cascalho a grama começa onde a praia pintada
 * acaba, sem faixa de chão nu entre as duas. A praia (`terreno_relevo_view`)
 * some de 0,7 a 1× a largura dela (0,55 + `LARGURA_BANCO` × cascalho) mais
 * 0,25 u; `meioDaPraia` é o meio dessa borda. A orla da grama sobe de
 * `BANCO_GRAMA_ANTES` u antes dele até cheia `BANCO_GRAMA_FAIXA` u depois,
 * e já passa do limiar (`GRAMA_SOME`) no meio, com o ruído da borda. Antes
 * ela começava 0,3 u além do fim do banco e só passava do limiar a ~2,5 u da
 * água: sobrava ~0,6 u de chão liso (o verde do campo sem grama).
 */
export function meioDaPraia(cascalho: number): number {
  const largura = larguraDaPraia(cascalho);
  return (largura * 0.7 + largura + 0.25) / 2;
}
