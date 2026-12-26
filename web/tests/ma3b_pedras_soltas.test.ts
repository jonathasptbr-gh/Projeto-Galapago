import { describe, expect, it } from 'vitest';
import { ATRASO_DESLIZE, DURA_DESLIZE, MAX_SOLTAS, PedrasSoltas, VIDA_SOLTA, type ChaoDasPedras } from '../src/sim/pedras_soltas';

const DT = 1 / 60;
/** Encosta que sobe em +x com a tangente `t`. */
const encosta = (t: number, solta = 1): ChaoDasPedras => ({ altura: (x) => x * t, solta: () => solta });
/** O passo dela em `p`, no rumo `(rx, rz)`: uma pata toca o chão a cada 0,2 u andado, de um lado e do outro. */
class Marcha {
  private falta = 0;
  private lado = 1;
  constructor(private readonly s: PedrasSoltas, private readonly chao: ChaoDasPedras, private readonly rx = 1, private readonly rz = 0) {}
  /** Um quadro no ponto a `u` do começo, `d` u depois do anterior. */
  quadro(u: number, d: number, dt = DT, noChao = true): void {
    const x = u * this.rx, z = u * this.rz, patas: Array<{ x: number; z: number }> = [];
    if ((this.falta += d) >= 0.2) {
      this.falta = 0;
      this.lado *= -1;
      if (noChao) patas.push({ x: x - this.rz * 0.06 * this.lado, z: z + this.rx * 0.06 * this.lado });
    }
    this.s.passo(dt, { x, z, noChao, patas }, this.chao);
  }
}
/** Anda `u` unidades em `rumo` a `v` u/s; devolve o menor fator do passo no caminho. */
function andar(s: PedrasSoltas, chao: ChaoDasPedras, u: number, rumo = 1, v = 1.5): number {
  const m = new Marcha(s, chao, rumo);
  let menor = 1;
  for (let x = 0; x <= u; x += v * DT) {
    m.quadro(x, v * DT);
    menor = Math.min(menor, s.fatorPasso());
  }
  return menor;
}
const parado = (s: PedrasSoltas, chao: ChaoDasPedras, x: number, seg: number): void => {
  for (let t = 0; t < seg; t += DT) s.passo(DT, { x, z: 0, noChao: true, patas: [] }, chao);
};
const centros = (s: PedrasSoltas): Array<[number, number, number, number]> => {
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < MAX_SOLTAS; i++) {
    const m = s.matrizes.subarray(i * 16, i * 16 + 16), tam = Math.hypot(m[0], m[1], m[2]);
    if (tam > 0) out.push([m[12], m[13], m[14], tam]);
  }
  return out;
};

