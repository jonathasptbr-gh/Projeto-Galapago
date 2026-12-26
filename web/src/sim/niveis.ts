/** Campo estático T1, em unidades de mundo. Sem regra de movimento nem edição.
 * A grade tem um halo de UMA amostra; cada quad usa a diagonal NW–SE.
 * Consultas interpolam os mesmos triângulos da malha, nunca bilinear.
 * Dados planos/typed arrays: podem atravessar um Worker sem perder métodos.
 */
import { hipot, hipot3 } from './vec';

export interface CampoNiveis {
  origem: [number, number];
  largura: number; // células, não vértices
  altura: number;
  resolucao: number; // segmentos por célula
  base: Float32Array; // (largura*res+3) × (altura*res+3), halo incluso
}

export interface NormalNivel { x: number; y: number; z: number }

export function strideNiveis(c: CampoNiveis): number {
  return c.largura * c.resolucao + 3;
}

/** Índice de vértice local; -1 e n+1 são as amostras do halo. */
export function indiceNivel(c: CampoNiveis, x: number, z: number): number {
  return (z + 1) * strideNiveis(c) + x + 1;
}

export function criarCampoNiveis(
  origem: [number, number], largura: number, altura: number, resolucao: number,
  amostra: (x: number, z: number) => number,
  /**
   * M-L4: um campo da MESMA amostra (sem edições) já calculado: os vértices da
   * treliça que ele cobre são copiados, não recalculados. A treliça é global e
   * o valor de cada vértice só depende dele: o resultado é o mesmo.
   */
  anterior?: CampoNiveis,
): CampoNiveis {
  if (!origem.every(Number.isInteger) || ![largura, altura, resolucao].every(Number.isInteger) ||
      largura < 1 || altura < 1 || resolucao < 1 || resolucao > 4 ||
      (largura * resolucao + 3) * (altura * resolucao + 3) > 1_000_000) {
    throw new Error('campo de níveis: dimensões/origem inválidas');
  }
  const c: CampoNiveis = {
    origem: [...origem], largura, altura, resolucao,
    base: new Float32Array((largura * resolucao + 3) * (altura * resolucao + 3)),
  };
  const ant = anterior && anterior.resolucao === resolucao ? anterior : undefined;
  // Deslocamento da treliça do anterior para este (em vértices) e o alcance dele.
  const ax = ant ? origem[0] * resolucao - ant.origem[0] * resolucao : 0;
  const az = ant ? origem[1] * resolucao - ant.origem[1] * resolucao : 0;
  const anx = ant ? ant.largura * resolucao : 0, anz = ant ? ant.altura * resolucao : 0;
  for (let z = -1; z <= altura * resolucao + 1; z++) {
    for (let x = -1; x <= largura * resolucao + 1; x++) {
      if (ant) {
        const qx = x + ax, qz = z + az;
        if (qx >= -1 && qz >= -1 && qx <= anx + 1 && qz <= anz + 1) {
          c.base[indiceNivel(c, x, z)] = ant.base[indiceNivel(ant, qx, qz)];
          continue;
        }
      }
      // Primeiro a coordenada GLOBAL da treliça, depois a divisão: emenda exata.
      const y = Math.fround(amostra((origem[0] * resolucao + x) / resolucao,
        (origem[1] * resolucao + z) / resolucao));
      if (!Number.isFinite(y)) throw new Error('campo de níveis: amostra não finita');
      c.base[indiceNivel(c, x, z)] = y;
    }
  }
  return c;
}

function triangulo(c: CampoNiveis, x: number, z: number): { ids: number[]; pesos: number[] } {
  const u = (x - c.origem[0]) * c.resolucao;
  const v = (z - c.origem[1]) * c.resolucao;
  const nx = c.largura * c.resolucao, nz = c.altura * c.resolucao;
  if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || v < 0 || u > nx || v > nz) {
    throw new RangeError('ponto fora do campo de níveis');
  }
  const ix = Math.min(Math.floor(u), nx - 1), iz = Math.min(Math.floor(v), nz - 1);
  const fx = u - ix, fz = v - iz;
  const a = indiceNivel(c, ix, iz), b = a + 1, d = a + strideNiveis(c) + 1, s = d - 1;
  return fx >= fz
    ? { ids: [a, d, b], pesos: [1 - fx, fz, fx - fz] }
    : { ids: [a, s, d], pesos: [1 - fz, fz - fx, fx] };
}

/** Altura da superfície triangular, em coordenadas GLOBAIS. Fora lança erro.
 * Sem alocação (a grama consulta ~100 mil pontos por janela); mesmas contas e
 * mesma ordem de soma de `triangulo`, então o valor é idêntico.
 */
export function alturaEm(c: CampoNiveis, x: number, z: number): number {
  const r = c.resolucao;
  const u = (x - c.origem[0]) * r;
  const v = (z - c.origem[1]) * r;
  const nx = c.largura * r, nz = c.altura * r;
  if (!(u >= 0 && v >= 0 && u <= nx && v <= nz)) throw new RangeError('ponto fora do campo de níveis');
  const ix = Math.min(Math.floor(u), nx - 1), iz = Math.min(Math.floor(v), nz - 1);
  const fx = u - ix, fz = v - iz;
  const stride = nx + 3;
  const a = (iz + 1) * stride + ix + 1;
  const d = a + stride + 1;
  const base = c.base;
  if (fx >= fz) return base[a] * (1 - fx) + base[d] * fz + base[a + 1] * (fx - fz);
  return base[a] * (1 - fz) + base[d - 1] * (fz - fx) + base[d] * fx;
}

