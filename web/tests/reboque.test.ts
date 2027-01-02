/** O reboque (docs/guias/golpes.md): a ponta do chão só anda pela linha do tronco, e quem o leva dá a volta sem passar por cima. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { golpesDe } from '../src/sim/golpes';
import { Manobra, rebocar, virarSemCruzar } from '../src/sim/reboque';
import { Rng } from '../src/sim/rng';
import { centroDoTronco, naVara, pontaNoChao, varaDe, type Vara } from '../src/sim/tronco_levado';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDoLobo, lerLobo } from './apoio/lobo';
import { troncoDe } from './apoio/solta';

const SEMENTES = [1, 2, 3, 5, 8, 13, 21, 34], TAU = 2 * Math.PI;
/** Uma vara qualquer, pega perto de uma das pontas, no eixo ou na casca. */
function pega(r: Rng, naCasca: boolean): { v: Vara; s: number; o: number; chao: number } {
  const g = r.range(0, TAU), L = r.range(2, 6), praPonta = r.next() < 0.5, s = L * (praPonta ? r.range(0, 0.35) : r.range(0.65, 1));
  return { v: { x: r.range(-9, 9), z: r.range(-9, 9), dx: Math.cos(g), dz: Math.sin(g), L }, s, o: naCasca ? r.range(-0.25, 0.25) : 0, chao: praPonta ? L : 0 };
}
describe.each([['no eixo', false], ['na casca', true]])('a vara pega %s', (_n, naCasca) => {
  it.each(SEMENTES)('a boca vai aonde quer, e a ponta do chão nunca anda de lado; semente %i', (sem) => {
    const r = new Rng(sem), p = pega(r, naCasca);
    let { v } = p, rumo = r.range(0, TAU);
    for (let i = 0; i < 3000; i++) {
      rumo += r.range(-0.3, 0.3);
      const era = naVara(v, p.s, p.o), passo = r.range(0, 0.09), boca = { x: era.x + Math.cos(rumo) * passo, z: era.z + Math.sin(rumo) * passo }, g = naVara(v, p.chao, 0);
      v = rebocar(v, p.s, p.o, p.chao, boca)!;
      const m = naVara(v, p.s, p.o), h = naVara(v, p.chao, 0);
      expect(Math.hypot(m.x - boca.x, m.z - boca.z)).toBeLessThan(1e-9);
      expect(Math.hypot(v.dx, v.dz)).toBeCloseTo(1, 9);
      expect(Math.abs((h.x - g.x) * -v.dz + (h.z - g.z) * v.dx), `${i}`).toBeLessThan(1e-9);
      expect(Math.hypot(h.x - g.x, h.z - g.z)).toBeLessThan(passo * (naCasca ? 1.05 : 1) + 1e-9);
    }
  });
  it.each(SEMENTES)('na volta em torno da ponta do chão, ela fica onde estava; semente %i', (sem) => {
    const r = new Rng(sem), p = pega(r, naCasca), g = naVara(p.v, p.chao, 0), b = naVara(p.v, p.s, p.o), raio = Math.hypot(b.x - g.x, b.z - g.z), de = Math.atan2(b.z - g.z, b.x - g.x), n = r.int(40, 400);
    let { v } = p;
    for (let i = 1; i <= n; i++) {
      const a = de + (TAU * i) / n;
      v = rebocar(v, p.s, p.o, p.chao, { x: g.x + raio * Math.cos(a), z: g.z + raio * Math.sin(a) })!;
      const h = naVara(v, p.chao, 0);
      expect(Math.hypot(h.x - g.x, h.z - g.z)).toBeLessThan(1e-9);
    }
    expect([v.x, v.z, v.dx, v.dz]).toEqual([p.v.x, p.v.z, p.v.dx, p.v.dz].map((q) => expect.closeTo(q, 7)));
  });
});
it('puxada em linha, vem atrás; contra ela, recua pela própria linha; em cima da ponta, não há para onde apontar', () => {
  const v: Vara = { x: 0, z: 0, dx: 1, dz: 0, L: 4 }, r = { ...v };
  for (const x of [5, 3]) expect(rebocar(v, 4, 0, 0, { x, z: 0 })).toEqual({ ...r, x: x - 4, z: 0, dz: expect.closeTo(0, 12) });
  expect(rebocar(v, 4, 0, 0, { x: 0, z: 0 })).toBeNull();
});
describe('o corpo', () => {
  it.each(SEMENTES)('vira pelo lado livre, no ritmo dele, e nunca passa por cima da vara; semente %i', (sem) => {
    const r = new Rng(sem), un = (a: number): { x: number; y: number } => ({ x: Math.cos(a), y: Math.sin(a) }), ang = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)));
    for (let k = 0; k < 40; k++) {
      const vara = un(r.range(0, TAU)), folga = r.range(0.2, 0.9), quer = un(r.range(0, TAU));
      let olha = un(Math.atan2(vara.y, vara.x) + r.range(-1.5, 1.5));
      for (let i = 0; i < 200; i++) {
        const era = olha;
        olha = virarSemCruzar(olha, quer, 0.05, vara, folga, 0.1);
        expect(ang(olha, era)).toBeLessThan(0.0501);
        expect(ang({ x: -olha.x, y: -olha.y }, vara)).toBeGreaterThan(folga - 1e-6);
      }
      expect(ang(olha, quer)).toBeLessThan(ang({ x: -quer.x, y: -quer.y }, vara) >= folga ? 1e-6 : 2 * folga + 1e-6);
    }
  });
  it.each(SEMENTES)('levando, não dá a volta à toa: espera encostado, e a vara que se alinha atrás da boca o solta; semente %i', (sem) => {
    const r = new Rng(sem), lado = r.next() < 0.5 ? 1 : -1, quer = { x: 1, y: 0 };
    let v: Vara = { x: 0, z: 0, dx: Math.cos(lado * r.range(0.5, 1.2)), dz: 0, L: 4 }, girou = 0;
    v.dz = -lado * Math.sqrt(1 - v.dx * v.dx);
    // O corpo encostado do outro lado do rumo.
    let olha = { x: v.dx * Math.cos(0.42) + lado * v.dz * Math.sin(0.42), y: v.dz * Math.cos(0.42) - lado * v.dx * Math.sin(0.42) };
    for (let i = 0; i < 1500; i++) {
      const era = olha, m = naVara(v, 4, 0);
      v = rebocar(v, 4, 0, 0, { x: m.x + 0.01, z: m.z })!;
      olha = virarSemCruzar(olha, quer, 0.05, { x: -v.dx, y: -v.dz }, 0.42, 0.1, true);
      girou += Math.acos(Math.min(1, olha.x * era.x + olha.y * era.y));
      expect(olha.x * v.dx + olha.y * v.dz).toBeLessThan(Math.cos(0.42) + 1e-6);
    }
    expect(girou).toBeLessThan(2);
    expect(olha.x).toBeGreaterThan(Math.cos(0.45));
  });
  it('sem vara, vira pelo lado mais curto; e quem começa em cima dela sai dali', () => {
    expect(virarSemCruzar({ x: 1, y: 0 }, { x: 0, y: -1 }, 0.1, null, 0.4, 1).y).toBeCloseTo(-Math.sin(0.1), 9);
    expect(Math.abs(virarSemCruzar({ x: 1, y: 0 }, { x: 1, y: 0 }, 0.1, { x: -1, y: 0 }, 0.4, 1).y)).toBeCloseTo(Math.sin(0.4), 9);
  });
});

