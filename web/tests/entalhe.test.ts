import { describe, expect, it } from 'vitest';
import { malhaDoToco, malhaDoTroncoCortado, malhaEntalhada, vestirEmPe } from '../src/sim/arvore_cortada';
import { alturaDoTeto, fusteEm, tetosDoEntalhe, type Entalhe } from '../src/sim/entalhe';
import { medidaCortada } from '../src/sim/flora_plano';
import { Rng } from '../src/sim/rng';
import { floraDoJogo } from './apoio/flora';

// VF1e (docs/guias/arvores.md#corte-e-queda): um corte só por árvore, que os golpes aprofundam até derrubar.

const ASSET = floraDoJogo(), TRONCOS = Object.keys(ASSET.meshes).filter((n) => /^Troncos_[A-Z]\w*_\d$/.test(n) && medidaCortada(ASSET, n));
const UM = [{ x: 0, z: 0, r: 0.2 }], RAIO = 0.4;
const golpes = (...rumos: number[]): Entalhe[] => rumos.map((r) => [r, 0.11]);
/** A parte do disco que o corte já abriu. */
function aberto(tetos: ReturnType<typeof tetosDoEntalhe>, { x, z, r } = UM[0]): number {
  let n = 0, total = 0;
  for (let i = -20; i <= 20; i++) for (let k = -20; k <= 20; k++) if (Math.hypot(i, k) <= 20) { total++; if (alturaDoTeto(tetos, x + (i / 20) * r, z + (k / 20) * r) > 1e-9) n++; }
  return n / total;
}

describe('o corte', () => {
  it('cada golpe do mesmo lado, mesmo um pouco torto, vai mais fundo no mesmo corte; de pé ele não atravessa, e ao cair atravessa', () => {
    const r = new Rng(7);
    for (let caso = 0; caso < 40; caso++) {
      const de = r.range(-3, 3), rumos = Array.from({ length: 3 }, () => de + r.range(-0.3, 0.3)), giro = r.range(0, 6);
      let antes = 0;
      for (let n = 1; n <= 3; n++) {
        const agora = aberto(tetosDoEntalhe(golpes(...rumos.slice(0, n)), RAIO, giro, UM));
        expect(agora).toBeGreaterThan(antes + 0.1);
        antes = agora;
      }
      expect(antes).toBeLessThan(0.97);
      expect(aberto(tetosDoEntalhe(golpes(...rumos), RAIO, giro, UM, true))).toBeGreaterThan(0.97);
    }
  });

  it('a boca fica do lado de onde o golpe veio; o lado oposto abre o dele na mesma altura, e os dois se encontram no meio', () => {
    for (const giro of [0, 1.3, 4]) for (const rumo of [0.3, 2.5, -2]) {
      // No espaço da malha, girada de `giro`.
      const lado = (a: number, d: number): [number, number] => { const [x, z] = [Math.cos(a) * d, Math.sin(a) * d]; return [x * Math.cos(giro) - z * Math.sin(giro), x * Math.sin(giro) + z * Math.cos(giro)]; };
      const um = tetosDoEntalhe(golpes(rumo), RAIO, giro, UM), dois = tetosDoEntalhe(golpes(rumo, rumo + Math.PI), RAIO, giro, UM);
      expect(alturaDoTeto(um, ...lado(rumo + Math.PI, 0.19))).toBeGreaterThan(0.03);
      expect(alturaDoTeto(um, ...lado(rumo, 0.19))).toBe(0);
      expect(alturaDoTeto(dois, ...lado(rumo, 0.19))).toBeCloseTo(alturaDoTeto(um, ...lado(rumo + Math.PI, 0.19)), 6);
      expect(alturaDoTeto(dois, 0, 0)).toBe(0);
      expect(aberto(tetosDoEntalhe(golpes(rumo, rumo + Math.PI), RAIO, giro, UM, true))).toBeGreaterThan(0.95);
    }
  });
});

