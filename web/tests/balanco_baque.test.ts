import { describe, expect, it } from 'vitest';
import corteJson from '../../dados/corte.json';
import { CAMPO, LADOS, balancar, balancoDe, campoDaMalha, erguer, type Balanco } from '../src/sim/balanco_baque';
import { RECENTE } from '../src/sim/caidos_malha';
import { vetorNoMundo } from '../src/sim/arvore_deitada';
import { Cortes, embaixoDaQueda, troncoCortado, type Golpe, type Queda } from '../src/sim/corte';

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

  it('sem vão embaixo o tronco quase não desce, por mais que se curve; a pedra e a outra cortada tiram o vão, e ela mesma não conta', () => {
    const seco = { ...deitada(8, 0.15), embaixo: { ...deitada(8, 0.15).embaixo, vaos: new Array<number>(37).fill(0.02) } };
    expect(Math.min(...percurso(seco).baixo)).toBeGreaterThan(-0.02);
    const q = { ...queda(8, 0.15), y: 1 }, pedra = { tipo: 'pedra' as const, ax: 4, az: 0, bx: 4, bz: 0, raio: 0.5, altura: 0.8 }, livre = embaixoDaQueda(q, plano), comPedra = embaixoDaQueda(q, { ...plano, noChao: [pedra] });
    expect(livre.vaos[18] - comPedra.vaos[18]).toBeCloseTo(0.8, 6);
    expect(comPedra.vaos[9]).toBe(livre.vaos[9]);
    // A primeira cai ao longo de +X; a outra, de través no meio dela.
    const c = new Cortes(), emVolta = { ...plano, arvores: [] }, golpe = (x0: number, z0: number, x1: number, z1: number): Golpe => ({ x0, z0, x1, z1, meia: 0.1, forca: 99 });
    const dela = c.golpear({ x: 0, z: 0, altura: 8, raio: 0.15 }, golpe(-1, 0, 0.2, 0), emVolta)!, noAr = { ...dela, y: 1 };
    expect(c.embaixo(noAr, plano)).toEqual(embaixoDaQueda(noAr, plano));
    c.golpear({ x: 3, z: -2, altura: 8, raio: 0.15 }, golpe(3, -3, 3, -1.8), emVolta);
    expect(Math.min(...c.embaixo(noAr, plano).vaos.slice(8, 30))).toBeLessThan(Math.min(...embaixoDaQueda(noAr, plano).vaos.slice(8, 30)) - 0.1);
  });

  it('na encosta de lado e na lombada, a folha que estava fora do chão não entra nele', () => {
    for (const rumo of [0, 0.7, 2.5, -1.9]) for (const desce of [0, 0.3]) for (const sobe of [0.35, -0.35]) {
      const q = { ...queda(6, 0.1, desce), rumo }, { giro, inclina } = troncoCortado(q, ''), lado = (x: number, z: number): number => -x * Math.sin(rumo) + z * Math.cos(rumo), aoLongo = (x: number, z: number): number => x * Math.cos(rumo) + z * Math.sin(rumo);
      // O plano da deitada, mais a rampa de lado.
      const chao = (x: number, z: number): number => sobe * lado(x, z) - Math.tan(desce) * aoLongo(x, z), b = balancoDe(q, embaixoDaQueda(q, { ...plano, chao })), campo = campoDaMalha(b, copa, b.escala), v = new Float32Array(copa.length);
      const folga = (p: Float32Array, i: number): number => { const [x, y, z] = vetorNoMundo([p[i], p[i + 1], p[i + 2]], giro, q.escala, inclina as number[]); return q.y + y - chao(x, z); };
      let fora = 0, desceu = 0;
      for (let t = 0; t < b.dura; t += 1 / 30) {
        balancar(b, t, copa, campo, b.escala, v);
        for (let i = 0; i < v.length; i += 3) {
          const antes = folga(copa, i);
          if (antes <= 0) continue;
          fora++;
          desceu = Math.max(desceu, copa[i + 1] - v[i + 1]);
          expect(folga(v, i), `${rumo} ${desce} ${sobe} ${t}`).toBeGreaterThan(-0.12);
        }
      }
      expect(fora).toBeGreaterThan(1000);
      expect(desceu).toBeGreaterThan(0.05);
    }
  });

  it('o chão se lê entre o tronco e a beira da copa: na lombada ao lado dele a folha para, e do outro lado desce', () => {
    const q = queda(6, 0.1), lombada = (_x: number, z: number): number => Math.max(0, 0.6 - Math.abs(z - (LADOS.ate / 2) * q.escala)), b = balancoDe(q, embaixoDaQueda(q, { ...plano, chao: lombada })), v = Float32Array.from([1, -1].flatMap((lado) => [4, 0.6 / q.escala, (lado * LADOS.ate) / 2]));
    const campo = campoDaMalha(b, v, b.escala);
    expect(campo[1]).toBeLessThan(0.01);
    expect(campo[CAMPO + 1]).toBeGreaterThan(0.3);
  });

  it('a árvore muito comprida anda mais que a média, mas menos do que o tamanho pede', () => {
    const [media, comprida] = [deitada(6, 0.15), deitada(16, 0.4)].map((b) => percurso(b).alto.at(-1)!);
    expect(comprida).toBeGreaterThan(media);
    expect(comprida).toBeLessThan(2 * media);
    expect(deitada(16, 0.4).curva).toBeLessThan(2 * deitada(6, 0.15).curva);
  });

  it('a ponta em balanço depois do apoio vai para o outro lado do meio, e é ela que mais anda', () => {
    const b = { ...deitada(8, 0.15), embaixo: { ...deitada(8, 0.15).embaixo, vaos: new Array<number>(37).fill(3), apoio: 0.5 } }, { quadros } = percurso(b), depois = quadros.slice(Math.ceil(b.pulos.reduce((s, p) => s + p.dura, 0) / DT) + 1);
    let opostos = 0;
    for (const e of depois) {
      if (Math.abs(e[9]) < 0.005) continue;
      opostos++;
      expect(Math.sign(e[36])).toBe(-Math.sign(e[9]));
      expect(Math.abs(e[36])).toBeGreaterThan(Math.abs(e[24]));
    }
    expect(opostos).toBeGreaterThan(20);
  });

  it('as folhas seguem balançando depois que o tronco parou, as de longe mais, e nenhuma passa do chão', () => {
    const b = deitada(6, 0.1), escala = b.escala, campo = campoDaMalha(b, copa, escala), v = new Float32Array(copa.length), base = new Float32Array(b.embaixo.vaos.length);
    expect(campo.length).toBe((copa.length / 3) * CAMPO);
    let depois = 0, tronco = 0, aoLongo = 0;
    const anda = new Array<number>(copa.length / 3).fill(0);
    for (let t = 0; t < b.dura; t += DT) {
      balancar(b, t, copa, campo, escala, v);
      erguer(b, t, base);
      for (let i = 0; i < v.length; i += 3) {
        const d = Math.hypot(v[i] - copa[i], v[i + 1] - copa[i + 1], v[i + 2] - copa[i + 2]) * escala;
        anda[i / 3] = Math.max(anda[i / 3], d);
        aoLongo = Math.max(aoLongo, Math.abs(v[i] - copa[i]) * escala);
        expect(v[i + 1]).toBeGreaterThan(0.2 * copa[i + 1]);
        if (t > 1.5) depois = Math.max(depois, d);
      }
      if (t > 1.5) tronco = Math.max(tronco, ...base.map(Math.abs));
    }
    expect(aoLongo).toBeGreaterThan(0.02);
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
