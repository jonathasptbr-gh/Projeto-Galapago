/**
 * As pedras soltas e as da água de um chunk numa malha só, já no lugar delas:
 * cada uma tem a forma que o lugar sorteia (`pedra_unica`), e uma malha por
 * forma seria uma chamada de desenho por pedra. Puro: o Worker a monta junto
 * do plano da flora.
 */
import { hexParaRgb01, paraLinear } from './cor';
import { DA_AGUA, PREFIXO_PEDRA, malhaPedra, type FormaPedra } from './pedra_malha';
import { MIUDA_UNICA, corDoLugar, malhaUnica, sementeDaForma, sementeDoLugar } from './pedra_unica';

/**
 * Por vértice, em 28 bytes: a posição (3), a normal e a cor linear normalizadas (3, o quarto byte sobra) e a tinta
 * (`tintaDaPedraDaAgua`) em dois números: o nível da água e 4 × o tipo de rocha + o limo.
 */
export interface PedrasFundidas { posicoes: Float32Array; normais: Int8Array; cores: Uint8Array; tintas: Float32Array; indices: Uint32Array; /** A esfera que as contém: x, y, z e raio. */ esfera: [number, number, number, number]; quantas: number; /** Onde começam os índices de cada uma, e o lugar dela (x, z). */ inicios: Uint32Array; lugares: Float64Array }

const FORMAS = new Map<string, FormaPedra>([...DA_AGUA, 'passo' as const, 'solta' as const].map((f) => [PREFIXO_PEDRA[f], f]));
/** A malha é de uma pedra que se funde? */
export const seFunde = (malha: string): boolean => FORMAS.has(malha.slice(0, malha.lastIndexOf('_')));

/** A malha com cada vértice uma vez e os triângulos por índice, de frente para o three (0, 2, 1). */
interface Molde { v: number[]; n: number[]; c: number[]; i: number[] }
/** Uma pedra a fundir: a malha diz a forma e a variante; o lugar, a semente; a escala, se é miúda. */
export interface PedraAFundir { malha: string; x: number; z: number; escala: readonly number[]; /** Saiu do chão: a malha tem fundo. */ arrancada?: boolean }
/** Os moldes das miúdas, que são poucos (`sementeDaForma`). */
const miudas = new Map<string, Molde>();
function moldeDe({ malha, x, z, escala, arrancada = false }: PedraAFundir): Molde {
  const miuda = Math.max(escala[0], escala[2]) < MIUDA_UNICA, semente = sementeDaForma(sementeDoLugar(x, z), miuda);
  if (!miuda || arrancada) return montar(malha, semente, miuda, arrancada);
  const chave = `${malha},${semente}`;
  let m = miudas.get(chave);
  if (!m) miudas.set(chave, m = montar(malha, semente, true));
  return m;
}
function montar(malha: string, semente: number, miuda: boolean, arrancada = false): Molde {
  const k = malha.lastIndexOf('_'), forma = FORMAS.get(malha.slice(0, k))!, variante = Number(malha.slice(k + 1)), cor = forma === 'solta' ? corDoLugar(variante) : [1, 1, 1];
  const { v, n, c } = arrancada ? malhaUnica(semente, variante, miuda, true) : malhaPedra(forma, variante, semente, miuda);
  const m: Molde = { v: [], n: [], c: [], i: [] }, cores = new Map<string, number[]>();
  // Tabela aberta por espalhamento: o vértice igual é o de mesma posição, normal e cor.
  let casas = 64;
  while (casas < 2 * c.length) casas *= 2;
  const tabela = new Int32Array(casas).fill(-1), de: number[] = [];
  for (let t = 0; t < c.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = t + ((3 - e) % 3), k3 = 3 * a;
    let casa = (Math.imul((v[k3] * 1e6) | 0, 73856093) ^ Math.imul((v[k3 + 1] * 1e6) | 0, 19349663) ^ Math.imul((v[k3 + 2] * 1e6) | 0, 83492791) ^ Math.imul((n![k3] * 1e6) | 0, 50331653) ^ Math.imul((n![k3 + 1] * 1e6) | 0, 12582917)) >>> 0;
    casa = (casa ^ (casa >>> 15)) & (casas - 1);
    let q = tabela[casa];
    while (q >= 0) {
      const b = 3 * de[q];
      if (v[b] === v[k3] && v[b + 1] === v[k3 + 1] && v[b + 2] === v[k3 + 2] && n![b] === n![k3] && n![b + 1] === n![k3 + 1] && n![b + 2] === n![k3 + 2] && c[de[q]] === c[a]) break;
      q = tabela[casa = (casa + 1) & (casas - 1)];
    }
    if (q < 0) {
      tabela[casa] = q = de.length;
      de.push(a);
      let rgb = cores.get(c[a]);
      if (!rgb) cores.set(c[a], rgb = hexParaRgb01(c[a]).map((w, i) => Math.min(255, Math.round(255 * paraLinear(w) * cor[i]))));
      m.v.push(v[k3], v[k3 + 1], v[k3 + 2]);
      m.n.push(n![k3], n![k3 + 1], n![k3 + 2]);
      m.c.push(rgb[0], rgb[1], rgb[2]);
    }
    m.i.push(q);
  }
  return m;
}

