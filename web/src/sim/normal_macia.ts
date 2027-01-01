/**
 * NORMAL MACIA: a malha low poly recebe luz como superfície curva, sem mudar de forma nem ganhar triângulo. Cada vértice
 * fica com a média das faces que se encontram no lugar dele, pesada pela área, só entre as que fazem com a sua até um
 * ângulo: a dobra mais fechada que isso (orelha, garra, forquilha de galho) continua quina.
 */

/** Até que dobra (graus) a casca é redonda: o fuste de cinco lados e o de quatro (a conífera) somem de prisma; o raminho de três e a forquilha seguem com quina. */
export const DOBRA_DA_CASCA = 95;

/** Uma peça da malha. `normal` é a plana de cada face, e é o que muda. */
export interface PecaFacetada {
  readonly posicao: ArrayLike<number>;
  readonly normal: Float32Array;
  /** Sem ele, cada três vértices são um triângulo. */
  readonly indice?: ArrayLike<number> | null;
}

/** Em quantos degraus o tamanho da malha se divide: dois vértices no mesmo degrau estão no mesmo lugar. */
const DEGRAUS = 20000;

/**
 * Amacia as normais no lugar, uma vez só por malha (de novo, a média sairia da média). As peças valem como uma malha:
 * a emenda entre dois materiais não vira quina.
 */
export function amaciarNormais(pecas: readonly PecaFacetada[], graus: number): void {
  const corte = Math.cos((graus * Math.PI) / 180) - 1e-6;
  let maior = 0;
  for (const p of pecas) for (let i = 0; i < p.posicao.length; i++) maior = Math.max(maior, Math.abs(p.posicao[i]));
  const k = maior > 0 ? DEGRAUS / maior : 0, base = 2 * DEGRAUS + 1;
  const numeros = new Map<number, number>();
  const lugares = pecas.map(({ posicao: p }) => {
    const l = new Int32Array(p.length / 3);
    for (let v = 0; v < l.length; v++) {
      const chave = ((Math.round(p[v * 3] * k) + DEGRAUS) * base + Math.round(p[v * 3 + 1] * k) + DEGRAUS) * base + Math.round(p[v * 3 + 2] * k) + DEGRAUS;
      let n = numeros.get(chave);
      if (n === undefined) numeros.set(chave, (n = numeros.size));
      l[v] = n;
    }
    return l;
  });
  /** Por lugar, as faces que o tocam: a normal vezes a área, e a área. */
  const faces: number[][] = Array.from(numeros, () => []);
  pecas.forEach(({ posicao, normal, indice }, q) => {
    const n = indice ? indice.length : posicao.length / 3;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = indice ? indice[t] : t, b = indice ? indice[t + 1] : t + 1, c = indice ? indice[t + 2] : t + 2;
      const area = areaDoTriangulo(posicao, a, b, c);
      // A normal é a que a malha já tem: o sentido do triângulo muda de arquivo para arquivo.
      const x = normal[a * 3] * area, y = normal[a * 3 + 1] * area, z = normal[a * 3 + 2] * area;
      for (const v of [a, b, c]) faces[lugares[q][v]].push(x, y, z, area);
    }
  });
  pecas.forEach(({ normal }, q) => {
    for (let v = 0; v < lugares[q].length; v++) {
      const nx = normal[v * 3], ny = normal[v * 3 + 1], nz = normal[v * 3 + 2], l = faces[lugares[q][v]];
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < l.length; i += 4) {
        if (l[i] * nx + l[i + 1] * ny + l[i + 2] * nz < corte * l[i + 3]) continue;
        x += l[i]; y += l[i + 1]; z += l[i + 2];
      }
      const t = Math.sqrt(x * x + y * y + z * z);
      if (t > 0) normal.set([x / t, y / t, z / t], v * 3);
    }
  });
}

function areaDoTriangulo(p: ArrayLike<number>, a: number, b: number, c: number): number {
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  return Math.sqrt(x * x + y * y + z * z) / 2;
}
