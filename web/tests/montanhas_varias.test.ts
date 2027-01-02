import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LARGURA_JANELA, florestaLonga } from '../src/sim/mapa/campo';
import { formacoesDaMontanha } from '../src/sim/mapa/formacoes_montanha';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { MONTANHA, RAIO_DAS_OUTRAS, RAIO_MACICO, montanhaDoNo, montanhaEm, montanhasNaArea, montanhasPorPerto, primeiraMontanha, somaDaMontanha, type Macico } from '../src/sim/mapa/montanha';
import { alturaProcedural, planoDoRelevo } from '../src/sim/mapa/relevo';
import { pesDasTrilhas, pontasSoltas } from '../src/sim/mapa/trilhas_montanha';
import { travessiasProntas } from '../src/sim/mapa/travessias_montanha';

/** R47: uma montanha a cada ~1500 u no mundo todo, a primeira no lugar de sempre. A regra em várias sementes. */
const MUITAS = Array.from({ length: 40 }, (_, k) => 1 + k * 7919);
const NOS = [-2, -1, 0, 1, 2].flatMap((i) => [-2, -1, 0, 1, 2].map((j) => [i, j] as const));
const todas = (s: number): Macico[] => NOS.map(([i, j]) => montanhaDoNo(i, j, s));
/** A diagonal da janela, com a folga que o preparo dela lê em volta. */
const JANELA = Math.SQRT2 * (LARGURA_JANELA + 80);

beforeEach(() => { MONTANHA.ligada = true; });
afterEach(() => { MONTANHA.ligada = false; });

describe('a malha das montanhas', () => {
  it('a primeira é a de sempre, e as outras têm o sopé mais curto', () => {
    for (const s of MUITAS) {
      const m = montanhaDoNo(0, 0, s), p = primeiraMontanha(s);
      expect([m.x, m.z, m.raio]).toEqual([p.x, p.z, RAIO_MACICO]);
      expect(montanhaDoNo(1, 0, s).raio).toBe(RAIO_DAS_OUTRAS);
    }
  });

  it('a vizinha fica a ~1500 u, e nenhuma janela toca duas', () => {
    for (const s of MUITAS) {
      const ms = todas(s);
      for (const a of ms) {
        const d = ms.filter((b) => b !== a).map((b) => ({ centro: Math.hypot(a.x - b.x, a.z - b.z), vao: Math.hypot(a.x - b.x, a.z - b.z) - a.raio - b.raio }));
        expect(Math.min(...d.map((q) => q.vao))).toBeGreaterThan(JANELA);
        const perto = Math.min(...d.map((q) => q.centro));
        expect(perto).toBeGreaterThan(1000);
        expect(perto).toBeLessThan(1800);
      }
    }
  });

  it('o começo do jogo fica fora de todas, com a planície em volta', () => {
    for (const s of MUITAS.slice(0, 12)) {
      const [x, z] = inicioDoMundo(s);
      for (const m of todas(s)) expect(Math.hypot(x - m.x, z - m.z) - m.raio).toBeGreaterThan(m.i || m.j ? 300 : 0);
    }
  });

  it('a montanha é só do lugar: a ordem em que se pergunta não muda nada', () => {
    const [a, b] = [42, 7], ler = (s: number, nos: typeof NOS): unknown => nos.map(([i, j]) => { const m = montanhaDoNo(i, j, s); return [i, j, m.x, m.z, m.sorte]; }).sort();
    const antes = ler(a, NOS);
    ler(b, NOS);
    expect(ler(a, [...NOS].reverse())).toEqual(antes);
  });

  it('o ponto e a área acham a mesma montanha', () => {
    for (const s of MUITAS.slice(0, 8)) for (const m of todas(s).slice(5, 15)) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI, em = (r: number): [number, number] => [m.x + r * Math.cos(a), m.z + r * Math.sin(a)];
      const [dx, dz] = em(m.raio - 2), [fx, fz] = em(m.raio + 2);
      expect([montanhaEm(dx, dz, s), montanhaEm(fx, fz, s)].map((q) => q && [q.i, q.j])).toEqual([[m.i, m.j], null]);
      expect(montanhasNaArea(dx - 1, dz - 1, dx + 1, dz + 1, s).map((q) => [q.i, q.j])).toEqual([[m.i, m.j]]);
      expect(somaDaMontanha(fx, fz, s)).toBe(0);
    }
  });

  it('tomam cerca de um quarto do mundo', () => {
    for (const s of MUITAS.slice(0, 5)) {
      let dentro = 0, n = 0;
      for (let z = -4500; z < 4500; z += 45) for (let x = -4500; x < 4500; x += 45) { n++; if (montanhaEm(x, z, s)) dentro++; }
      expect(dentro / n).toBeGreaterThan(0.2);
      expect(dentro / n).toBeLessThan(0.29);
    }
  });

  it('em volta do começo, fora das montanhas, a floresta longa ainda toma a parte dela', () => {
    for (const s of MUITAS.slice(0, 20)) {
      let mata = 0, n = 0;
      for (let z = -1050; z <= 1050; z += 70) for (let x = -1050; x <= 1050; x += 70) { if (montanhaEm(x, z, s)) continue; n++; if (florestaLonga(x, z, s) >= 0.5) mata++; }
      expect(mata / n, `semente ${s}`).toBeGreaterThan(0.25);
    }
  });
});

