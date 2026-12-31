/**
 * BEIRA MACIA: a folha da moita são poucos triângulos, e de perto a borda dela lê como polígono. Cada aresta de fora se
 * parte ao meio, e o meio sai um pouco para fora: a borda vira curva. É uma divisão só, e só na borda: a dobra do meio
 * da folha, a ponta e a haste ficam como são. Na folha de um triângulo só, a base (o primeiro lado, na ordem da tela) fica reta. Aresta de dentro não se parte, então nenhuma fresta se abre.
 */

/** Quanto o meio da borda sai, em fração do comprimento dela. */
export const BOJO_DA_FOLHA = 0.1;
/** O triângulo de folha tem mais que esta largura (u) e não passa de tantas vezes ela em comprimento: o mais fino é haste, fita ou a ponta da vara. */
const LARGURA_MIN = 0.045;
const COMPRIDO = 5;

/** Os triângulos da malha dividida: cada vértice é o meio entre dois da antiga (o mesmo duas vezes, se não mudou) mais o `bojo`. */
export interface BeiraDividida {
  readonly de: Uint32Array;
  readonly ate: Uint32Array;
  /** x, y, z por vértice, a somar só na posição. */
  readonly bojo: Float32Array;
}

/** Divide a borda das folhas de `p` (triângulos soltos, já na ordem da tela: depois do `makeGeometry`). `null`: não há borda de folha. */
export function dividirBeira(p: ArrayLike<number>, bojo = BOJO_DA_FOLHA): BeiraDividida | null {
  const n = p.length / 3, usos = new Map<string, number>();
  const lugar = (v: number): string => `${p[v * 3]},${p[v * 3 + 1]},${p[v * 3 + 2]}`;
  const aresta = (a: number, b: number): string => {
    const x = lugar(a), y = lugar(b);
    return x < y ? `${x}|${y}` : `${y}|${x}`;
  };
  for (let v = 0; v < n; v++) {
    const c = aresta(v, v % 3 === 2 ? v - 2 : v + 1);
    usos.set(c, (usos.get(c) ?? 0) + 1);
  }
  const de: number[] = [], ate: number[] = [], saem: number[] = [];
  /** Um canto da malha nova: `[a, b]` é o meio da aresta, com o bojo dela. */
  type Canto = readonly [number, number, readonly number[]];
  const cru = (v: number): Canto => [v, v, [0, 0, 0]];
  const tri = (...cs: Canto[]): void => { for (const [a, b, s] of cs) { de.push(a); ate.push(b); saem.push(...s); } };
  let partidas = 0;
  for (let t = 0; t < n; t += 3) {
    const v = [t, t + 1, t + 2];
    const lados = v.map((a, k) => comprimento(p, a, v[(k + 1) % 3])), maior = lados.indexOf(Math.max(...lados));
    const fora = v.map((a, k) => saida(p, a, v[(k + 1) % 3], v[(k + 2) % 3])), largura = fora[maior].alto;
    const folha = largura > LARGURA_MIN && lados[maior] < largura * COMPRIDO;
    /** O meio de cada lado (0–1, 1–2, 2–0) que é borda de folha. */
    const meio = v.map((a, k): Canto | null => {
      const b = v[(k + 1) % 3];
      return folha && usos.get(aresta(a, b)) === 1 ? [a, b, fora[k].rumo.map((x) => x * lados[k] * bojo)] : null;
    });
    if (meio.every(Boolean)) meio[0] = null;
    const quantos = meio.filter(Boolean).length;
    partidas += quantos;
    // Gira o triângulo até o corte cair num caso só: um lado partido é o primeiro; dois, os dois primeiros.
    let g = 0;
    while (quantos > 0 && !(meio[g] && (quantos === 1 || meio[(g + 1) % 3]))) g++;
    const [a, b, c] = [0, 1, 2].map((k) => cru(v[(g + k) % 3])), ab = meio[g], bc = meio[(g + 1) % 3];
    if (ab && bc) { tri(ab, b, bc); tri(a, ab, bc); tri(a, bc, c); }
    else if (ab) { tri(a, ab, c); tri(ab, b, c); }
    else tri(a, b, c);
  }
  return partidas ? { de: Uint32Array.from(de), ate: Uint32Array.from(ate), bojo: Float32Array.from(saem) } : null;
}

function comprimento(p: ArrayLike<number>, a: number, b: number): number {
  const x = p[b * 3] - p[a * 3], y = p[b * 3 + 1] - p[a * 3 + 1], z = p[b * 3 + 2] - p[a * 3 + 2];
  return Math.sqrt(x * x + y * y + z * z);
}

/** Para fora da borda `ab`, no plano do triângulo: o rumo unitário e a altura do triângulo sobre ela. */
function saida(p: ArrayLike<number>, a: number, b: number, c: number): { rumo: number[]; alto: number } {
  const e = [0, 1, 2].map((i) => p[b * 3 + i] - p[a * 3 + i]), w = [0, 1, 2].map((i) => (p[a * 3 + i] + p[b * 3 + i]) / 2 - p[c * 3 + i]);
  const k = (w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1), r = w.map((x, i) => x - k * e[i]);
  const alto = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]);
  return { rumo: r.map((x) => x / (alto || 1)), alto };
}
