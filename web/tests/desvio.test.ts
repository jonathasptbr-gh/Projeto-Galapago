import { describe, expect, it } from 'vitest';
import { medidasDe } from '../src/sim/animal';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import type { Corpo } from '../src/sim/corpo';
import type { Perigo } from '../src/sim/desvio';
import { DeitaNaCurva } from '../src/sim/inclina_corpo';
import { type Mundo, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, add, distance, dot, mul, sub, v2 } from '../src/sim/vec';
import { chaoEmVolta } from './apoio/janela_do_jogo';
import { semDesvio } from './apoio/sem_desvio';
import { arvore, corpo, DT, LESTE, m, pedra, plano, PX, rumo } from './apoio/trilho';

type Modo = 'caminho' | 'livre' | 'trote';
const MODOS: readonly Modo[] = ['caminho', 'livre', 'trote'];
const muro = (x1: number, y1: number, x2: number, y2: number): Colisor => ({ tipo: 'pedra', a: m(x1, y1), b: m(x2, y2), raio: 0.4 * PX, altura: 3 });
const traco = (a: Vec2, b: Vec2): Vec2[] => { const n = Math.ceil(distance(a, b) / (0.2 * PX)); return Array.from({ length: n + 1 }, (_, i) => add(a, mul(sub(b, a), i / n))); };

interface Ida { bateu: number; esbarrou: number; lado: number; vira: number; fim: Vec2; por: Vec2[]; vel: number; chegou: boolean }
/** Corre de `de` a `ate` (m da janela, em px), até chegar ou passar `s` segundos. */
function correr(mundo: Mundo, modo: Modo, de: Vec2, ate: Vec2, s = 9, cada: (c: Corpo, t: number) => void = () => {}, corre = true): Ida {
  const c = corpo(de), u = mul(sub(ate, de), 1 / distance(de, ate)), r: Ida = { bateu: 0, esbarrou: 0, lado: 0, vira: 0, fim: de, por: [], vel: 0, chegou: false };
  if (modo === 'caminho') { c.tracar(traco(de, ate), mundo, true, []); c.finalizarRota([]); }
  let antes: unknown = null, sinal = 0;
  for (let t = 0; t < s; t += DT) {
    if (modo !== 'caminho') c.dirigir(u, modo);
    else if (!c.emRota() && !c.emInercia()) { r.chegou = true; break; }
    if (corre && !c.correndo()) c.comandar({ acao: 'segurar' } as never, mundo, []);
    cada(c, t);
    const de0 = { ...c.pos };
    c.passo(DT, mundo, []);
    const bate = c.noAr() ? null : c._tocado;
    if (bate && bate !== antes) r.bateu++;
    antes = bate;
    r.esbarrou += c.drenarEventos().filter((e) => e === 'esbarrao:arvore').length;
    const d = sub(c.pos, de0), v = dot(d, v2(-u.y, u.x)) / PX / DT;
    r.vel = distance(c.pos, de0) / PX / DT;
    if (Math.abs(v) > 0.5) { if (sinal && Math.sign(v) !== sinal) r.vira++; sinal = Math.sign(v); }
    r.lado = Math.max(r.lado, Math.abs(dot(sub(c.pos, de), v2(-u.y, u.x))) / PX);
    r.por.push({ ...c.pos });
    r.fim = { ...c.pos };
    if (modo !== 'caminho' && dot(sub(c.pos, de), u) > distance(de, ate)) { r.chegou = true; break; }
  }
  return r;
}
const rente = (r: Ida, c: Colisor): number => Math.min(...r.por.map((p) => distanciaAoEixo(p, c) - c.raio)) / PX;