/** A segunda e a terceira, a contar da primeira. */
describe.each([[42, 1], [42, 2], [1234, 1], [99, 2]])('semente %i, a %iª depois da primeira', (s, k) => {
  const qual = (): Macico => { const p = primeiraMontanha(s); return montanhasPorPerto(p.x, p.z, 3000, s)[k]; };

  it('nasce inteira: o cume alto, as trilhas do pé ao cume, gigantes, formações e travessias', () => {
    const m = qual(), { caminhos, gigantes } = planoDoRelevo(s, m);
    expect(m.i || m.j).toBeTruthy();
    expect(alturaProcedural(m.x, m.z, s)).toBeGreaterThan(90);
    expect(pesDasTrilhas(caminhos, s).length).toBeGreaterThanOrEqual(4);
    expect(caminhos.some((c) => c.x.some((x, q) => Math.hypot(x - m.x, c.z[q] - m.z) < 12))).toBe(true);
    for (const c of caminhos) for (let q = 0; q < c.x.length; q++) expect(Math.hypot(c.x[q] - m.x, c.z[q] - m.z)).toBeLessThan(m.raio);
    expect(pontasSoltas(caminhos, s, m).length).toBeLessThanOrEqual(2);
    expect(gigantes.length).toBeGreaterThanOrEqual(1);
    const formas = formacoesDaMontanha(s, m);
    for (const tipo of ['arco', 'pinaculo']) expect(formas.some((f) => f.tipo === tipo), tipo).toBe(true);
    for (const f of formas) expect(montanhaEm(f.x, f.z, s)).toMatchObject({ i: m.i, j: m.j });
    expect(travessiasProntas(s, m).reduce((n, t) => n + t.valem.length, 0)).toBeGreaterThan(0);
  }, 60_000);

  // Na margem de um rio que cruza a borda, o chão da montanha, lido na malha dela, difere em centímetros do de fora.
  it('emenda com a planície: a colina de fora não acaba cortada na borda do disco', () => {
    const m = qual(), N = 1440, saltos: number[] = [];
    for (let q = 0; q < N; q++) {
      const a = (q / N) * 2 * Math.PI, em = (r: number): number => alturaProcedural(m.x + r * Math.cos(a), m.z + r * Math.sin(a), s);
      saltos.push(Math.abs(em(m.raio + 1e-4) - em(m.raio - 1e-4)));
    }
    expect(saltos.filter((v) => v > 0.05).length / N).toBeLessThan(0.02);
    expect(Math.max(...saltos)).toBeLessThan(0.5);
  }, 60_000);
});
