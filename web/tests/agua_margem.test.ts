import { describe, expect, it } from 'vitest';
import { MARGEM_MAX, distanciaMargem, haloMargem } from '../src/sim/agua_margem';

/** Treliça de mundo: chão por função, nível constante onde há água definida. */
function recorte(
  x0: number, z0: number, lado: number, linhas: number, passo: number,
  chao: (x: number, z: number) => number, nivel: (x: number, z: number) => number,
): { niv: Float64Array; ch: Float64Array } {
  const niv = new Float64Array(lado * linhas);
  const ch = new Float64Array(lado * linhas);
  for (let z = 0; z < linhas; z++) for (let x = 0; x < lado; x++) {
    const wx = x0 + x * passo, wz = z0 + z * passo;
    ch[z * lado + x] = chao(wx, wz);
    niv[z * lado + x] = nivel(wx, wz);
  }
  return { niv, ch };
}

describe('distância à margem', () => {
  // Rampa: chão sobe 0,1 por unidade em x; água no nível 0,25 → margem em x = 2,5.
  const rampa = (x: number): number => x * 0.1;
  const nivel = (): number => 0.25;

  it('é positiva na água, negativa em terra e linear numa margem reta', () => {
    const passo = 0.5;
    const { niv, ch } = recorte(0, 0, 13, 5, passo, rampa, nivel);
    const d = distanciaMargem(niv, ch, 13, 5, passo);
    const linha = 2 * 13;
    for (let x = 0; x < 13; x++) {
      const esperado = Math.max(-MARGEM_MAX, Math.min(MARGEM_MAX, 2.5 - x * passo));
      expect(d[linha + x]).toBeCloseTo(esperado, 4);
    }
  });

  it('acha a margem entre vértices (sub-vértice), não no vértice', () => {
    const passo = 0.5;
    const { niv, ch } = recorte(0, 0, 10, 3, passo, (x) => x * 0.1, () => 0.23);
    const d = distanciaMargem(niv, ch, 10, 3, passo);
    // Margem em x = 2,3: o vértice x = 2 está a 0,3 dentro, x = 2,5 a 0,2 fora.
    expect(d[10 + 4]).toBeCloseTo(0.3, 4);
    expect(d[10 + 5]).toBeCloseTo(-0.2, 4);
  });

  it('sem água definida é terra grampeada; tudo submerso é água grampeada', () => {
    const seco = distanciaMargem(new Float64Array(9).fill(Number.NaN), new Float64Array(9), 3, 3, 0.5);
    expect([...seco].every((v) => v === -MARGEM_MAX)).toBe(true);
    const cheio = distanciaMargem(new Float64Array(9).fill(1), new Float64Array(9), 3, 3, 0.5);
    expect([...cheio].every((v) => v === MARGEM_MAX)).toBe(true);
  });

  it('dois recortes vizinhos com halo concordam nos vértices em comum', () => {
    const passo = 0.5;
    // Lago circular de raio 3,3 em (4, 4) num chão em bacia.
    const chao = (x: number, z: number): number => Math.hypot(x - 4, z - 4) * 0.1;
    const niv = (): number => 0.33;
    const h = haloMargem(passo);
    const miolo = 16;
    const lado = miolo + 1 + 2 * h;
    const a = recorte(-h * passo, -h * passo, lado, lado, passo, chao, niv);
    const b = recorte(4 - h * passo, -h * passo, lado, lado, passo, chao, niv);
    const da = distanciaMargem(a.niv, a.ch, lado, lado, passo);
    const db = distanciaMargem(b.niv, b.ch, lado, lado, passo);
    // Coluna de mundo x ∈ [4, 8] é miolo dos dois: compara todos os z do miolo.
    for (let z = h; z <= h + miolo; z++) {
      for (let k = 0; k <= 8; k++) {
        const xa = h + 8 + k, xb = h + k;
        expect(da[z * lado + xa]).toBeCloseTo(db[z * lado + xb], 5);
      }
    }
  });

  it('é determinística', () => {
    const { niv, ch } = recorte(0, 0, 9, 9, 0.5, (x, z) => Math.sin(x) * 0.2 + z * 0.03, () => 0.1);
    expect([...distanciaMargem(niv, ch, 9, 9, 0.5)]).toEqual([...distanciaMargem(niv, ch, 9, 9, 0.5)]);
  });
});
