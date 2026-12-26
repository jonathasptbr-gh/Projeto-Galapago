import { describe, expect, it } from 'vitest';
import { atributoFronde, FORMAS_FLORA } from '../src/flora_vento';
import { comFrondes } from '../src/flora_detalhada';
import { raioDeRecorte } from '../src/recorte_flora';
import { malhasDaBeira } from '../src/sim/beira_malha';
import { CARTAO_JUNCO, cartoesDaBeira } from '../src/sim/mapa/beira_plantas';
import { Passagem } from '../src/sim/passagem';
import { plantasPerto } from './apoio/margem';
import { dist, noMundo, vertices, type Empurra, type Instancia, type V3 } from './apoio/planta';

/** R59 e R60 — a taboa na proporção do junco, e cada folha e haste que se afasta inteira pelo pé. */

const MALHAS = Object.entries(malhasDaBeira());
const TOPO = (v: readonly number[]): number => v.reduce((m, y, i) => (i % 3 === 1 ? Math.max(m, y) : m), 0);
/** A haste mais alta do cartão do junco chega a ~0,95 dele (`grama_textura`: 122 de 128 px). */
const HASTE_NO_CARTAO = 0.95;
const mediana = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1];

describe('R59 — a taboa do tamanho do junco', () => {
  it('em quatro sementes, a ponta passa pouco do junco mais alto em volta', () => {
    const razoes: number[] = [];
    for (const [s, x, z] of [[42, 182, 218], [7, -300, 200], [2026, 0, 0], [99, 131, 190]] as const) {
      const perto = plantasPerto(s, [x, z], 40);
      const juncos = cartoesDaBeira(perto).filter((c) => c.tipo === CARTAO_JUNCO);
      const daqui: number[] = [];
      for (const t of perto.filter((p) => p.tipo === 'taboa')) {
        const volta = juncos.filter((c) => Math.hypot(c.x - t.x, c.z - t.z) < 2).map((c) => c.altura).sort((a, b) => a - b);
        // O junco alto de perto: o de 90% (o mais alto de todos é um sorteio só).
        if (volta.length >= 10) for (const [, m] of MALHAS) daqui.push((TOPO(m.v) * t.escala) / (volta[Math.floor(volta.length * 0.9)] * HASTE_NO_CARTAO));
      }
      expect(daqui.length, `semente ${s}`).toBeGreaterThan(3);
      razoes.push(mediana(daqui));
    }
    process.stdout.write(`R59 taboa ÷ junco alto: ${razoes.map((r) => r.toFixed(2)).join(' ')}\n`);
    for (const r of razoes) {
      expect(r).toBeGreaterThan(0.98);
      expect(r).toBeLessThan(1.25);
    }
  });
});

const PE: V3 = [3.2, 1.7, -2.4];
const INSTANCIAS: Instancia[] = [{ pe: PE, giro: 0.7, lado: 1, alto: 1 }, { pe: PE, giro: 2.9, lado: 1.2, alto: 1.3 }, { pe: PE, giro: 5.1, lado: 0.8, alto: 0.8 }];
/** O animal parado a (dx, dz) do pé. */
function animal(dx: number, dz: number): Passagem {
  const p = new Passagem();
  p.atualizar(1, PE[0] + dx, PE[2] + dz, true);
  return p;
}
/** Um sopro de força `f` ao lado da planta, no pico da dobra. */
const sopro = (f: number): number[] => [PE[0] - 0.6, PE[2] - 1, PE[0] - 0.6, PE[2] + 1, 0.3, f, 6, 0];

/** Cada vértice de uma malha: o ponto, o grupo e o `aFronde`. */
function pontos(m: (typeof MALHAS)[number][1]): { p: V3; g: number; fronde: number[] }[] {
  const a = atributoFronde(m);
  return Array.from({ length: m.c.length }, (_, i) => ({
    p: [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]], g: m.fr[Math.floor(i / 3)], fronde: [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)],
  }));
}

