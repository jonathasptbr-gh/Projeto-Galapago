/**
 * Malha no formato do export do Godot (posições, normais, cor por vértice em
 * hex, índices). Hoje chega pela flora detalhada (`public/data/flora.json`);
 * os tipos da cena exportada completa (`Cena`, `Batch`, `Mundo`, `MAP`) saíram
 * com o mundo antigo em 2026-12-02.
 */
export interface MeshData {
  v: number[];
  n: number[];
  c: string[];
  i: number[];
  tri: number;
}