describe.each(TRONCOS)('%s entalhado', (nome) => {
  const m = medidaCortada(ASSET, nome)!, tronco = ASSET.meshes[nome] as { v: number[]; c: string[] }, raio = 3 * 0.11;
  const pontos = (v: ArrayLike<number>): number[][] => Array.from({ length: v.length / 3 }, (_, i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]);

  it('o que se abriu está vazio, e fora dali o tronco segue inteiro, do chão à copa, com o toco que ele vai deixar', () => {
    for (const rumos of [[0.4], [0.4, 0.5], [1, 1 + Math.PI], [0, 1.6]]) {
      const tetos = tetosDoEntalhe(golpes(...rumos), raio, 0.7, m.discos), { v, c } = malhaEntalhada(tronco, m, tetos), toco = malhaDoToco(tronco, m), R = Math.max(...m.discos.map((d) => d.r));
      expect(v.every(Number.isFinite)).toBe(true);
      expect(v.length).toBe(c.length * 3);
      expect(v.slice(0, toco.v.length)).toEqual(toco.v);
      for (const [x, y, z] of pontos(v)) {
        const alto = y - m.corte, teto = alturaDoTeto(tetos, x, z);
        // (a peça de dentro do tronco anda um pouco menos que a casca)
        if (m.discos.some((d) => Math.hypot(x - d.x, z - d.z) < 1.01 * d.r) && alto > 1e-6) expect(alto).toBeGreaterThan(teto - 0.05 * R);
      }
      // Nada acima do corte se perde: cada vértice da árvore longe dele está lá.
      const tem = new Set(pontos(v).map((p) => p.map((q) => q.toFixed(5)).join()));
      for (const p of pontos(tronco.v)) if (p[1] > m.corte + 3 * R) expect(tem.has(p.map((q) => q.toFixed(5)).join())).toBe(true);
    }
  });

  it('a face do corte tem a grossura do tronco na altura dela, de pé e ao tombar: nenhuma aba passa da casca', () => {
    // A casca inteira: o mais longe do meio do fuste, em cada rumo, na altura `y`.
    const fora = (v: ArrayLike<number>, y: number, d: { x: number; z: number; r: number }): number => {
      let r = 0;
      for (let t = 0; t < v.length; t += 9) for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
        const ya = v[t + a + 1] - y, yb = v[t + b + 1] - y;
        if (ya > 0 === yb > 0) continue;
        const u = ya / (ya - yb), q = Math.hypot(v[t + a] + (v[t + b] - v[t + a]) * u - d.x, v[t + a + 2] + (v[t + b + 2] - v[t + a + 2]) * u - d.z);
        if (q < 1.4 * d.r) r = Math.max(r, q);
      }
      return r;
    };
    const d = m.discos[0], tetos = tetosDoEntalhe(golpes(0.4, 0.5), raio, 0.7, [d]), emPe = malhaEntalhada(tronco, m, tetos), deitada = malhaDoTroncoCortado(tronco, m, 0);
    const tomba = pontos(vestirEmPe(deitada.emPe, m, { largura: 1, altura: 1, sobra: 0, curva: null, giro: 0, tetos })).map(([X, Y, Z]) => [(m.pe - Y) / m.k, X / m.k + m.corte, Z / m.k]);
    let noTeto = 0;
    for (const p of [...pontos(emPe.v), ...tomba]) {
      const alto = p[1] - m.corte;
      if (alto < 0.05 * d.r || Math.abs(alto - alturaDoTeto(tetos, p[0], p[2])) > 1e-4 || Math.hypot(p[0] - d.x, p[2] - d.z) > 1.4 * d.r) continue;
      noTeto++;
      const s = fusteEm(d, alto);
      expect(Math.hypot(p[0] - s.x, p[2] - s.z)).toBeLessThan(1.05 * s.r);
      expect(Math.hypot(p[0] - d.x, p[2] - d.z)).toBeLessThan(fora(tronco.v, p[1], d) + 0.08 * d.r);
    }
    expect(noTeto).toBeGreaterThan(50);
  });

  it('a que cai sai com o mesmo corte, e deita com a face dele virada para cima', () => {
    for (const k of [0, 3]) {
      const tetos = tetosDoEntalhe(golpes(0.4, 0.5), raio, 0.7, m.discos, true), deitada = malhaDoTroncoCortado(tronco, m, k);
      const de = pontos(vestirEmPe(deitada.emPe, m, { largura: 1, altura: 1, sobra: 0, curva: null, giro: k, tetos }));
      let noTeto = 0;
      for (const [i, [X]] of pontos(deitada.emPe).entries()) {
        if (Math.abs(X) > 1e-6) continue;
        const [, Y, z] = de[i], x = (m.pe - Y) / m.k, a = (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
        expect(de[i][0] / m.k).toBeCloseTo(alturaDoTeto(tetos, x * c - (z / m.k) * s, (z / m.k) * c + x * s), 4);
        noTeto++;
      }
      expect(noTeto).toBeGreaterThan(50);
      // Deitada, o lado de cima da base recua, e o de baixo fica no toco.
      const base = pontos(deitada.v).filter((_, i) => Math.abs(deitada.emPe[i * 3]) < 1e-6), alto = base.reduce((p, q) => (q[1] > p[1] ? q : p)), baixo = base.reduce((p, q) => (q[1] < p[1] ? q : p));
      expect(alto[0]).toBeGreaterThan(0.5 * (alto[1] - baixo[1]));
      expect(Math.abs(baixo[0])).toBeLessThan(0.02);
    }
  });
});