describe('R60 — a taboa se afasta por haste, sem deformar', () => {
  it('cada folha e cada haste com a espiga é um grupo, e a flora manda o grupo ao shader', () => {
    for (const [nome, m] of MALHAS) {
      expect(comFrondes(nome)).toBe(true);
      const grupos = new Set(m.fr);
      expect(grupos.size).toBe(m.frondes.length);
      expect(m.fr).toHaveLength(m.tri);
      const espigas = new Set(m.fr.filter((_, t) => m.c[t * 3] === '#4a3020'));
      expect(espigas.size).toBeGreaterThan(0);
      for (const g of grupos) {
        // Uma folha (7 triângulos) ou uma haste com a espiga e a ponta (28), nunca duas juntas.
        expect(m.fr.filter((x) => x === g).length, `${nome} grupo ${g}`).toBe(espigas.has(g) ? 28 : 7);
        const deste = pontos(m).filter((q) => q.g === g), ys = deste.map((q) => q.p[1]);
        // O centro que vai ao shader é a média dos vértices do grupo.
        for (let e = 0; e < 3; e++) expect(deste.reduce((s, q) => s + q.p[e], 0) / deste.length).toBeCloseTo(m.frondes[g][e], 5);
        // A ponta fina sai do alto da espiga, sem vão.
        const cor = (c: string): number[] => m.c.flatMap((x, k) => (x === c && m.fr[Math.floor(k / 3)] === g ? [m.v[k * 3 + 1]] : []));
        if (espigas.has(g)) expect(Math.min(...cor('#7a6a48'))).toBeCloseTo(Math.max(...cor('#4a3020')), 5);
        // Todo grupo nasce no chão e sobe: nem folha partida, nem espiga solta.
        expect(Math.min(...ys)).toBeLessThan(0.01);
        expect(Math.max(...ys)).toBeGreaterThan(0.6);
      }
    }
  });

  it.each([['ao lado', 0.35, 0.1], ['do outro lado', -0.2, -0.3], ['em cima', 0.02, 0.01]] as const)('animal %s: nenhuma distância muda dentro da haste, e a ponta se afasta dele', (_n, dx, dz) => {
    const v = vertices('taboa', FORMAS_FLORA.taboa, { passada: animal(dx, dz) });
    for (const i of INSTANCIAS) for (const [nome, m] of MALHAS) {
      const todos = pontos(m);
      let foge = 0;
      for (let g = 0; g < m.frondes.length; g++) {
        const deste = todos.filter((q) => q.g === g);
        const antes = deste.map((q) => noMundo(q.p, i)), depois = deste.map((q) => v(q.p, q.fronde, i));
        for (let k = 0; k < deste.length; k++) {
          expect(Math.abs(dist(depois[k], PE) - dist(antes[k], PE)), nome).toBeLessThan(1e-3);
          for (let j = 0; j < k; j += 5) expect(Math.abs(dist(depois[k], depois[j]) - dist(antes[k], antes[j])), nome).toBeLessThan(1e-3);
        }
        const topo = antes.reduce((t, p, k) => (p[1] > antes[t][1] ? k : t), 0);
        foge += ((depois[topo][0] - antes[topo][0]) * -dx + (depois[topo][2] - antes[topo][2]) * -dz) / Math.hypot(dx, dz) / m.frondes.length;
      }
      if (Math.hypot(dx, dz) > 0.1) expect(foge, nome).toBeGreaterThan(0.2);
    }
  });

  it('no vento e no sopro do pulo a espiga mantém a forma', () => {
    for (const e of [{ forca: 2.4 }, { sopro: sopro(1.5) }] as Empurra[]) {
      const v = vertices('taboa', FORMAS_FLORA.taboa, e);
      let anda = 0;
      for (const i of INSTANCIAS) for (const [nome, m] of MALHAS) {
        const espiga = pontos(m).filter((_, k) => m.c[k] === '#4a3020');
        const antes = espiga.map((q) => noMundo(q.p, i)), depois = espiga.map((q) => v(q.p, q.fronde, i));
        for (let k = 1; k < espiga.length; k++) {
          if (espiga[k].g !== espiga[0].g) continue;
          expect(Math.abs(dist(depois[k], depois[0]) - dist(antes[k], antes[0])), nome).toBeLessThan(0.015);
          anda = Math.max(anda, dist(depois[k], antes[k]));
        }
      }
      expect(anda).toBeGreaterThan(0.1);
    }
  });

  it('com o animal, a tempestade e o sopro juntos, nada sai da esfera do recorte de tela', () => {
    for (const [dx, dz] of [[0.3, 0.2], [-0.35, 0], [0, 0.4]]) {
      const v = vertices('taboa', FORMAS_FLORA.taboa, { passada: animal(dx, dz), sopro: sopro(3), forca: 2.4 });
      for (const i of INSTANCIAS) for (const [nome, m] of MALHAS) {
        const alto = TOPO(m.v), centro = noMundo([0, alto / 2, 0], i), todos = pontos(m);
        const raio = raioDeRecorte('beira', Math.max(...todos.map((q) => dist(noMundo(q.p, i), centro))), i.alto);
        for (const q of todos) expect(dist(v(q.p, q.fronde, i), centro), nome).toBeLessThan(raio);
      }
    }
  });
});
