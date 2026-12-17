import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ajustarCartoesT3, lerContornosT3, validarFloraT3, type MalhaT3 } from '../src/copa_t3_view';
import { OTIM } from '../src/otim';

// AC7b: o cartão de ramo e o billboard do miolo das copas T3 no contorno do desenho.
const json = JSON.parse(readFileSync('public/data/flora_t3.json', 'utf8'));
const malhas = validarFloraT3(json);
const contornos = lerContornosT3(json)!;

/** Os billboards (b.z > 0, 6 vértices em 2 triângulos) e os triângulos a mais que o contorno de cada um dá. */
function billboards(m: MalhaT3): { n: number; extra: number } {
  let n = 0;
  let extra = 0;
  for (let i = 0; i < m.c.length; i += 3) {
    if (m.b[i * 4 + 2] <= 0) continue;
    const cel = Math.floor(m.uv[i * 2 + 1] * contornos.linhas) * contornos.colunas + Math.floor(m.uv[i * 2] * contornos.colunas);
    n++;
    i += 3;
    extra += contornos.celulas[cel].length - 4;
  }
  return { n, extra };
}

describe('AC7b — cartão ajustado nas copas T3', () => {
  it('a chave nasce desligada (AC7c) e o asset traz um contorno por célula de ramo e de tufo', () => {
    expect(OTIM.cartaoAjustadoCopas).toBe(false);
    expect(contornos).not.toBeNull();
    expect(Object.keys(contornos.celulas)).toHaveLength(11 * (3 + 2));
    expect(lerContornosT3({})).toBeNull();
    expect(lerContornosT3({ contornos: { colunas: 8, linhas: 8, recuo: 0.01, celulas: { 0: [[0, 0], [2, 0], [1, 1]] } } })).toBeNull();
  });

  it('teto: ramo 4 vértices (2 triângulos) por cartão, billboard 6 (4 triângulos); o resto fica igual', () => {
    const tamanhos = new Set(Object.values(contornos.celulas).map((p) => p.length));
    expect(Math.max(...tamanhos)).toBeLessThanOrEqual(6);
    let ramosTotal = 0;
    for (const [nome, m] of Object.entries(malhas)) {
      const a = ajustarCartoesT3(m, contornos);
      expect(() => validarFloraT3({ meshes: { [nome]: a } })).not.toThrow();
      const bill = billboards(m);
      // Cada billboard: 2 → (n − 2) triângulos; cada cartão de ramo: 1 → 2. Fitas e camadas: os mesmos.
      const ramos = a.tri - m.tri - bill.extra;
      expect(ramos).toBeGreaterThan(0);
      let vertBill = 0;
      for (let i = 0; i < a.c.length; i++) if (a.b[i * 4 + 2] > 0) vertBill++;
      expect(vertBill).toBe((bill.n * 2 + bill.extra) * 3);
      expect(a.p === undefined).toBe(m.p === undefined);
      ramosTotal += ramos;
    }
    // Todos os cartões de ramo do pacote (e os triângulos da saia da conífera, que usam a célula do ramo).
    expect(ramosTotal).toBeGreaterThan(20000);
  });

  it('o polígono fica dentro do cartão de antes (o ramo por baricêntrica, o billboard nos cantos), e a área cai', () => {
    const m = malhas.Folhas_Tilia_0;
    const a = ajustarCartoesT3(m, contornos);
    // Billboards: o canto dentro de [−0,5, 0,5]², o mesmo centro, o mesmo lado.
    for (let i = 0; i < a.c.length; i++) {
      if (a.b[i * 4 + 2] <= 0) continue;
      expect(Math.abs(a.b[i * 4])).toBeLessThanOrEqual(0.5 + 1e-4);
      expect(Math.abs(a.b[i * 4 + 1])).toBeLessThanOrEqual(0.5 + 1e-4);
    }
    // Área somada dos triângulos de cartão de ramo (no mundo) antes e depois.
    const area = (mm: MalhaT3, bill: boolean): number => {
      let s = 0;
      for (let t = 0; t < mm.tri; t++) {
        const i = t * 3;
        if ((mm.b[i * 4 + 2] > 0) !== bill) continue;
        if (bill) {
          const p = [0, 1, 2].map((k) => [mm.b[(i + k) * 4] * mm.b[(i + k) * 4 + 2], mm.b[(i + k) * 4 + 1] * mm.b[(i + k) * 4 + 2]]);
          s += Math.abs((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1])) / 2;
        } else {
          const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => mm.v[(i + k) * 3 + c]));
          const u = [0, 1, 2].map((c) => p[1][c] - p[0][c]), w = [0, 1, 2].map((c) => p[2][c] - p[0][c]);
          s += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
        }
      }
      return s;
    };
    const ramo = area(a, false) / area(m, false), bill = area(a, true) / area(m, true);
    // Medido no pacote: ramo ~79 % (a Tília só tem ramo), billboard ~84 %.
    expect(ramo).toBeGreaterThan(0.72);
    expect(ramo).toBeLessThan(0.85);
    expect(bill).toBeGreaterThan(0.78);
    expect(bill).toBeLessThan(0.9);
    if (process.env.T3_RELATORIO) console.log(`Tília: ramo ${ramo.toFixed(3)}, billboard ${bill.toFixed(3)}`);
  });

  it('o leque sai no sentido do cartão de antes (a normal geométrica não vira)', () => {
    const m = malhas.Folhas_Tilia_0;
    const a = ajustarCartoesT3(m, contornos);
    const normal = (mm: MalhaT3, t: number): number[] => {
      const p = [0, 1, 2].map((k) => [0, 1, 2].map((c) => mm.v[(t * 3 + k) * 3 + c]));
      const u = [0, 1, 2].map((c) => p[1][c] - p[0][c]), w = [0, 1, 2].map((c) => p[2][c] - p[0][c]);
      return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    };
    // O 1º cartão de ramo da malha vira os 2 primeiros triângulos.
    expect(m.b[2]).toBe(0);
    const n0 = normal(m, 0);
    for (let t = 0; t < 2; t++) {
      const n = normal(a, t);
      expect(n[0] * n0[0] + n[1] * n0[1] + n[2] * n0[2]).toBeGreaterThan(0);
    }
  });
});