describe('correndo, o lobo contorna o que vem pela frente', () => {
  it('uma árvore no meio: passa ao lado com folga, sem perder a corrida nem tremer', () => {
    for (const modo of MODOS) for (const y of [19.7, 20, 20.3]) {
      const a = arvore(14, y), r = correr(plano([a]), modo, m(4, 20), m(26, 20));
      expect([r.bateu, r.esbarrou], modo).toEqual([0, 0]);
      expect(r.chegou, modo).toBe(true);
      expect(rente(r, a), modo).toBeGreaterThan(0.2);
      expect(r.lado, modo).toBeLessThan(1);
      if (modo !== 'caminho') expect(r.vira, modo).toBe(0);
    }
  });

  it('o vão em que cabe, ele passa; o que não cabe, contorna', () => {
    const vao = (meio: number): Colisor[] => [arvore(14, 20 - 0.3 - meio), arvore(14, 20 + 0.3 + meio)];
    for (const modo of MODOS) {
      const cabe = correr(plano(vao(0.3)), modo, m(4, 20), m(26, 20)), naoCabe = correr(plano(vao(0.12)), modo, m(4, 20), m(26, 20));
      expect([cabe.bateu, naoCabe.bateu], modo).toEqual([0, 0]);
      expect(cabe.lado, modo).toBeLessThan(0.35);
      expect(naoCabe.lado, modo).toBeGreaterThan(0.6);
      expect(naoCabe.chegou, modo).toBe(true);
    }
  });

  it('mata sorteada, em várias sementes: chega sem encostar', () => {
    for (let s = 1; s <= 6; s++) {
      const rng = new Rng(s), cols: Colisor[] = [];
      for (let n = 0; n < 400 && cols.length < 60; n++) {
        const c = rng.next() < 0.7 ? arvore(rng.range(7, 32), rng.range(8, 32), rng.range(0.15, 0.5)) : pedra(rng.range(7, 32), rng.range(8, 32), 2, rng.range(0.3, 0.9));
        if (cols.every((o) => distance(o.a, c.a) > o.raio + c.raio + 1.1 * PX)) cols.push(c);
      }
      for (const modo of MODOS) {
        const r = correr(plano(cols), modo, m(4, 20), m(34, 20), 12);
        expect([s, modo, r.bateu, r.esbarrou, r.chegou]).toEqual([s, modo, 0, 0, true]);
      }
    }
  });

  it.each([[42, -140, 100], [7, -130, -160], [1234, -200, -220]] as const)('a mata do jogo, semente %i: sem esbarrão, e quase sem raspar, onde antes batia', (semente, x, z) => {
    {
      const { mundo } = chaoEmVolta(x, z, semente), rng = new Rng(semente);
      const livre = (p: Vec2): boolean => mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) === '' && !mundo.falesiaEm(p) && !colisoresDe(mundo).perto(p, p, 64).some((c) => distanciaAoEixo(p, c) < c.raio + 0.5 * PX);
      const conta = { novo: 0, velho: 0, esbarrou: 0, idas: 0 };
      for (let n = 0; n < 200 && conta.idas < 5; n++) {
        const de = m(rng.range(14, 66), rng.range(14, 66)), ate = add(de, mul(rumo(rng.range(0, 360)), 24 * PX));
        if (!livre(de) || !livre(ate) || Math.min(ate.x, ate.y) < 8 * PX || Math.max(ate.x, ate.y) > 72 * PX) continue;
        conta.idas++;
        for (const modo of ['caminho', 'livre'] as const) {
          const r = correr(mundo, modo, de, ate, 7);
          conta.novo += r.bateu;
          conta.esbarrou += r.esbarrou;
          conta.velho += semDesvio(() => correr(mundo, modo, de, ate, 7)).bateu;
        }
      }
      expect(conta.idas).toBe(5);
      expect(conta.esbarrou, `semente ${semente}`).toBe(0);
      expect(conta.velho, `semente ${semente}`).toBeGreaterThan(3);
      expect(conta.novo, `semente ${semente}`).toBeLessThanOrEqual(1);
    }
  });

  it('atrás de um muro comprido, o caminho continua: ele dá a volta sem encostar', () => {
    const r = correr(plano([muro(14, 15, 14, 25)]), 'caminho', m(4, 20), m(26, 20), 12);
    expect([r.bateu, r.chegou]).toEqual([0, true]);
    expect(distance(r.fim, m(26, 20))).toBeLessThan(1.5 * PX);
  });

  it('beco no rumo do dedo: freia e espera, sem bater', () => {
    const beco = [muro(20, 12, 20, 28), muro(12, 12, 20, 12), muro(12, 28, 20, 28)];
    for (const modo of ['livre', 'trote'] as const) {
      const r = correr(plano(beco), modo, m(4, 20), m(30, 20), 6);
      expect([r.bateu, r.chegou], modo).toEqual([0, false]);
      expect(r.vel, modo).toBe(0);
      expect(r.fim.x / PX, modo).toBeGreaterThan(18.4);
    }
  });

  it('fim do traço em cima de um obstáculo: para ao lado dele', () => {
    for (const c of [arvore(24, 20), pedra(24, 20, 2, 0.8)]) {
      const r = correr(plano([c]), 'caminho', m(4, 20), m(24, 20));
      expect([r.bateu, r.chegou]).toEqual([0, true]);
      expect(distance(r.fim, m(24, 20))).toBeLessThan(c.raio + 1.2 * PX);
    }
  });
});

