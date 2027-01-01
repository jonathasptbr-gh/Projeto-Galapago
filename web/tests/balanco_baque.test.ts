import { describe, expect, it } from 'vitest';
import corteJson from '../../dados/corte.json';
import { CAMPO, balancar, balancoDe, campoDaMalha, erguer, type Balanco } from '../src/sim/balanco_baque';
import { RECENTE } from '../src/sim/caidos_malha';
import { embaixoDaQueda, type Queda } from '../src/sim/corte';

// VF1 (docs/guias/arvores.md#corte-e-queda): o balanço depois da batida, só a conta.

const DT = 1 / 60;
/** Uma que caiu no plano, com o tronco de `L` m e `raio` m. */
const queda = (L: number, raio: number, desce = 0): Queda => ({ x: 0, z: 0, raio, escala: L / RECENTE.comprimento, rumo: 0, desce, y: 0 });
const plano = { chao: () => 0, noChao: [], caidas: [] };
const deitada = (L: number, raio: number, desce = 0): Balanco => { const q = queda(L, raio, desce); return balancoDe(q, embaixoDaQueda(q, plano)); };
/** Quanto cada parte do tronco anda no balanço inteiro, e o maior e o menor de cada uma. */
function percurso(b: Balanco) {
  const n = b.embaixo.vaos.length, alto = new Array<number>(n).fill(0), baixo = new Array<number>(n).fill(0), quadros: number[][] = [];
  for (let t = 0; t <= b.dura + DT; t += DT) {
    const e = [...erguer(b, Math.min(t, b.dura), new Float32Array(n))];
    quadros.push(e);
    e.forEach((v, i) => { alto[i] = Math.max(alto[i], v); baixo[i] = Math.min(baixo[i], v); });
  }
  return { alto, baixo, quadros };
}
/** Uma copa: pontos em volta do tronco, do meio dele à ponta (u). */
const copa = Float32Array.from(Array.from({ length: 400 }, (_, i) => [3 + (i % 20) * 0.25, 0.05 + ((i * 7) % 23) * 0.12, (((i * 13) % 41) - 20) * 0.11]).flat());

describe('o balanço do baque', () => {
  it('a ponta pula, cada vez menos, e o tronco se curva e assenta; a grossa anda menos que a fina do mesmo tamanho', () => {
    const fina = percurso(deitada(6, 0.07)), grossa = percurso(deitada(6, 0.33)), fim = fina.alto.length - 1;
    expect(fina.alto[fim] / 6).toBeGreaterThan(0.03);
    expect(grossa.alto[fim] / 6).toBeGreaterThan(0.005);
    expect(fina.alto[fim]).toBeGreaterThan(2 * grossa.alto[fim]);
    for (const { alto, baixo } of [fina, grossa]) expect([alto[0], baixo[0]].map(Math.abs)).toEqual([0, 0]);
    const { pulos } = deitada(6, 0.07);
    expect(pulos).toHaveLength(corteJson.balanco.pulos);
    for (const [i, p] of pulos.slice(1).entries()) expect([p.alto < 0.5 * pulos[i].alto, p.dura < pulos[i].dura]).toEqual([true, true]);
  });

  it('do toque ao repouso não há salto: começa e acaba parada no lugar dela, e cada quadro é perto do outro', () => {
    for (const [L, raio] of [[1.5, 0.03], [4, 0.14], [6, 0.07], [12, 0.36], [12, 0.12]]) {
      const b = deitada(L, raio), { quadros } = percurso(b);
      expect(quadros[0].map(Math.abs)).toEqual(quadros[0].map(() => 0));
      expect(quadros.at(-1)!.map(Math.abs)).toEqual(quadros[0].map(() => 0));
      const passo = quadros.slice(1).map((e, n) => Math.max(...e.map((v, i) => Math.abs(v - quadros[n][i]))));
      // (o primeiro pulo da de 12 m sai a uns 5 m/s, um quarto da batida)
      expect(Math.max(...passo)).toBeLessThan(0.1);
      expect(Math.max(...passo.slice(-20))).toBeLessThan(0.0005);
    }
  });

  it('o tronco só desce no que há de vão embaixo: no apoio nada, no meio do vão sim', () => {
    const q = queda(8, 0.15), pedra = { tipo: 'pedra' as const, ax: 5.5, az: 0, bx: 5.5, bz: 0, raio: 0.5, altura: 0.8 };
    const noAr = { ...q, y: 0.7, desce: 0 }, embaixo = embaixoDaQueda(noAr, { ...plano, noChao: [pedra] }), b = balancoDe(noAr, embaixo), { baixo, alto } = percurso(b), n = baixo.length - 1;
    expect(embaixo.apoio * 8).toBeGreaterThan(4.9);
    expect(embaixo.apoio * 8).toBeLessThan(6.1);
    baixo.forEach((v, i) => expect(-v).toBeLessThanOrEqual(corteJson.balanco.desce * embaixo.vaos[i] + 1e-6));
    const meio = Math.round(0.35 * n), noApoio = Math.round(embaixo.apoio * n);
    expect(baixo[meio]).toBeLessThan(-0.03);
    expect(alto[meio]).toBeGreaterThan(0.03);
    expect(baixo[noApoio]).toBeGreaterThan(baixo[meio] / 2);
  });

  it('as folhas seguem balançando depois que o tronco parou, as de longe mais, e nenhuma passa do chão', () => {
    const b = deitada(6, 0.1), escala = b.escala, campo = campoDaMalha(b, copa, escala), v = new Float32Array(copa.length), base = new Float32Array(b.embaixo.vaos.length);
    expect(campo.length).toBe((copa.length / 3) * CAMPO);
    let depois = 0, tronco = 0;
    const anda = new Array<number>(copa.length / 3).fill(0);
    for (let t = 0; t < b.dura; t += DT) {
      balancar(b, t, copa, campo, escala, v);
      erguer(b, t, base);
      for (let i = 0; i < v.length; i += 3) {
        const d = Math.hypot(v[i] - copa[i], v[i + 1] - copa[i + 1], v[i + 2] - copa[i + 2]) * escala;
        anda[i / 3] = Math.max(anda[i / 3], d);
        expect(v[i + 1]).toBeGreaterThan(0.2 * copa[i + 1]);
        if (t > 1.5) depois = Math.max(depois, d);
      }
      if (t > 1.5) tronco = Math.max(tronco, ...base.map(Math.abs));
    }
    expect(depois).toBeGreaterThan(0.03);
    expect(depois).toBeGreaterThan(3 * tronco);
    const longe = (i: number): number => Math.hypot(copa[3 * i + 1], copa[3 * i + 2]), media = (serve: (i: number) => boolean): number => { const l = anda.filter((_, i) => serve(i)); return l.reduce((s, d) => s + d, 0) / l.length; };
    expect(media((i) => longe(i) > 2)).toBeGreaterThan(1.5 * media((i) => longe(i) < 0.8));
    // No fim é a própria deitada, número por número.
    balancar(b, b.dura, copa, campo, escala, v);
    expect([...v]).toEqual([...copa]);
  });

  it('a que fica quase a prumo no barranco não pula', () => {
    expect(percurso(deitada(6, 0.07, 1.5)).alto.at(-1)!).toBeLessThan(0.1 * percurso(deitada(6, 0.07)).alto.at(-1)!);
  });
});