describe('MA3b: o cascalho que a pata joga', () => {
  it('o quadro em que ela pousa não é passo: a pata dele não joga pedra, a do seguinte joga', () => {
    const s = new PedrasSoltas(3), chao = encosta(0), v = 4 * DT;
    s.passo(DT, { x: 0, z: 0, noChao: false, patas: [] }, chao);
    s.passo(DT, { x: v, z: 0, noChao: true, patas: [{ x: v, z: 0 }] }, chao);
    expect(centros(s)).toHaveLength(0);
    s.passo(DT, { x: 2 * v, z: 0, noChao: true, patas: [{ x: 2 * v, z: 0 }] }, chao);
    expect(centros(s).length).toBeGreaterThan(0);
  });

  /** Uma pata toca o chão em (0, 0) com ela a `v` u/s no rumo dado; devolve quanto cada pedra andou ao longo e de lado, e quanto levou até todas pararem. */
  const umaPata = (v: number, rx: number, rz: number, semente: number, t = 0): { ao: number[]; lado: number[]; seg: number; alto: number } => {
    const s = new PedrasSoltas(semente), chao = encosta(t), d = v * DT;
    s.passo(DT, { x: -rx * d, z: -rz * d, noChao: true, patas: [] }, chao);
    s.passo(DT, { x: 0, z: 0, noChao: true, patas: [{ x: 0, z: 0 }] }, chao);
    let seg = DT, alto = 0;
    while (s.rolando && seg < 5) {
      s.passo(DT, { x: 0, z: 0, noChao: true, patas: [] }, chao);
      alto = Math.max(alto, ...centros(s).map((p) => p[1] - t * p[0]));
      seg += DT;
    }
    const ps = centros(s);
    return { ao: ps.map((p) => p[0] * rx + p[2] * rz), lado: ps.map((p) => Math.abs(p[2] * rx - p[0] * rz)), seg, alto };
  };
  const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  const muitas = (v: number, rx = 1, rz = 0, t = 0): { ao: number[]; lado: number[]; seg: number; alto: number; n: number } => {
    const todas = Array.from({ length: 60 }, (_, i) => umaPata(v, rx, rz, i + 1, t));
    return { ao: todas.flatMap((t) => t.ao), lado: todas.flatMap((t) => t.lado), seg: Math.max(...todas.map((t) => t.seg)), alto: Math.max(...todas.map((t) => t.alto)), n: todas.reduce((a, t) => a + t.ao.length, 0) / 60 };
  };

  it.each([[1, 0], [0, -1], [-0.6, 0.8]])('correndo no rumo (%f, %f), quase todas vão para trás do passo, com pouca abertura', (rx, rz) => {
    const { ao, lado } = muitas(5.5, rx, rz);
    expect(ao.filter((a) => a < -0.1).length / ao.length).toBeGreaterThan(0.95);
    expect(media(lado)).toBeLessThan(0.45 * -media(ao));
    expect(-media(ao)).toBeGreaterThan(0.35);
    expect(Math.min(...ao)).toBeGreaterThan(-2);
  });

  it('é um chute seco: todas param em menos de 1 s, e ficam onde pararam', () => {
    expect(muitas(5.5).seg).toBeLessThan(1);
    expect(muitas(1.3).seg).toBeLessThan(0.5);
    const s = new PedrasSoltas(), chao = encosta(0);
    andar(s, chao, 4, 1, 5.5);
    parado(s, chao, 4, 1);
    expect(s.rolando).toBe(0);
    const antes = centros(s);
    expect(antes.length).toBeGreaterThan(20);
    parado(s, chao, 4, 6);
    expect(centros(s)).toEqual(antes);
    for (const [, y, , r] of antes) expect(y).toBeCloseTo(r * 0.5, 2);
  });

  it('subindo a encosta ela desce mais do que no plano, mas continua rente e para logo', () => {
    const plano = muitas(3.4), sobe = muitas(3.4, 1, 0, 0.6), ingreme = muitas(3.4, 1, 0, 0.9), desce = muitas(3.4, -1, 0, 0.6);
    expect(-media(sobe.ao)).toBeGreaterThan(1.1 * -media(plano.ao));
    expect(-media(desce.ao)).toBeLessThan(-media(plano.ao));
    for (const c of [sobe, ingreme, desce]) {
      expect(c.seg).toBeLessThan(1);
      expect(c.alto).toBeLessThan(1.5 * plano.alto);
    }
  });

  it('a pedra que bate num degrau não voa', () => {
    // Um barranco de 2 u logo atrás da pata.
    const chao: ChaoDasPedras = { altura: (x) => (x > -0.25 ? 0 : Math.min(2, (-0.25 - x) * 12)), solta: () => 1 };
    let alto = 0;
    for (let k = 1; k <= 80; k++) {
      const s = new PedrasSoltas(k);
      s.passo(DT, { x: -0.09, z: 0, noChao: true, patas: [] }, chao);
      s.passo(DT, { x: 0, z: 0, noChao: true, patas: [{ x: 0, z: 0 }] }, chao);
      for (let q = 0; q < 3; q += DT) {
        s.passo(DT, { x: 0, z: 0, noChao: true, patas: [] }, chao);
        for (const [x, y] of centros(s)) alto = Math.max(alto, y - chao.altura(x, 0));
      }
      expect(s.rolando).toBe(0);
    }
    expect(alto).toBeLessThan(0.5);
  });

  it('a que sai da fresta não atravessa a laje ao lado: bate na beira ou para em cima', () => {
    // Fresta de 1,2 u entre duas lajes 0,5 u mais altas.
    const fresta: ChaoDasPedras = { altura: (x) => (Math.abs(x) < 0.6 ? 0 : 0.5), solta: (x) => (Math.abs(x) < 0.6 ? 1 : 0) };
    let paradas = 0;
    for (let k = 0; k < 6; k++) {
      const s = new PedrasSoltas(), m = new Marcha(s, fresta, Math.cos(k), Math.sin(k));
      for (let u = -1.5; u < 1.5; u += 3 * DT) m.quadro(u, 3 * DT);
      parado(s, fresta, 1.6, 2);
      for (const [x, y, , tam] of centros(s)) {
        paradas++;
        expect(y).toBeGreaterThan(fresta.altura(x, 0));
        expect(y).toBeLessThan(fresta.altura(x, 0) + tam + 0.02);
      }
    }
    expect(paradas).toBeGreaterThan(5);
  });

  it('correndo sem parar, nenhuma some de uma vez: a que vai dar lugar encolhe antes', () => {
    const s = new PedrasSoltas(), chao = encosta(0), m = new Marcha(s, chao);
    let antes = new Float32Array(s.matrizes);
    const tamanho = (q: Float32Array, i: number): number => Math.hypot(q[i], q[i + 1], q[i + 2]);
    for (let x = 0; x < 45; x += 0.09) {
      m.quadro(x, 0.09);
      for (let i = 0; i < antes.length; i += 16) if (Math.hypot(s.matrizes[i + 12] - antes[i + 12], s.matrizes[i + 14] - antes[i + 14]) > 1) expect(tamanho(antes, i)).toBeLessThan(0.006);
      antes = new Float32Array(s.matrizes);
    }
    expect(s.vivas).toBeGreaterThan(60);
  });

  it('a pata só joga a pedra que está ao alcance dela', () => {
    const s = new PedrasSoltas(), chao = encosta(0);
    andar(s, chao, 2, 1, 5.5);
    parado(s, chao, 2, 1);
    const antes = centros(s);
    // Uma pata só, fora do chão de pedras: nenhuma nasce.
    const nua = encosta(0, 0), [alvo] = antes;
    s.passo(DT, { x: alvo[0] - 0.09, z: alvo[2], noChao: true, patas: [] }, nua);
    s.passo(DT, { x: alvo[0], z: alvo[2], noChao: true, patas: [{ x: alvo[0], z: alvo[2] }] }, nua);
    parado(s, nua, alvo[0], 1);
    const perto = (p: [number, number, number, number]): boolean => Math.hypot(p[0] - alvo[0], p[2] - alvo[2]) < 0.14;
    centros(s).forEach((p, i) => { if (!perto(antes[i])) expect(p).toEqual(antes[i]); });
    expect(antes.filter((p) => !perto(p)).length).toBeGreaterThan(5);
    expect(centros(s)[0]).not.toEqual(alvo);
  });

  it('a velocidade só cai depois da saída, com no máximo dois quiques', () => {
    const s = new PedrasSoltas(), chao = encosta(0);
    s.passo(DT, { x: -0.1, z: 0, noChao: true, patas: [] }, chao);
    s.passo(DT, { x: 0, z: 0, noChao: true, patas: [{ x: 0, z: 0 }] }, chao);
    expect(s.vivas).toBeGreaterThan(1);
    let antes = centros(s);
    const vel = antes.map(() => Infinity), quiques = antes.map(() => 0), descia = antes.map(() => false);
    while (s.rolando) {
      s.passo(DT, { x: 0, z: 0, noChao: true, patas: [] }, chao);
      const agora = centros(s);
      agora.forEach((p, i) => {
        const v = Math.hypot(p[0] - antes[i][0], p[2] - antes[i][2]), dy = p[1] - antes[i][1];
        expect(v).toBeLessThan(vel[i] + 1e-6);
        vel[i] = v;
        if (dy > 1e-6 && descia[i]) quiques[i]++;
        descia[i] = dy < -1e-6;
      });
      antes = agora;
    }
    expect(Math.max(...quiques)).toBeLessThanOrEqual(2);
  });

  it('mais força e mais pedra correndo, pouca andando; a destacada é rara e anda menos que a miúda', () => {
    const corre = muitas(5.5), anda = muitas(1.3);
    expect(corre.n).toBeGreaterThan(3 * anda.n);
    expect(anda.n).toBeGreaterThan(0.2);
    expect(-media(corre.ao)).toBeGreaterThan(3 * -media(anda.ao));
    expect(corre.alto).toBeGreaterThan(anda.alto);
    const s = new PedrasSoltas(), chao = encosta(0), miudas: number[] = [], grandes: number[] = [];
    for (let k = 1; k <= 300; k++) {
      const p = new PedrasSoltas(k);
      p.passo(DT, { x: -0.09, z: 0, noChao: true, patas: [] }, chao);
      p.passo(DT, { x: 0, z: 0, noChao: true, patas: [{ x: 0, z: 0 }] }, chao);
      parado(p, chao, 0, 1);
      for (const [x, , , r] of centros(p)) (r > 0.04 ? grandes : miudas).push(-x);
    }
    expect(s.vivas).toBe(0);
    expect(grandes.length).toBeGreaterThan(5);
    expect(grandes.length / miudas.length).toBeLessThan(0.05);
    expect(media(grandes)).toBeLessThan(0.5 * media(miudas));
    expect(media(grandes)).toBeGreaterThan(0.02);
  });

  it('parada, no ar, fora da pedra ou num teleporte, nada se mexe', () => {
    for (const passo of [
      (s: PedrasSoltas) => { for (let i = 0; i < 90; i++) s.passo(DT, { x: 0, z: 0, noChao: true, patas: [{ x: 0, z: 0 }] }, encosta(0.6)); },
      (s: PedrasSoltas) => { for (let x = 0; x < 4; x += 0.03) s.passo(DT, { x, z: 0, noChao: false, patas: [] }, encosta(0.6)); },
      (s: PedrasSoltas) => { andar(s, encosta(0.6, 0), 4); },
      (s: PedrasSoltas) => { for (let i = 0; i < 9; i++) s.passo(DT, { x: i * 30, z: 0, noChao: true, patas: [{ x: i * 30, z: 0 }] }, encosta(0.6)); },
    ]) {
      const s = new PedrasSoltas();
      passo(s);
      expect(s.vivas).toBe(0);
      expect(s.fatorPasso()).toBe(1);
    }
  });

  it('a pedra que já estava no chão é jogada de novo, para trás de quem passa', () => {
    const s = new PedrasSoltas(), chao = encosta(0);
    andar(s, chao, 2, 1, 5.5);
    parado(s, chao, 2, 1);
    // Fora do chão de pedras nenhuma nasce: o que se mexer já estava lá. Ela volta, e trás agora é +x.
    const antes = centros(s), volta = new Marcha(s, encosta(0, 0), -1);
    for (let u = -2; u < 1; u += 0.08) volta.quadro(u, 0.08);
    parado(s, encosta(0, 0), -1, 1);
    const anda = centros(s).map((p, i) => p[0] - antes[i][0]).filter((d) => Math.abs(d) > 0.02);
    expect(anda.length).toBeGreaterThan(2);
    expect(Math.min(...anda)).toBeGreaterThan(0);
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
    const m = new Marcha(s, chao, rx, rz);
    let u = 0, antes = 0;
    const passo = (): void => { antes = s.vivas; u += 1.5 * DT; m.quadro(u, 1.5 * DT); };
    while (!s.deslizes && u < 9) passo();
    expect(s.deslizes).toBe(1);
    expect(s.vivas - antes).toBeGreaterThanOrEqual(5);
    expect(s.vivas - antes).toBeLessThanOrEqual(12);
    const ao = (p: [number, number, number, number]): number => p[0] * rx + p[2] * rz;
    const no = centros(s), ultimas = no.slice(-(s.vivas - antes));
    for (let t = 0; t < 5; t += DT) s.passo(DT, { x: u * rx, z: u * rz, noChao: true, patas: [] }, chao);
    const fim = centros(s).slice(-ultimas.length), media = (v: typeof fim): number => v.reduce((a, p) => a + ao(p), 0) / v.length;
    expect(media(ultimas) - media(fim)).toBeGreaterThan(0.25);
    expect(media(ultimas) - media(fim)).toBeLessThan(5);
    expect(s.rolando).toBe(0);
  });

  it('a encosta sozinha puxa as pedras para baixo, e elas giram ao rolar', () => {
    // A mesma caminhada de lado no plano e na encosta: os mesmos chutes, só a encosta muda.
    const meioX = (t: number): number => {
      const s = new PedrasSoltas(), chao = encosta(t);
      const m = new Marcha(s, chao, 0, 1);
      for (let z = 0; z < 5; z += 0.08) m.quadro(z, 0.08);
      for (let q = 0; q < 2; q += DT) s.passo(DT, { x: 0, z: 5, noChao: true, patas: [] }, chao);
      return centros(s).reduce((a, p) => a + p[0], 0) / s.vivas;
    };
    expect(meioX(0.7)).toBeLessThan(meioX(0) - 0.05);
    const s = new PedrasSoltas(), chao = encosta(0), eixo = (): number[] => Array.from(s.matrizes.subarray(0, 3));
    s.passo(DT, { x: 0, z: -0.08, noChao: true, patas: [] }, chao);
    s.passo(DT, { x: 0, z: 0, noChao: true, patas: [{ x: 0, z: 0 }] }, chao);
    const antes = eixo(), r = Math.hypot(...antes);
    for (let q = 0; q < 2; q += DT) s.passo(DT, { x: 0, z: 0, noChao: true, patas: [] }, chao);
    expect(antes.reduce((a, v, i) => a + v * eixo()[i], 0) / (r * r)).toBeLessThan(0.99);
  });

  it('com quadro lento a pedra não atravessa a encosta íngreme nem explode, e some encolhendo', () => {
    const s = new PedrasSoltas(), chao = encosta(1);
    const m = new Marcha(s, chao);
    for (let x = 0; x < 9; x += 0.15) {
      m.quadro(x, 0.15, 0.1);
      for (const [px, py, , r] of centros(s)) expect(py).toBeGreaterThan(px + r * 0.5 - 0.02);
    }
    for (let t = 0; t < 8; t += 0.1) s.passo(0.1, { x: 9, z: 0, noChao: true, patas: [] }, chao);
    expect(s.rolando).toBe(0);
    const cheio = centros(s).reduce((a, p) => Math.max(a, p[3]), 0);
    let meio = 0;
    for (let t = 0; t < VIDA_SOLTA && s.vivas; t += 0.1) {
      s.passo(0.1, { x: 9, z: 0, noChao: true, patas: [] }, chao);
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
    for (let x = 0; x < 30; x += 1.5 * DT * t.fatorPasso()) { t.passo(DT, { x, z: 0, noChao: true, patas: [] }, chao); soma += t.fatorPasso(); n++; }
    expect(soma / n).toBeGreaterThan(0.8);
  });

  it('nunca passa do teto de pedras, a esquecida some, e o mesmo passo dá o mesmo resultado', () => {
    const [a, b] = [new PedrasSoltas(), new PedrasSoltas()], chao = encosta(0.8);
    andar(a, chao, 40);
    andar(b, chao, 40);
    expect(a.matrizes).toEqual(b.matrizes);
    expect(a.vivas).toBeLessThanOrEqual(MAX_SOLTAS);
    expect(a.vivas).toBeGreaterThan(MAX_SOLTAS / 2);
    expect(a.matrizes.every(Number.isFinite)).toBe(true);
    parado(a, chao, 40, VIDA_SOLTA + 4);
    expect(a.vivas).toBe(0);
    expect(centros(a)).toEqual([]);
  });
});