describe('o que se move', () => {
  const com = (perigo: (t: number) => Perigo) => (c: Corpo, t: number): void => { c.desvio.perigos = [perigo(t)]; };
  const perto = (r: Ida, onde: (t: number) => Vec2): number => Math.min(...r.por.map((p, i) => distance(p, onde((i + 1) * DT)))) / PX;

  it('bicho parado à frente: passa ao lado', () => {
    for (const modo of MODOS) {
      const p = m(14, 20), r = correr(plano(), modo, m(4, 20), m(26, 20), 9, com(() => ({ p, raio: 0.3 * PX, vai: v2(0, 0) })));
      expect(r.chegou, modo).toBe(true);
      expect(perto(r, () => p), modo).toBeGreaterThan(0.55);
    }
  });

  it('golpe que vem de frente, com lugar, raio e rumo: sai da linha dele; o que só passa longe não o tira da dele', () => {
    const vai = v2(-6 * PX, 0), onde = (y: number) => (t: number): Vec2 => add(m(30, y), mul(vai, t));
    for (const modo of MODOS) {
      const r = correr(plano(), modo, m(4, 20), m(26, 20), 9, com((t) => ({ p: onde(20)(t), raio: 0.4 * PX, vai })));
      expect(perto(r, onde(20)), modo).toBeGreaterThan(0.6);
    }
    expect(correr(plano(), 'livre', m(4, 20), m(26, 20), 9, com((t) => ({ p: onde(24)(t), raio: 0.4 * PX, vai }))).lado).toBe(0);
  });

  it('bicho que cruza: conta onde ele vai estar, e não onde está', () => {
    const vai = v2(0, 2 * PX), onde = (t: number): Vec2 => add(m(14, 16), mul(vai, t));
    const r = correr(plano(), 'livre', m(4, 20), m(26, 20), 9, com((t) => ({ p: onde(t), raio: 0.3 * PX, vai })));
    expect(perto(r, onde)).toBeGreaterThan(0.5);
  });
});

describe('o que não muda', () => {
  const cena = (): Mundo => plano([arvore(10, 20.1), pedra(15, 19.8, 0.5, 0.5), arvore(20, 20.3)]);
  it('andando, é passo a passo o mesmo de quem não se desvia', () => {
    for (const modo of MODOS) {
      const anda = (): Ida => correr(cena(), modo, m(4, 20), m(26, 20), 9, undefined, false);
      expect(anda().por, modo).toEqual(semDesvio(anda).por);
    }
  });
  it('só o lobo se desvia', () => {
    for (const a of ['bola', 'cobra', 'bisao', 'garca'] as const) expect(medidasDe(a).desvia, a).toBeUndefined();
    expect(medidasDe('lobo').desvia).toBeDefined();
  });
  it('a troca de janela no meio do desvio não muda o caminho', () => {
    const a = arvore(14, 20), dx = 3 * PX, dy = -2 * PX, lugar = (p: Vec2): Vec2 => v2(p.x - dx, p.y - dy);
    const inteiro = correr(plano([a]), 'trote', m(4, 20), m(26, 20));
    const c = corpo(m(4, 20)), antes = plano([a]), depois = plano([{ ...a, a: lugar(a.a), b: lugar(a.b) }]);
    for (let i = 0; i < inteiro.por.length; i++) {
      if (i === 90) c.rebasear(dx, dy);
      const w = i < 90 ? antes : depois;
      c.dirigir(LESTE, 'trote');
      if (!c.correndo()) c.comandar({ acao: 'segurar' } as never, w, []);
      c.passo(DT, w, []);
      const p = i < 90 ? c.pos : v2(c.pos.x + dx, c.pos.y + dy);
      expect(distance(p, inteiro.por[i]), `passo ${i}`).toBeLessThan(0.01);
    }
  });
});

it('na curva, o corpo se deita para dentro, até o limite, e volta', () => {
  const gira = (lado: number): number => { const d = new DeitaNaCurva(); let r = 0; for (let i = 0; i < 60; i++) r = d.quadro(DT, lado * i * DT * 3, 5.8, 0.22, 14); return r; };
  expect(gira(1)).toBeGreaterThan(0.1);
  expect(gira(-1)).toBeCloseTo(-gira(1), 6);
  const d = new DeitaNaCurva();
  for (let i = 0; i < 60; i++) expect(Math.abs(d.quadro(DT, i, 50, 5, 14))).toBeLessThanOrEqual((14 * Math.PI) / 180 + 1e-9);
  for (let i = 0; i < 60; i++) d.quadro(DT, 59, 5.8, 0.22, 14);
  expect(Math.abs(d.agora)).toBeLessThan(0.001);
});
