/**
 * DISTÂNCIA À MARGEM DA ÁGUA — lógica pura (água A1, 2026-12-10).
 *
 * Para cada vértice de uma treliça regular, a distância HORIZONTAL (unidades
 * de mundo) até a linha d'água, com sinal: positiva dentro da água, negativa
 * em terra, grampeada em `±maximo`. O desenho usa no fragmento para a linha
 * d'água com espuma fina (lâmina) e a faixa de terra molhada (chão).
 *
 * - Vértice molhado: tem nível definido e `nivel − chão > 0`.
 * - A margem não fica no vértice: em cada aresta molhado→seco a travessia é
 *   achada pela interpolação linear da profundidade (`nivel − chão`, com o
 *   nível do lado molhado), igual à interseção plano × relevo que o desenho
 *   mostra. Essas frações semeiam um chanfro de duas passadas (8 vizinhos),
 *   então a distância é contínua e sub-vértice, sem degrau de célula.
 * - Determinística e local: com halo ≥ `maximo / passo + 1` vértices, dois
 *   recortes vizinhos dão o MESMO valor nos vértices em comum (o que está
 *   além do halo só alcançaria distâncias já grampeadas).
 *
 * Só aparência: não altera hidrografia, nível, travessia nem simulação.
 */

/** Distância máxima (unidades) que o desenho usa; além disso, grampeia. */
export const MARGEM_MAX = 2;

/**
 * Distância com sinal à margem em cada vértice da treliça `lado × linhas`
 * (índice `z * lado + x`), passo `passo` unidades entre vértices.
 *
 * `nivel[i]` é o nível da água ali (`NaN` = sem água definida); `chao[i]` o
 * chão. Devolve `Float32Array` em `[-maximo, maximo]`. `borda[i]`, se dado, é
 * o contorno analítico da água (distância com sinal, positiva dentro; A5c):
 * numa aresta molhado→seco a travessia é a primeira entre o plano × chão e o
 * zero do contorno — sem ele, com o chão seco ainda abaixo do nível, a margem
 * caía no vértice seco e seguia a treliça em escada.
 */
export function distanciaMargem(
  nivel: ArrayLike<number>,
  chao: ArrayLike<number>,
  lado: number,
  linhas: number,
  passo: number,
  maximo = MARGEM_MAX,
  borda?: ArrayLike<number>,
): Float32Array {
  const obra = obraDistanciaMargem(nivel, chao, lado, linhas, passo, maximo, borda);
  for (;;) {
    const r = obra.next();
    if (r.done) return r.value;
  }
}

/** AC19: linhas da treliça por pedaço de `obraDistanciaMargem`. */
export const LINHAS_POR_PEDACO_MARGEM = 32;

/**
 * AC19: `distanciaMargem` em pedaços (`yield` a cada
 * `LINHAS_POR_PEDACO_MARGEM` linhas das sementes e entre os chanfros), para
 * quem a faz aos poucos (as poças); o resultado é o mesmo.
 */
export function* obraDistanciaMargem(
  nivel: ArrayLike<number>,
  chao: ArrayLike<number>,
  lado: number,
  linhas: number,
  passo: number,
  maximo = MARGEM_MAX,
  borda?: ArrayLike<number>,
): Generator<void, Float32Array, void> {
  const n = lado * linhas;
  const INF = 1e9;
  const molhado = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const nv = nivel[i];
    molhado[i] = Number.isFinite(nv) && nv - chao[i] > 0 ? 1 : 0;
  }
  // Semente: distância de cada vértice à travessia mais próxima numa aresta.
  const dW = new Float32Array(n).fill(INF);
  const dD = new Float32Array(n).fill(INF);
  const vizinhos: ReadonlyArray<readonly [number, number, number]> = [
    [1, 0, 1], [0, 1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2],
  ];
  for (let z = 0; z < linhas; z++) {
    if (z > 0 && z % LINHAS_POR_PEDACO_MARGEM === 0) yield;
    for (let x = 0; x < lado; x++) {
      const i = z * lado + x;
      for (const [dx, dz, comp] of vizinhos) {
        const vx = x + dx, vz = z + dz;
        if (vx < 0 || vz < 0 || vx >= lado || vz >= linhas) continue;
        const j = vz * lado + vx;
        if (molhado[i] === molhado[j]) continue;
        const w = molhado[i] ? i : j, s = molhado[i] ? j : i;
        const nv = nivel[w];
        const pw = nv - chao[w];
        const ps = Math.min(0, nv - chao[s]);
        let t = pw / Math.max(1e-6, pw - ps);
        // A5c: o contorno analítico corta antes do plano (o chão segue abaixo
        // do nível além da lâmina): a travessia sai dele, não do vértice seco.
        if (borda) {
          const bw = borda[w], bs = borda[s];
          if (bw > 0 && bs <= 0 && Number.isFinite(bs)) t = Math.min(t, bw / (bw - bs));
        }
        const tam = comp * passo;
        if (t * tam < dW[w]) dW[w] = t * tam;
        if ((1 - t) * tam < dD[s]) dD[s] = (1 - t) * tam;
      }
    }
  }
  yield;
  chanfro(dW, molhado, 1, lado, linhas, passo);
  yield;
  chanfro(dD, molhado, 0, lado, linhas, passo);
  yield;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = molhado[i] ? dW[i] : -dD[i];
    out[i] = Math.max(-maximo, Math.min(maximo, d));
  }
  return out;
}

/** Propaga as sementes só entre vértices do mesmo lado (`lado` 1 molhado, 0 seco). */
function chanfro(
  d: Float32Array, molhado: Uint8Array, alvo: number,
  lado: number, linhas: number, passo: number,
): void {
  const R = passo, D = passo * Math.SQRT2;
  const relaxa = (i: number, j: number, c: number): void => {
    if (molhado[j] === alvo && d[j] + c < d[i]) d[i] = d[j] + c;
  };
  for (let z = 0; z < linhas; z++) {
    for (let x = 0; x < lado; x++) {
      const i = z * lado + x;
      if (molhado[i] !== alvo) continue;
      if (x > 0) relaxa(i, i - 1, R);
      if (z > 0) {
        relaxa(i, i - lado, R);
        if (x > 0) relaxa(i, i - lado - 1, D);
        if (x + 1 < lado) relaxa(i, i - lado + 1, D);
      }
    }
  }
  for (let z = linhas - 1; z >= 0; z--) {
    for (let x = lado - 1; x >= 0; x--) {
      const i = z * lado + x;
      if (molhado[i] !== alvo) continue;
      if (x + 1 < lado) relaxa(i, i + 1, R);
      if (z + 1 < linhas) {
        relaxa(i, i + lado, R);
        if (x + 1 < lado) relaxa(i, i + lado + 1, D);
        if (x > 0) relaxa(i, i + lado - 1, D);
      }
    }
  }
}

/** Halo (em vértices) que um recorte precisa para concordar com o vizinho. */
export function haloMargem(passo: number, maximo = MARGEM_MAX): number {
  return Math.ceil(maximo / passo) + 2;
}