describe('a manobra de quem arrasta de costas', () => {
  const FOLGA = Math.PI / 4, RECUA = 2.1, NA_ROTA = 1, volta = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
  /** Vira ele por `n` quadros, com o rumo em `q(i)`; recuando, a vara gira `gira` e leva os dois. Devolve os sentidos do giro e onde parou. */
  const fazer = (m: Manobra, a0: number, rumo: (i: number) => number, { folga = FOLGA, recua = RECUA, caminho = false, gira = 0, n = 400, preso = false } = {}): { trocas: number; a: number; fez: string[] } => {
    let a = a0, trocas = 0, era = 0, andou = 0;
    const fez: string[] = [];
    for (let i = 0; i < n; i++) {
      const q = volta(rumo(i) + andou);
      let falta = m.virar(a, q, folga, recua, caminho);
      if (preso && (m.faz === 'recua' || m.faz === 'encostado')) falta = m.falhou(a, q, folga, recua, caminho, true);
      const g = Math.max(-0.05, Math.min(0.05, falta)), puxa = m.faz === 'recua' || m.faz === 'encostado' ? gira * Math.sign(a) : 0;
      if (Math.abs(g) > 1e-3) { if (era && Math.sign(g) !== era) trocas++; era = Math.sign(g); }
      if (fez[fez.length - 1] !== String(m.faz)) fez.push(String(m.faz));
      a = volta(a + g + puxa);
      andou += puxa;
    }
    return { trocas, a, fez };
  };
  it('recuar que falha vira volta, e a volta vai até o outro lado: não desfaz um pelo outro', () => {
    for (const lado of [1, -1]) for (const q of [0.2, 0.5, 0.9]) {
      const f = fazer(new Manobra(), lado * 1.2, () => -lado * q, { preso: true });
      expect(f.fez.slice(0, 1), `${q}`).toEqual(['volta']);
      expect(f.trocas, `${q}`).toBe(0);
      expect(Math.sign(f.a)).toBe(-lado);
      expect(Math.abs(f.a)).toBeCloseTo(Math.max(FOLGA, q), 1);
    }
  });
  it('a volta começada aguenta o rumo que treme em cima do limite', () => {
    for (const lado of [1, -1]) {
      const limite = RECUA - FOLGA, f = fazer(new Manobra(), lado * 1.2, (i) => -lado * (limite + (i % 2 ? 0.05 : -0.04) + (i ? 0 : 0.1)), { n: 70 });
      expect(f.fez).toEqual(['volta']);
      expect(f.trocas).toBe(0);
    }
  });
  it('recuando, o rumo que passa do limite em que ele começaria pela volta o faz dar a volta; o que só cruza a vara, não', () => {
    const perto = fazer(new Manobra(), -1, (i) => Math.min(0.9, -0.3 + i * 0.03)), longe = fazer(new Manobra(), -1, (i) => Math.min(2, -0.3 + i * 0.03));
    expect(perto.fez).toEqual(['recua']);
    expect(longe.fez.slice(0, 2)).toEqual(['recua', 'volta']);
  });
  it('no caminho, recuar com o rumo fugindo não rende, e ele dá a volta; com a vara girando, segue recuando', () => {
    expect(fazer(new Manobra(), -1, (i) => 0.05 + i * 0.01, { caminho: true, recua: NA_ROTA + FOLGA, n: 60 }).fez).toEqual(['recua', 'volta']);
    expect(fazer(new Manobra(), -1, () => 0.15, { caminho: true, recua: NA_ROTA, gira: 0.01 }).fez).toEqual(['recua', 'null']);
  });
  it('a vara puxada em linha não gira: o passo entorta para o lado do rumo; de lado, sai reto', () => {
    for (const lado of [1, -1]) {
      expect(Math.sign(Manobra.torto(lado * 1.8, lado * 0.3, lado * 1.7))).toBe(-lado);
      expect(Manobra.torto(lado * 1.8, lado * 0.3, -lado * 0.5)).toBe(0);
      expect(Manobra.torto(lado * 0.8, lado * 0.1, 0)).toBe(0);
    }
  });
});

