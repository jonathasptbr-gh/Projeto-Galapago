import { describe, expect, it } from 'vitest';
import ventoJson from '../../dados/vento.json';
import { novaDeriva, passoDaDeriva } from '../src/sim/abalo';
import { LEVE, sobraDoVento } from '../src/sim/peso_vento';
import { SOPRO_ALCANCE, SOPRO_VIDA, SOPRO_VIDA_ARVORE, frenteDoSopro } from '../src/sim/sopro';
import type { Vec2 } from '../src/sim/vec';
import { Vento } from '../src/sim/vento';
import { VentoLocal } from '../src/sim/vento_local';

const A = ventoJson.anel, DT = 1 / 60;
/** Pulos de 3 m, em rumos e lugares do mundo variados. */
const PULOS = [[0, 0, 0], [200, -280, 0.7], [-1500, 930, 2.4], [48, 48, -1.9]].map(([x, y, r]) => ({ a: { x, y }, b: { x: x + 3 * Math.cos(r), y: y + 3 * Math.sin(r) }, r }));
type Pulo = (typeof PULOS)[number];

const solto = (p: Pulo): VentoLocal => { const l = new VentoLocal(A); l.soltarAnel(p.a, p.b, p.a); return l; };
const andar = (l: { avancar(dt: number): void }, s: number): void => { for (let i = 0; i < Math.round(s / DT); i++) l.avancar(DT); };
/** O ponto a `r` m ao lado do meio da linha do pulo, e o quanto `v` empurra para fora dali. */
const aoLado = (p: Pulo, r: number): Vec2 => ({ x: (p.a.x + p.b.x) / 2 - r * Math.sin(p.r), y: (p.a.y + p.b.y) / 2 + r * Math.cos(p.r) });
const paraFora = (p: Pulo, v: { x: number; z: number }): number => -v.x * Math.sin(p.r) + v.z * Math.cos(p.r);
const forca = (v: { x: number; z: number }): number => Math.hypot(v.x, v.z);

describe('a onda do anel', () => {
  it.each(PULOS)('cresce: empurra para fora, mais forte onde a frente passa (pulo %#)', (p) => {
    const l = solto(p);
    let antes = 0;
    for (const s of [0.1, 0.3, 0.6]) {
      andar(l, s - antes);
      antes = s;
      const aqui = frenteDoSopro(l.anel!.idade), pico = paraFora(p, l.ondaEm(aoLado(p, aqui)));
      expect(pico).toBeGreaterThan(0.4);
      expect(paraFora(p, l.ondaEm(aoLado(p, aqui + 1.2)))).toBeLessThan(0.4 * pico);
      expect(paraFora(p, l.ondaEm(aoLado(p, -aqui)))).toBeLessThan(0);
    }
  });

  it.each(PULOS)('não passa do alcance e acaba (pulo %#)', (p) => {
    const l = solto(p);
    for (let i = 0; i < SOPRO_VIDA / DT; i++) { expect(forca(l.ondaEm(aoLado(p, SOPRO_ALCANCE + 0.05)))).toBe(0); l.avancar(DT); }
    expect(forca(l.ondaEm(aoLado(p, 4)))).toBe(0);
    // As árvores ainda balançam: o anel segue guardado até elas assentarem.
    expect(l.anel).not.toBeNull();
    andar(l, SOPRO_VIDA_ARVORE);
    expect(l.anel).toBeNull();
    expect([...l.dados]).toEqual(new Array(8).fill(0));
  });

  it('o anel novo toma o lugar do que corre, já no quadro em que nasce', () => {
    const l = solto(PULOS[0]);
    andar(l, 0.5);
    l.soltarAnel(PULOS[1].a, PULOS[1].b, PULOS[1].a);
    expect(l.anel).toEqual({ a: PULOS[1].a, b: PULOS[1].b, idade: 0, forca: A.forca });
    expect([l.dados[0], l.dados[1], l.dados[4], l.dados[5]]).toEqual([200, -280, 0, Math.fround(A.forca)]);
  });
});

describe('os empurrões do anel', () => {
  const em = (l: VentoLocal, r: number, ang: number, c: Vec2): number => { const v = l.empurraoEm({ x: c.x + r * Math.cos(ang), y: c.y + r * Math.sin(ang) }); return v.x * Math.cos(ang) + v.y * Math.sin(ang); };

  it.each(PULOS)('saem de quem pulou, por igual em volta, e enfraquecem parados até acabar (pulo %#)', (p) => {
    const l = solto(p), cheio = em(l, A.distancia, 0, p.a);
    expect(cheio).toBeGreaterThan(A.forca);
    for (let k = 1; k < A.empurroes; k++) expect(em(l, A.distancia, (k / A.empurroes) * 2 * Math.PI, p.a)).toBeCloseTo(cheio);
    expect(em(l, A.distancia + A.raio + 0.01, 0, p.a)).toBeCloseTo(0);
    andar(l, A.duracao_s / 2);
    expect(em(l, A.distancia, 0, p.a)).toBeCloseTo(cheio / 2);
    andar(l, A.duracao_s / 2 + DT);
    expect(l.empurraoEm(p.a)).toEqual({ x: 0, y: 0 });
    expect(em(l, A.distancia, 0, p.a)).toBe(0);
  });

  it('raio 0 nos dados não vira número inválido, nem em cima de um empurrão', () => {
    const l = new VentoLocal({ ...A, raio: 0 });
    l.soltarAnel({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 0 });
    expect(l.empurraoEm({ x: A.distancia, y: 0 })).toEqual({ x: A.forca, y: 0 });
  });

  it('pulos seguidos: só os mais novos ficam, até o teto', () => {
    const l = solto(PULOS[0]), so = solto(PULOS[1]);
    l.soltarAnel(PULOS[1].a, PULOS[1].b, PULOS[1].a);
    for (let k = 0; k < 6; k++) expect(em(l, 1.2, k, PULOS[1].a)).toBe(em(so, 1.2, k, PULOS[1].a));
    // Dos 6 do primeiro sobram os 2 últimos: atrás dele há vento, na frente não.
    expect(em(l, 3, (5 / 3) * Math.PI, PULOS[0].a)).toBeGreaterThan(0.1);
    expect(em(l, 3, Math.PI / 2, PULOS[0].a)).toBeCloseTo(0);
  });
});

