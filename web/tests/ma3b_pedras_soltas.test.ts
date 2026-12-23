import { describe, expect, it } from 'vitest';
import { ATRASO_DESLIZE, DURA_DESLIZE, MAX_SOLTAS, PedrasSoltas, VIDA_SOLTA, type ChaoDasPedras } from '../src/sim/pedras_soltas';

const DT = 1 / 60;
/** Encosta que sobe em +x com a tangente `t`. */
const encosta = (t: number, solta = 1): ChaoDasPedras => ({ altura: (x) => x * t, solta: () => solta });
/** Anda `u` unidades em `rumo` a `v` u/s; devolve o menor fator do passo no caminho. */
function andar(s: PedrasSoltas, chao: ChaoDasPedras, u: number, rumo = 1, v = 1.5): number {
  let menor = 1;
  for (let x = 0; x <= u; x += v * DT) {
    s.passo(DT, { x: x * rumo, z: 0, noChao: true }, chao);
    menor = Math.min(menor, s.fatorPasso());
  }
  return menor;
}
const parado = (s: PedrasSoltas, chao: ChaoDasPedras, x: number, seg: number): void => {
  for (let t = 0; t < seg; t += DT) s.passo(DT, { x, z: 0, noChao: true }, chao);
};
const centros = (s: PedrasSoltas): Array<[number, number, number, number]> => {
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < MAX_SOLTAS; i++) {
    const m = s.matrizes.subarray(i * 16, i * 16 + 16), tam = Math.hypot(m[0], m[1], m[2]);
    if (tam > 0) out.push([m[12], m[13], m[14], tam]);
  }
  return out;
};

describe('MA3b: pedras empurradas', () => {
  it('no plano o passo empurra pedras, que rolam, assentam perto e rente ao chão, e não atrasam ninguém', () => {
    const s = new PedrasSoltas(), chao = encosta(0);
    expect(andar(s, chao, 4)).toBe(1);
    expect(s.deslizes).toBe(0);
    expect(s.rolando).toBeGreaterThan(0);
    const n = s.vivas;
    expect(n).toBeGreaterThan(8);
    parado(s, chao, 4, 3);
    expect(s.rolando).toBe(0);
    expect(s.vivas).toBe(n);
    for (const [x, y, z, r] of centros(s)) {
      expect(Math.abs(z)).toBeLessThan(1.2);
      expect(x).toBeGreaterThan(-0.5);
      expect(x).toBeLessThan(5.2);
      expect(y).toBeCloseTo(r * 0.5, 2);
    }
  });

  it('parada, no ar, fora da pedra ou num teleporte, nada se mexe', () => {
    for (const passo of [
      (s: PedrasSoltas) => parado(s, encosta(0.6), 0, 2),
      (s: PedrasSoltas) => { for (let x = 0; x < 4; x += 0.03) s.passo(DT, { x, z: 0, noChao: false }, encosta(0.6)); },
      (s: PedrasSoltas) => { andar(s, encosta(0.6, 0), 4); },
      (s: PedrasSoltas) => { for (let i = 0; i < 9; i++) s.passo(DT, { x: i * 30, z: 0, noChao: true }, encosta(0.6)); },
    ]) {
      const s = new PedrasSoltas();
      passo(s);
      expect(s.vivas).toBe(0);
      expect(s.fatorPasso()).toBe(1);
    }
  });

  it('a pedra assentada no caminho é empurrada de novo, para a frente de quem passa', () => {
    const s = new PedrasSoltas(), chao = encosta(0);
    andar(s, chao, 2);
    parado(s, chao, 2, 3);
    // Fora do chão de pedras nenhuma nasce: o que se mexer já estava lá.
    const antes = centros(s), semNovas = encosta(0, 0);
    for (let x = 2; x >= 0; x -= 0.025) s.passo(DT, { x, z: 0.12, noChao: true }, semNovas);
    parado(s, semNovas, 0, 3);
    const depois = centros(s), mexidas = antes.filter(([x, , z], i) => Math.hypot(depois[i][0] - x, depois[i][2] - z) > 0.05);
    expect(mexidas.length).toBeGreaterThan(2);
    expect(depois.reduce((t, p) => t + p[0], 0)).toBeLessThan(antes.reduce((t, p) => t + p[0], 0));
  });
});

it('MA3b: a cratera aberta sob a pedra assentada a derruba até o fundo', () => {
  const s = new PedrasSoltas();
  andar(s, encosta(0), 2);
  parado(s, encosta(0), 2, 3);
  const n = s.vivas, fundo: ChaoDasPedras = { altura: () => -2, solta: () => 0 };
  parado(s, fundo, 2, 5);
  expect(s.vivas).toBe(n);
  for (const [, y, , r] of centros(s)) expect(y).toBeCloseTo(-2 + r * 0.5, 2);
});

describe('MA3b: o deslizamento', () => {
  it('subindo a encosta solta as pedras escorrem morro abaixo e assentam; descendo ou em encosta mansa, não', () => {
    const s = new PedrasSoltas(), chao = encosta(0.7);
    andar(s, chao, 9);
    expect(s.deslizes).toBeGreaterThanOrEqual(2);
    parado(s, chao, 9, 5);
    expect(s.rolando).toBe(0);
    for (const [x, y, , r] of centros(s)) expect(y).toBeCloseTo(x * 0.7 + r * 0.5, 2);
    const desce = new PedrasSoltas();
    andar(desce, chao, 9, -1);
    expect(desce.deslizes).toBe(0);
    const mansa = new PedrasSoltas();
    andar(mansa, encosta(0.35), 9);
    expect(mansa.deslizes).toBe(0);
  });

  it('o passo atrasa pouco e por pouco tempo', () => {
    const s = new PedrasSoltas(), chao = encosta(0.8);
    const menor = andar(s, chao, 9);
    expect(menor).toBeLessThan(0.75);
    expect(menor).toBeGreaterThanOrEqual(1 - ATRASO_DESLIZE - 1e-9);
    parado(s, chao, 9, DURA_DESLIZE + 0.1);
    expect(s.fatorPasso()).toBe(1);
    // No total: menos de um quinto do tempo da subida.
    const t = new PedrasSoltas();
    let soma = 0, n = 0;
    for (let x = 0; x < 30; x += 1.5 * DT * t.fatorPasso()) { t.passo(DT, { x, z: 0, noChao: true }, chao); soma += t.fatorPasso(); n++; }
    expect(soma / n).toBeGreaterThan(0.8);
  });

  it('nunca passa do teto de pedras, a esquecida some, e o mesmo passo dá o mesmo resultado', () => {
    const [a, b] = [new PedrasSoltas(), new PedrasSoltas()], chao = encosta(0.8);
    andar(a, chao, 40);
    andar(b, chao, 40);
    expect(a.matrizes).toEqual(b.matrizes);
    expect(a.vivas).toBe(MAX_SOLTAS);
    expect(a.matrizes.every(Number.isFinite)).toBe(true);
    parado(a, chao, 40, VIDA_SOLTA + 4);
    expect(a.vivas).toBe(0);
    expect(centros(a)).toEqual([]);
  });
});
