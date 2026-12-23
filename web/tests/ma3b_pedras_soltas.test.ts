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

  it.each([[1, 0], [0, 1], [-0.6, 0.8]])('em qualquer rumo (%f, %f) as do deslizamento param abaixo de onde estavam, e são um punhado', (rx, rz) => {
    const s = new PedrasSoltas(), chao: ChaoDasPedras = { altura: (x, z) => 0.7 * (x * rx + z * rz), solta: () => 1 };
    let u = 0, antes = 0;
    const passo = (): void => { antes = s.vivas; u += 1.5 * DT; s.passo(DT, { x: u * rx, z: u * rz, noChao: true }, chao); };
    while (!s.deslizes && u < 9) passo();
    expect(s.deslizes).toBe(1);
    expect(s.vivas - antes).toBeGreaterThanOrEqual(11);
    const ao = (p: [number, number, number, number]): number => p[0] * rx + p[2] * rz;
    const no = centros(s), ultimas = no.slice(-(s.vivas - antes));
    for (let t = 0; t < 5; t += DT) s.passo(DT, { x: u * rx, z: u * rz, noChao: true }, chao);
    const fim = centros(s).slice(-ultimas.length), media = (v: typeof fim): number => v.reduce((a, p) => a + ao(p), 0) / v.length;
    expect(media(ultimas) - media(fim)).toBeGreaterThan(0.6);
    expect(media(ultimas) - media(fim)).toBeLessThan(5);
    // Rolando: o giro mudou.
    expect(s.rolando).toBe(0);
  });

  it('a encosta sozinha puxa as pedras para baixo, e elas giram ao rolar', () => {
    // A mesma caminhada de lado no plano e na encosta: os mesmos chutes, só a encosta muda.
    const meioX = (t: number): number => {
      const s = new PedrasSoltas(), chao = encosta(t);
      for (let z = 0; z < 5; z += 0.025) s.passo(DT, { x: 0, z, noChao: true }, chao);
      for (let q = 0; q < 4; q += DT) s.passo(DT, { x: 0, z: 5, noChao: true }, chao);
      return centros(s).reduce((a, p) => a + p[0], 0) / s.vivas;
    };
    expect(meioX(0.7)).toBeLessThan(meioX(0) - 0.12);
    const s = new PedrasSoltas(), chao = encosta(0), eixo = (): number[] => Array.from(s.matrizes.subarray(0, 3));
    for (let z = 0; z < 0.26; z += 0.025) s.passo(DT, { x: 0, z, noChao: true }, chao);
    const antes = eixo(), r = Math.hypot(...antes);
    for (let q = 0; q < 2; q += DT) s.passo(DT, { x: 0, z: 0.26, noChao: true }, chao);
    expect(antes.reduce((a, v, i) => a + v * eixo()[i], 0) / (r * r)).toBeLessThan(0.99);
  });

  it('com quadro lento a pedra não atravessa a encosta íngreme nem explode, e some encolhendo', () => {
    const s = new PedrasSoltas(), chao = encosta(1);
    for (let x = 0; x < 9; x += 0.15) {
      s.passo(0.1, { x, z: 0, noChao: true }, chao);
      for (const [px, py, , r] of centros(s)) expect(py).toBeGreaterThan(px + r * 0.5 - 0.02);
    }
    for (let t = 0; t < 8; t += 0.1) s.passo(0.1, { x: 9, z: 0, noChao: true }, chao);
    expect(s.rolando).toBe(0);
    const cheio = centros(s).reduce((a, p) => Math.max(a, p[3]), 0);
    let meio = 0;
    for (let t = 0; t < VIDA_SOLTA && s.vivas; t += 0.1) {
      s.passo(0.1, { x: 9, z: 0, noChao: true }, chao);
      const maior = centros(s).reduce((a, p) => Math.max(a, p[3]), 0);
      if (maior > 0 && maior < 0.6 * cheio) meio++;
    }
    expect(meio).toBeGreaterThan(1);
  });

  it('a subida contada fora do chão de pedras não vale: o deslizamento recomeça do zero', () => {
    const s = new PedrasSoltas();
    // Trechos de 1,2 u de pedra (menos que o mínimo entre dois deslizamentos) separados por gramado.
    const chao: ChaoDasPedras = { altura: (x) => x * 0.8, solta: (x) => (x % 1.6 < 1.2 ? 1 : 0) };
    andar(s, chao, 20);
    expect(s.deslizes).toBe(0);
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