describe('no campo', () => {
  const AQUI = { x: 201.2, y: -280 }, LESTE = { x: 1, y: 0 };
  const par = (): [Vento, Vento] => { const v = new Vento(ventoJson), g = new Vento(ventoJson); v.avancar(8); g.avancar(8); v.local.soltarAnel(PULOS[1].a, PULOS[1].b, PULOS[1].a); return [v, g]; };

  it('os empurrões somam ao vento do clima, sem crescer com ele, e passam', () => {
    const [v, g] = par();
    for (const clima of [1, 2.2]) {
      v.ambiente = g.ambiente = clima;
      const e = v.local.empurraoEm(AQUI), a = v.vetor(AQUI), b = g.vetor(AQUI);
      expect(e.x).toBeGreaterThan(2);
      expect([a.x - b.x, a.y - b.y]).toEqual([expect.closeTo(e.x), expect.closeTo(e.y)]);
    }
    andar(v, 2);
    andar(g, 2);
    expect(v.vetor(AQUI)).toEqual(g.vetor(AQUI));
  });

  it('a reserva sem dados é o mesmo anel', () => {
    const [v] = par(), r = new Vento();
    r.avancar(8);
    for (const p of PULOS.slice(0, 2)) { v.local.soltarAnel(p.a, p.b, p.a); r.local.soltarAnel(p.a, p.b, p.a); }
    andar(v, 1);
    andar(r, 1);
    for (const p of [AQUI, { x: 200, y: -278.2 }, { x: 0.8, y: -1.4 }]) expect([r.vetor(p), r.local.ondaEm(p)]).toEqual([v.vetor(p), v.local.ondaEm(p)]);
  });

  it('quem voa sente a onda e a rajada, não a brisa nem os empurrões', () => {
    const [v, g] = par(), longe = { x: 260, y: -200 };
    expect(v.noQueVoa(longe, LESTE)).toEqual({ x: v.rajada(longe), z: 0 });
    andar(v, 0.2);
    andar(g, 0.2);
    const p = aoLado(PULOS[1], frenteDoSopro(0.2)), a = v.noQueVoa(p, LESTE), b = g.noQueVoa(p, LESTE), o = v.local.ondaEm(p);
    expect(forca(o)).toBeGreaterThan(1);
    expect([a.x - b.x, a.z - b.z]).toEqual([expect.closeTo(o.x), expect.closeTo(o.z)]);
  });
});

describe('quanto o que é leve cede ao vento', () => {
  it('nada até o limiar; acima, na medida do que sobra', () => {
    expect(sobraDoVento(LEVE.limiar, LEVE)).toBe(0);
    expect(sobraDoVento(0, LEVE)).toBe(0);
    expect(sobraDoVento(LEVE.limiar + 0.5, LEVE)).toBeCloseTo(0.5);
  });

  it('o fundo do clima não leva quem voa, nem no pulso nem na tempestade; a rajada, sim, e o anel, mais', () => {
    const v = new Vento(ventoJson), rumo = { x: 1, y: 0 }, p = { x: 0, y: 1.5 };
    // Longe de toda rajada, no meio do pulso do vento forte.
    v.avancar(60);
    v.ambiente = 2.2;
    const longe = { x: 4000, y: 0 };
    expect(sobraDoVento(v.uniformizar(longe).forca, LEVE)).toBeGreaterThan(1);
    expect(sobraDoVento(forca(v.noQueVoa(longe, rumo)), LEVE)).toBe(0);
    v.criarFrente(p, ventoJson.rajada.forca);
    const naRajada = sobraDoVento(forca(v.noQueVoa(p, rumo)), LEVE);
    expect(naRajada).toBeGreaterThan(0.1);
    v.local.soltarAnel({ x: -1.5, y: 0 }, { x: 1.5, y: 0 }, { x: 0, y: 0 });
    andar(v, 0.2);
    expect(sobraDoVento(forca(v.noQueVoa(p, rumo)), LEVE)).toBeGreaterThan(3 * naRajada);
  });

  it('em vento parado, a deriva chega à velocidade do peso', () => {
    const d = novaDeriva();
    for (let i = 0; i < 40; i++) passoDaDeriva(d, { x: 0, z: LEVE.limiar + 0.25 }, 0.05);
    expect(d.vz).toBeCloseTo(0.25 * LEVE.leva_ms, 1);
    expect(d.vx).toBe(0);
  });
});