/** As `pedras`, com as matrizes (16) e as tintas (3) de cada uma em sequência. */
export function fundirPedras(pedras: readonly PedraAFundir[], matrizes: Float32Array, tintas: Float32Array): PedrasFundidas {
  const moldes = pedras.map(moldeDe);
  const soma = (de: (m: Molde) => number): number => moldes.reduce((q, m) => q + de(m), 0), total = soma((m) => m.v.length / 3);
  const out: PedrasFundidas = { posicoes: new Float32Array(3 * total), normais: new Int8Array(4 * total), cores: new Uint8Array(4 * total), tintas: new Float32Array(2 * total), indices: new Uint32Array(soma((m) => m.i.length)), esfera: [0, 0, 0, 0], quantas: pedras.length, inicios: new Uint32Array(pedras.length + 1), lugares: Float64Array.from(pedras.flatMap(({ x, z }) => [x, z])) };
  const nor = [0, 0, 0];
  let o = 0, w = 0;
  for (const [i, molde] of moldes.entries()) {
    const { v, n, c, i: faces } = molde, m = matrizes.subarray(i * 16, i * 16 + 16), nivel = tintas[i * 3 + 1], resto = 4 * tintas[i * 3] + tintas[i * 3 + 2];
    // A normal pela matriz da instância, como o shader: cada eixo pelo quadrado da escala dele.
    const [ex, ey, ez] = [0, 4, 8].map((k) => m[k] ** 2 + m[k + 1] ** 2 + m[k + 2] ** 2);
    for (const q of faces) out.indices[w++] = o + q;
    out.inicios[i + 1] = w;
    for (let a = 0; a < v.length; a += 3) {
      const x = v[a], y = v[a + 1], z = v[a + 2], nx = n[a] / ex, ny = n[a + 1] / ey, nz = n[a + 2] / ez;
      let l = 0;
      for (let q = 0; q < 3; q++) {
        out.posicoes[3 * o + q] = m[q] * x + m[4 + q] * y + m[8 + q] * z + m[12 + q];
        l += (nor[q] = m[q] * nx + m[4 + q] * ny + m[8 + q] * nz) ** 2;
        out.cores[4 * o + q] = c[a + q];
      }
      l = Math.sqrt(l) || 1;
      for (let q = 0; q < 3; q++) out.normais[4 * o + q] = Math.round((127 * nor[q]) / l);
      out.tintas[2 * o] = nivel;
      out.tintas[2 * o + 1] = resto;
      o++;
    }
  }
  const p = out.posicoes, menor = [Infinity, Infinity, Infinity], maior = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < p.length; k++) {
    menor[k % 3] = Math.min(menor[k % 3], p[k]);
    maior[k % 3] = Math.max(maior[k % 3], p[k]);
  }
  const [x, y, z] = menor.map((v, q) => (v + maior[q]) / 2);
  let r2 = 0;
  for (let k = 0; k < p.length; k += 3) r2 = Math.max(r2, (p[k] - x) ** 2 + (p[k + 1] - y) ** 2 + (p[k + 2] - z) ** 2);
  out.esfera = [x, y, z, Math.sqrt(r2)];
  return out;
}
