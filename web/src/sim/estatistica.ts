/**
 * Percentil `p` (0–100) por posto mais próximo, sem interpolar, de uma lista
 * JÁ ORDENADA; lista vazia devolve `vazio` (quem mostra "sem medida" pede NaN).
 */
export function percentilOrdenado(ordenados: ArrayLike<number>, p: number, vazio = 0): number {
  const n = ordenados.length;
  if (n === 0) return vazio;
  const posto = Math.ceil((Math.max(0, Math.min(100, p)) / 100) * n);
  return ordenados[Math.max(0, Math.min(n - 1, posto - 1))];
}
