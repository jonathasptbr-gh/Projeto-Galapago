import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import { type Animal, ANIMAIS, medidasDe } from '../src/sim/animal';
import { v2 } from '../src/sim/vec';
import { Dedos } from './apoio/dedos';
import { DT, Mesa } from './apoio/mesa';

/** Entre o pouso de um pulo pedido e o próximo há uma pausa, em todo animal e todo controle; o pedido fora de hora se perde. */

const pausa = (a: Animal): number => medidasDe(a).pulo?.pausa_s ?? acoesJson.pular.pausa_s;
const nova = <M extends Mesa>(m: M, a: Animal): M => { m.corpo.vestir(a); return m; };
/** Roda `s` com `faz` antes de cada quadro: a hora (s) de cada decolagem e de cada pouso. */
function saltos(m: Mesa, s: number, faz: (k: number) => void): { sobe: number[]; pousa: number[] } {
  const sobe: number[] = [], pousa: number[] = [];
  for (let k = 0; k * DT < s; k++) {
    const n = m.eventos.length;
    faz(k);
    m.quadro();
    for (const e of m.eventos.slice(n)) if (e === 'pulo:on') sobe.push(k * DT); else if (e === 'pulo:off') pousa.push(k * DT);
  }
  return { sobe, pousa };
}
const conferir = (a: Animal, r: { sobe: number[]; pousa: number[] }): void => {
  expect(r.sobe.length, a).toBeGreaterThan(2);
  for (let i = 1; i < r.sobe.length; i++) expect(r.sobe[i] - r.pousa[i - 1], `${a}: pulo ${i}`).toBeGreaterThan(pausa(a) - DT);
};
/** A garça decola assim que anda: no ar, o pedido é o rasante, que tem a pausa dele. */
const A_PE = ANIMAIS.filter((a) => !medidasDe(a).voo);

describe.each(ANIMAIS)('a pausa entre pulos: %s', (animal) => {
  const so_andando = !!medidasDe(animal).pulo?.so_andando;

  it('o pedido repetido a cada quadro só vale passada a pausa, parado ou andando', () => {
    for (const anda of [false, true]) {
      if (anda ? !A_PE.includes(animal) : so_andando) continue;
      const m = nova(new Mesa(), animal);
      conferir(animal, saltos(m, 6, () => { if (anda) m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); m.comandos.pular(); }));
    }
  });

  it('o que foi pedido no ar ou na pausa não sai depois', () => {
    const m = nova(new Mesa(), animal), anda = (): void => { if (so_andando) m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); };
    for (let k = 0; k < 30; k++) { anda(); m.quadro(); }
    const r = saltos(m, 3, (k) => { anda(); if (k * DT < 0.8) m.comandos.pular(); });
    expect(r.sobe).toHaveLength(1);
    expect(m.comandos.pular()).toMatch(/^ok/);
  });

  it('no teclado, o Espaço segurado dá um pulo só, e o repetido espera a pausa', () => {
    const m = nova(new Mesa(), animal);
    if (so_andando) m.teclado.pressionar('KeyD');
    m.rodar(0.5);
    expect(saltos(m, 3, (k) => void m.teclado.pressionar('Space', k > 0)).sobe).toHaveLength(1);
    m.teclado.soltar('Space');
    conferir(animal, saltos(m, 6, (k) => void (k % 8 < 4 ? m.teclado.pressionar('Space') : m.teclado.soltar('Space'))));
  });
});

describe.each(A_PE)('a pausa no dedo: %s', (animal) => {
  it('no joystick, andando, os toques repetidos do outro dedo não emendam pulos', () => {
    const m = nova(new Dedos(), animal).andando();
    conferir(animal, saltos(m, 6, (k) => { if (k % 8 === 0) m.descerOutro(); else if (k % 8 === 4) m.soltarOutro(); }));
  });

  it('no caminho, também não', () => {
    const m = nova(new Mesa(), animal);
    m.tracoComum(1400);
    m.rodar(0.5);
    conferir(animal, saltos(m, 5, (k) => { if (k % 8 === 0) m.descer(v2(200, 400)); else if (k % 8 === 4) m.soltar(); }));
  });

  it('a pausa não segura o passo nem a corrida', () => {
    const anda = (pula: boolean): { passo: number; corre: number } => {
      const m = nova(new Mesa(), animal), vai = (): void => void m.comandos.dirigir({ x: 1, y: 0 }, 'trote');
      const mede = (n: number): number => { const x = m.corpo.pos.x; for (let k = 0; k < n; k++) { vai(); if (pula) m.comandos.pular(); m.quadro(); } return m.corpo.pos.x - x; };
      for (let k = 0; k < 60; k++) { vai(); m.quadro(); }
      if (pula) { m.comandos.pular(); while (m.corpo.noAr()) { vai(); m.quadro(); } }
      const passo = mede(10);
      m.comandos.correr();
      expect(m.corpo.correndo()).toBe(true);
      const corre = mede(10);
      expect(m.corpo.noAr()).toBe(false);
      return { passo, corre };
    };
    const com = anda(true), sem = anda(false);
    expect(com.passo).toBeCloseTo(sem.passo, 3);
    expect(com.corre).toBeCloseTo(sem.corre, 3);
  });

  it('depois de um pulo automático não há pausa, e o pedido no ar dele sai no pouso', () => {
    const m = nova(new Mesa(), animal), vai = (): void => void m.comandos.dirigir({ x: 1, y: 0 }, 'trote');
    for (let k = 0; k < 30; k++) { vai(); m.quadro(); }
    m.corpo._iniciarPulo();
    m.eventos.length = 0;
    const r = saltos(m, 2, (k) => { vai(); if (k === 15) expect(m.comandos.pular()).toBe('ok: pulo na fila'); });
    expect(r.sobe).toHaveLength(2);
    expect(r.sobe[1]).toBe(r.pousa[0]);
  });
});

it('a pausa de um animal sai dos dados dele, e sem eles vale a de todos', () => {
  expect(acoesJson.pular.pausa_s).toBe(0.5);
  const pulo = medidasDe('bisao').pulo as { pausa_s?: number };
  try {
    pulo.pausa_s = 1.2;
    const m = nova(new Mesa(), 'bisao');
    conferir('bisao', saltos(m, 8, () => { m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); m.comandos.pular(); }));
  } finally { delete pulo.pausa_s; }
});