function normal(dx: number, dz: number): NormalNivel {
  const n = hipot3(dx, 1, dz);
  return { x: -dx / n, y: 1 / n, z: -dz / n };
}

/** Normal de iluminação: diferenças centrais no halo, igual nos dois chunks. */
export function normalDoVertice(c: CampoNiveis, x: number, z: number): NormalNivel {
  const i = indiceNivel(c, x, z), stride = strideNiveis(c), k = c.resolucao / 2;
  return normal((c.base[i + 1] - c.base[i - 1]) * k,
    (c.base[i + stride] - c.base[i - stride]) * k);
}

/** `normalDoVertice` da fileira `z` inteira, 3 números por vértice em `em` a partir de `o`: sem um objeto por vértice. */
export function normaisDaFileira(c: CampoNiveis, z: number, em: Float32Array, o: number): void {
  const stride = strideNiveis(c), k = c.resolucao / 2, b = c.base, n = c.largura * c.resolucao;
  for (let x = 0, i = indiceNivel(c, 0, z); x <= n; x++, i++, o += 3) {
    const dx = (b[i + 1] - b[i - 1]) * k, dz = (b[i + stride] - b[i - stride]) * k, h = hipot3(dx, 1, dz);
    em[o] = -dx / h;
    em[o + 1] = 1 / h;
    em[o + 2] = -dz / h;
  }
}

/**
 * Normal GEOMÉTRICA do triângulo; não confundir com a normal suave da luz.
 * @soTeste a normal geométrica que confere a altura e a inclinação da malha.
 */
export function normalEm(c: CampoNiveis, x: number, z: number): NormalNivel {
  const { ids } = triangulo(c, x, z);
  const [a, m, d] = ids;
  // a,d,b (lado leste) ou a,s,d (lado oeste).
  const leste = d === a + 1;
  const dx = leste ? c.base[d] - c.base[a] : c.base[d] - c.base[m];
  const dz = leste ? c.base[m] - c.base[d] : c.base[m] - c.base[a];
  return normal(dx * c.resolucao, dz * c.resolucao);
}

/** Inclinação (graus) do triângulo no ponto. Sem alocação: a regra de andar
 * (T3) consulta a cada passo de 4 px. Mesmo triângulo e mesmas diferenças de
 * `normalEm`.
 */
export function inclinacaoEm(c: CampoNiveis, x: number, z: number): number {
  const r = c.resolucao;
  const u = (x - c.origem[0]) * r;
  const v = (z - c.origem[1]) * r;
  const nx = c.largura * r, nz = c.altura * r;
  if (!(u >= 0 && v >= 0 && u <= nx && v <= nz)) throw new RangeError('ponto fora do campo de níveis');
  const ix = Math.min(Math.floor(u), nx - 1), iz = Math.min(Math.floor(v), nz - 1);
  const stride = nx + 3;
  const a = (iz + 1) * stride + ix + 1;
  const d = a + stride + 1;
  const base = c.base;
  let dx: number, dz: number;
  if (u - ix >= v - iz) {
    dx = base[a + 1] - base[a];
    dz = base[d] - base[a + 1];
  } else {
    dx = base[d] - base[d - 1];
    dz = base[d - 1] - base[a];
  }
  return (Math.atan(hipot(dx, dz) * r) * 180) / Math.PI;
}

/** `inclinacaoEm` ≤ `graus` no triângulo de baixo ou de cima do quadrado `(ix, iz)` da treliça, que tem de existir? */
export function trianguloAte(c: CampoNiveis, ix: number, iz: number, baixo: boolean, graus: number): boolean {
  const stride = strideNiveis(c), a = (iz + 1) * stride + ix + 1, d = a + stride + 1, base = c.base;
  const dx = baixo ? base[d] - base[d - 1] : base[a + 1] - base[a], dz = baixo ? base[d - 1] - base[a] : base[d] - base[a + 1];
  return (Math.atan(hipot(dx, dz) * c.resolucao) * 180) / Math.PI <= graus;
}

/** Resumo da célula GLOBAL. Média = integral exata dos triângulos / área.
 * Não é ainda o contrato hidráulico: média/min/max não modelam soleiras.
 */
export function chaoDaCelula(c: CampoNiveis, x: number, z: number, modo: 'min' | 'media' | 'max'): number {
  const lx = x - c.origem[0], lz = z - c.origem[1], r = c.resolucao;
  if (![lx, lz].every(Number.isInteger) || lx < 0 || lz < 0 || lx >= c.largura || lz >= c.altura) {
    throw new RangeError('célula fora do campo de níveis');
  }
  let min = Infinity, max = -Infinity, soma = 0;
  for (let iz = lz * r; iz < (lz + 1) * r; iz++) {
    for (let ix = lx * r; ix < (lx + 1) * r; ix++) {
      const i = indiceNivel(c, ix, iz), stride = strideNiveis(c);
      const a = c.base[i], b = c.base[i + 1], s = c.base[i + stride], d = c.base[i + stride + 1];
      min = Math.min(min, a, b, s, d); max = Math.max(max, a, b, s, d);
      soma += (2 * a + b + s + 2 * d) / 6;
    }
  }
  return modo === 'min' ? min : modo === 'max' ? max : soma / (r * r);
}