describe('no jogo', () => {
  let flora: ReturnType<typeof criarFloraDeTeste>, lobo: GLTF;
  beforeAll(async () => { flora = criarFloraDeTeste(floraDoJogo()); lobo = await lerLobo(); });
  const { leva_kg: LEVA } = golpesDe('lobo').carrega!, ALI = { x: 30, z: 20 };
  it.each(SEMENTES.flatMap((s) => (['leva', 'arrasta'] as const).map((q) => [q, s] as const)))('%s pela ponta, para onde quiser: a do chão não vai de lado e o corpo não cruza o tronco; semente %i', (qual, sem) => {
    const r = new Rng(sem), it0 = troncoDe(r, LEVA * (qual === 'leva' ? 1.3 : 2.5), ALI, [0.9, 0.96]), v0 = varaDe(it0), lado = r.next() < 0.5 ? 1 : -1;
    const p = criarPalcoDoLobo(flora, lobo, { troncos: [it0], rumo: Math.atan2(-v0.dx * lado, v0.dz * lado), de: { x: ALI.x - v0.dz * lado, z: ALI.z + v0.dx * lado } });
    for (let i = 0; i < 20; i++) p.quadro();
    p.corpo.golpear(ALI);
    for (let i = 0; i < 150 && !p.corpo.golpes.preso; i++) p.quadro();
    expect([!!p.corpo.golpes.preso, p.corpo.golpes.arrasta]).toEqual([true, qual === 'arrasta']);
    const grupo = p.palco.children.find((c) => c.name === 'tronco-levado')!, chao = pontaNoChao(v0.L, centroDoTronco(it0), v0.L * 0.93);
    expect(chao).toBe(0);
    for (let i = 0; i < 40; i++) p.quadro();
    // A raiz é a origem do item: onde ela está no desenho de agora.
    const raiz = (): { x: number; z: number } => { const q = grupo.localToWorld(grupo.position.clone().set(it0.x, it0.y, it0.z)); return { x: q.x, z: q.z }; };
    const ponta = (): { x: number; z: number } => { const q = grupo.localToWorld(grupo.position.clone().set(it0.x + v0.dx * v0.L, it0.y, it0.z + v0.dz * v0.L)); return { x: q.x, z: q.z }; };
    let g = raiz(), rumo = r.range(0, TAU), andou = 0, cruzou = 0;
    for (let i = 0; i < 480 && p.corpo.golpes.preso; i++) {
      if (i % 80 === 0) rumo = r.range(0, TAU);
      const q = p.quadro(rumo), h = raiz(), t = ponta(), l = Math.hypot(t.x - h.x, t.z - h.z), dx = (t.x - h.x) / l, dz = (t.z - h.z) / l;
      expect(Math.abs((h.x - g.x) * -dz + (h.z - g.z) * dx), `${i}`).toBeLessThan(1e-4);
      andou += Math.hypot(h.x - g.x, h.z - g.z);
      // O corpo fica atrás da boca, e o tronco vai dela para a raiz.
      if (q.olhar.x * dx + q.olhar.y * dz > Math.cos(0.3)) cruzou++;
      g = h;
    }
    expect(andou).toBeGreaterThan(0.5);
    expect(cruzou).toBe(0);
  });
});
