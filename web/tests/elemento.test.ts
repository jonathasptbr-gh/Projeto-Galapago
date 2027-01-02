import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import gestosJson from '../../dados/gestos.json';
import { gotasDoSinal, sacodida, SACODE_S } from '../src/sim/elemento';
import { Rng } from '../src/sim/rng';
import { FOLGA_NELA_PX, tocaNela } from '../src/sim/toque';
import { v2 } from '../src/sim/vec';
import { criarElemento } from '../src/sistemas/elemento';
import type { Jogo } from '../src/sistemas/tipos';
import { Dedos } from './apoio/dedos';
import { DT, Mesa } from './apoio/mesa';

/** O elemento dela: o toque que o liga e desliga, o dono e o sinal. O que ele faz no mundo está nos testes de cada efeito. */

const DUPLO = gestosJson.limiares.toque_duplo_janela_ms / 1000 + 2 * DT;
const NELA = v2(200, 400), FORA = v2(320, 600);
const acoes = (m: Mesa): string[] => m.pedidos.filter((p) => ['alternarElemento', 'golpear', 'pular', 'atirar', 'segundoToque'].includes(p));
const nela = (p: { x: number; y: number }): boolean => Math.hypot(p.x - NELA.x, p.y - NELA.y) < 30;

/** Os dois jeitos de jogar, sem o tiro de ⚙. */
const JEITOS: [string, (dela?: typeof nela) => Mesa][] = [
  ['caminho', (dela = nela) => new Mesa({ le: { nela: dela } })],
  ['joystick', (dela = nela) => { const m = new Dedos({ le: { nela: dela } }); m.corpo.tiroNoToque = false; return m; }],
];

describe.each(JEITOS)('o toque, no %s', (_nome, criar) => {
  it('nela, liga e desliga, só depois da espera do segundo toque; fora dela, golpeia', () => {
    const m = criar();
    m.tocar(NELA);
    expect(acoes(m)).toEqual([]);
    m.rodar(DUPLO);
    expect([m.trocas, acoes(m)]).toEqual([1, ['alternarElemento']]);
    m.tocar(NELA);
    m.rodar(DUPLO);
    expect(m.trocas).toBe(2);
    m.tocar(FORA);
    m.rodar(DUPLO);
    expect([m.trocas, acoes(m).at(-1)]).toEqual([2, 'golpear']);
  });

  it('dois toques nela são o pulo, e o elemento não muda; com mais um, também não', () => {
    for (const n of [2, 3, 4]) {
      const m = criar();
      for (let k = 0; k < n; k++) { m.tocar(NELA); m.quadro(3); }
      m.rodar(DUPLO);
      expect([m.trocas, acoes(m)], `${n} toques`).toEqual([0, Array(Math.floor(n / 2)).fill('pular')]);
    }
  });

  it('arrastar a partir dela a leva, e segurar nela não liga nem desliga', () => {
    const m = criar();
    m.descer(NELA);
    m.arrastar(150);
    expect(m.corpo.emRota() || m.corpo.dirigindo()).toBe(true);
    m.soltar();
    m.rodar(DUPLO);
    const q = criar();
    q.descer(NELA);
    q.rodar(1);
    q.soltar();
    q.rodar(DUPLO);
    expect([m.trocas, q.trocas, acoes(m), acoes(q)]).toEqual([0, 0, [], []]);
  });

  it('vale onde ela estava quando o dedo saiu, não quando o toque se decide', () => {
    for (const ali of [true, false]) {
      const m = criar(ali ? () => agora : () => !agora);
      let agora = true;
      m.tocar(NELA);
      agora = false;
      m.rodar(DUPLO);
      expect(m.trocas).toBe(ali ? 1 : 0);
    }
  });
});

it('com o tiro de ⚙, o toque nela muda o elemento, e o que vem com o tiro solto segue abrindo a cratera', () => {
  const m = new Dedos({ le: { nela } });
  m.tocar(FORA);
  for (let k = 0; k < 90 && !m.corpo.tiroSolto(); k++) m.quadro();
  m.tocar(NELA);
  m.rodar(DUPLO);
  expect([m.trocas, acoes(m)]).toEqual([0, ['atirar', 'segundoToque']]);
  m.rodar(3);
  m.tocar(NELA);
  m.rodar(DUPLO);
  expect(m.trocas).toBe(1);
});

it('Q muda o elemento, uma vez por aperto', () => {
  const m = new Mesa();
  m.teclado.pressionar('KeyQ');
  m.quadro(5);
  m.teclado.pressionar('KeyQ', true);
  m.quadro(5);
  expect(m.trocas).toBe(1);
  m.teclado.soltar('KeyQ');
  m.teclado.pressionar('KeyQ');
  m.teclado.soltarTudo();
  m.quadro();
  expect(m.trocas).toBe(1);
});

describe('o dedo está nela', () => {
  const corpo = { linha: [v2(100, 100), v2(160, 100)], meia: 12 };
  it('no corpo inteiro e na folga do dedo em volta, e não mais longe', () => {
    for (const x of [88, 100, 130, 160, 172]) expect(tocaNela(v2(x, 100), corpo, Infinity), `${x}`).toBe(true);
    for (const [y, sim] of [[112 + FOLGA_NELA_PX - 1, true], [112 + FOLGA_NELA_PX + 1, false]] as const) expect(tocaNela(v2(130, y), corpo, Infinity)).toBe(sim);
  });
  it('o bicho embaixo do dedo é do golpe, mesmo colado nela; na folga, vale o mais perto', () => {
    expect(tocaNela(v2(130, 105), corpo, -2)).toBe(false);
    expect(tocaNela(v2(130, 105), corpo, 3)).toBe(true);
    expect(tocaNela(v2(130, 122), corpo, 4)).toBe(false);
    expect(tocaNela(v2(130, 122), corpo, 14)).toBe(true);
  });
});

describe('o dono', () => {
  function montar(crescida = 1) {
    const root = { position: new THREE.Vector3(10, 2, 20) };
    return criarElemento({
      criatura: { ator: () => ({ root, foot: 0, comprimento: () => 9, espinha: () => 1.2, adiante: () => 0.6 }), corpo: { olhar: { x: 0, y: 1 }, _vel: 0, emDeslocamento: () => false }, medidas: () => ({ toque_m: 0.45 }), crescida: () => crescida }, chao: { comLaje: () => 2 },
    } as unknown as Jogo);
  }
  const q = { real: DT, dt: DT, tempo: 0, calendario: 0, agora: 0 };
  it('nasce ligado, e a escolha volta na próxima visita', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) });
    const e = montar();
    expect(e.ativo()).toBe(true);
    e.alternar();
    expect([e.ativo(), montar().ativo()]).toEqual([false, false]);
    e.alternar();
    expect([e.ativo(), montar().ativo()]).toEqual([true, true]);
    vi.unstubAllGlobals();
  });
  it('o sinal sai uma vez: gotas ao ligar e ao desligar, e só ao desligar ela se sacode, por pouco tempo', () => {
    const e = montar();
    expect([e.sinal(q).length, e.tomba()]).toEqual([0, 0]);
    for (const liga of [false, true]) {
      e.alternar();
      const gotas = e.sinal(q), ao_longo = gotas.map((g) => Math.abs(g.z - 20));
      expect(gotas.length).toBeGreaterThan(10);
      // Da cabeça à cauda (1,2 m), não na largura das asas (9 m).
      expect(Math.max(...ao_longo)).toBeLessThan(1);
      let tomba = 0;
      for (let k = 0; k < SACODE_S / DT + 2; k++) { expect(e.sinal(q)).toEqual([]); tomba = Math.max(tomba, Math.abs(e.tomba())); }
      expect(tomba > 0.1).toBe(!liga);
      expect(e.tomba()).toBe(0);
    }
  });
  it('com ela maior na tela, no voo alto, as gotas saem do corpo que se vê', () => {
    const z = (crescida: number): number[] => { const e = montar(crescida); e.alternar(); return e.sinal(q).map((g) => g.z - 20); };
    // Da mesma semente, cada gota se afasta na mesma proporção, a partir de onde o corpo está.
    const um = z(1), dois = z(2);
    expect(Math.max(...um.map(Math.abs))).toBeGreaterThan(0.2);
    um.forEach((d, i) => expect(dois[i]).toBeCloseTo(2 * d, 5));
  });
  it('as gotas saem do corpo para fora, com números finitos', () => {
    for (const liga of [true, false]) for (const p of gotasDoSinal(liga, { x: 3, y: 1, z: 4, chao: 0.5, rx: 0, rz: 1, meio: 0.5, grosso: 0.3, passo: 0 }, new Rng(4))) {
      expect(Object.values(p).every(Number.isFinite)).toBe(true);
      expect(Math.hypot(p.x - 3, p.z - 4)).toBeLessThan(0.9);
      expect(p.y).toBeGreaterThan(p.chao);
      // Para fora da linha do corpo, que corre em z.
      if (!liga) expect(Math.sign(p.vx)).toBe(Math.sign(p.x - 3));
    }
    expect([sacodida(-1), sacodida(0), sacodida(SACODE_S)]).toEqual([0, 0, 0]);
  });
});
