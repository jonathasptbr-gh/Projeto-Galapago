import { afterEach, describe, expect, it } from 'vitest';
import {
  E3C, FRUTOS_TESTE, estadoAgora, fenologiaDe, indiceDaEspecie, novosBuffersFruto, posicaoNaQueda, preencherFrutos,
} from '../src/sim/frutos';
import { Quedas } from '../src/sim/derrubar';
import {
  DEFS_MICRO, Microfauna, densidade, habitatEm, type ContextoMicro, type JogadorMicro, type MundoMicro,
} from '../src/sim/microfauna';

/** Um mundo de mentira: planície seca para x < 20, água rasa de 20 a 30, funda além. */
const mundo: MundoMicro = {
  prof: (x) => (x < 20 ? 0 : x < 30 ? 0.2 : 2),
  bioma: () => 'planicie',
  junco: (x, z) => ({ x: x + 1.5, z }),
};
const ctx = (o: Partial<ContextoMicro> = {}): ContextoMicro => ({
  estacao: 0, noite: false, dias: 0, ...o,
});
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 0, z: 0, movendo: false, correndo: false, noAr: false, escondida: false, ...o,
});

describe('E3d — microfauna', () => {
  it('o habitat do lugar: raso, beira, campo, pedra, mata; sem lugar na água funda', () => {
    expect(habitatEm(mundo, 25, 0)).toBe('raso');
    expect(habitatEm(mundo, 35, 0)).toBeNull();
    expect(habitatEm(mundo, 18, 0)).toBe('beira');
    expect(habitatEm(mundo, 0, 0)).toBe('campo');
    expect(habitatEm({ ...mundo, bioma: () => 'montanha' }, 0, 0)).toBe('pedra');
    expect(habitatEm({ ...mundo, bioma: () => 'floresta' }, 0, 0)).toBe('mata');
  });

  it('o rato foge para o buraco quando ela chega andando, e a caminhada atrás não o alcança', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const rato = mf.bichos.get('teste:rato')!;
    // ela anda até 1 m dele
    const j = jog({ x: rato.x - 1, z: rato.z, movendo: true });
    mf.passo(0.05, j, ctx(), mundo);
    expect(rato.estado).toBe('fugindo');
    for (let t = 0; t < 10; t++) {
      // anda atrás dele, a 0,5 m
      mf.passo(0.1, jog({ x: rato.x - 0.5, z: rato.z, movendo: true }), ctx(), mundo);
    }
    expect(mf.bichos.has('teste:rato')).toBe(true);
    expect(rato.estado).toBe('escondido');
    expect(Math.hypot(rato.x - rato.refX, rato.z - rato.refZ)).toBeLessThan(1e-6);
  });

  it('o pássaro foge voando alto; a corrida em cima do rato só o espanta', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const p = mf.bichos.get('teste:passaro')!;
    for (let k = 0; k < 5; k++) mf.passo(0.1, jog({ x: p.casaX - 1, z: p.casaZ, movendo: true }), ctx(), mundo);
    expect(p.voo).toBeGreaterThan(1);
    const l = mf.bichos.get('teste:rato')!;
    mf.passo(0.02, jog({ x: l.x - 0.3, z: l.z, movendo: true, correndo: true }), ctx(), mundo);
    expect(mf.bichos.get('teste:rato')).toBe(l);
    expect(l.estado).toBe('fugindo');
  });

  it('o sapo foge para o junco da água (a faixa do B40)', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const s = mf.bichos.get('teste:sapo')!;
    expect(s.refX).toBeCloseTo(s.casaX + 1.5, 5);
  });

  it('peixe só no raso', () => {
    const mf = new Microfauna(7);
    expect(mf.chamar(0, 0, mundo)).toBe(3); // sem água rasa a 12 m, sem peixe
    expect(mf.chamar(15, 0, mundo)).toBe(4);
    const peixe = mf.bichos.get('teste:peixe')!;
    expect(habitatEm(mundo, peixe.x, peixe.z)).toBe('raso');
  });

  it('volta quando é seguro: ela longe (> 8 m) por 12 s (R18c: o rato demora a confiar; eram 5 s), ou parada escondida; perto e andando, não', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const r = mf.bichos.get('teste:rato')!;
    r.estado = 'escondido';
    for (let t = 0; t < 60; t++) mf.passo(0.1, jog({ x: r.x + 2, z: r.z, movendo: true }), ctx(), mundo);
    expect(r.estado).toBe('escondido');
    // parada escondida a 2 m: volta em ~12 s
    for (let t = 0; t < 115; t++) mf.passo(0.1, jog({ x: r.x + 2, z: r.z, escondida: true }), ctx(), mundo);
    expect(r.estado).toBe('escondido');
    for (let t = 0; t < 10; t++) mf.passo(0.1, jog({ x: r.x + 2, z: r.z, escondida: true }), ctx(), mundo);
    expect(r.estado).toBe('livre');
    // longe, mas correndo (brusco): não volta
    r.estado = 'escondido';
    for (let t = 0; t < 80; t++) mf.passo(0.1, jog({ x: r.x + 12, z: r.z, movendo: true, correndo: true }), ctx(), mundo);
    expect(r.estado).toBe('escondido');
    for (let t = 0; t < 125; t++) mf.passo(0.1, jog({ x: r.x + 12, z: r.z, movendo: true }), ctx(), mundo);
    expect(r.estado).toBe('livre');
  });

  it('a população nunca zera e o queimado volta em ~1 dia de jogo', () => {
    const mf = new Microfauna(11);
    mf.refazer(0, 0, mundo, ctx({ dias: 0 }));
    expect(mf.bichos.size).toBeGreaterThan(0);
    expect(mf.bichos.size).toBeLessThanOrEqual(DEFS_MICRO.populacao.max);
    const [id, b] = [...mf.bichos].find(([, x]) => x.esp === 'insetos') ?? [...mf.bichos][0];
    mf.passo(0.01, jog({ x: 40, z: 40 }), ctx({ dias: 0.1 }), mundo, { abalos: [{ tipo: 'fogo', x: b.x, z: b.z }] });
    expect(mf.bichos.has(id)).toBe(false);
    mf.refazer(0, 0, mundo, ctx({ dias: 0.9 }));
    expect(mf.bichos.has(id)).toBe(false);
    mf.refazer(0, 0, mundo, ctx({ dias: 1.2 }));
    expect(mf.bichos.has(id)).toBe(true);
  });

  it('estação e hora: no inverno menos insetos e sapos e mais ratos; à noite menos pássaros', () => {
    expect(densidade('insetos', 3, false)).toBeLessThan(densidade('insetos', 0, false));
    expect(densidade('sapo', 3, false)).toBeLessThan(densidade('sapo', 0, false));
    expect(densidade('rato', 3, false)).toBeGreaterThan(densidade('rato', 0, false));
    expect(densidade('passaro', 0, true)).toBeLessThan(densidade('passaro', 0, false));
    // nunca zera: toda espécie tem densidade > 0 em toda estação e hora
    for (const e of Object.keys(DEFS_MICRO.especies) as Array<keyof typeof DEFS_MICRO.especies>) {
      for (let s = 0; s < 4; s++) for (const n of [false, true]) expect(densidade(e, s, n)).toBeGreaterThan(0);
    }
    const conta = (estacao: number, noite: boolean): number => {
      const mf = new Microfauna(3);
      let n = 0;
      for (let i = -40; i < 40; i++) for (let k = -40; k < 40; k++) n += mf.daCelula(i, k, mundo, ctx({ estacao, noite })).filter((b) => b.esp === 'insetos').length;
      return n;
    };
    expect(conta(3, false)).toBeLessThan(conta(1, false));
  });
});

describe('E3d — frutos do E3c (queda)', () => {
  afterEach(() => {
    FRUTOS_TESTE.maduros = false;
  });

  it('B42 (fixo desde o R19): o fruto no chão fica acima da grama', () => {
    FRUTOS_TESTE.maduros = true;
    const iEsp = indiceDaEspecie('macieira');
    const fen = fenologiaDe(iEsp)!;
    let s = 1;
    while (estadoAgora(fen, 0.5, s, 0, 0).fase !== 'maduro') s++;
    const pontos = new Float32Array([0, 2, 0, 0.3, 0, 0, 0, 0, 0, 0, iEsp, s, 0, 0, 0]);
    const quedas = new Quedas();
    quedas.marcar(s, 0, 0, 0.5);
    const mede = (): { y: number; esc: number } => {
      const buf = novosBuffersFruto(1);
      expect(preencherFrutos(pontos, 0.5, buf, undefined, undefined, quedas)).toBe(1);
      return { y: buf.matrizes[13], esc: buf.matrizes[0] };
    };
    const novo = mede();
    // O chão é 0: o fruto deita meio afundado (r × 0,55) e sobe `chao_sobe` acima da grama.
    expect(novo.esc).toBeGreaterThan(0);
    expect(novo.y).toBeGreaterThan(E3C.chao_sobe);
  });

  it('a queda: sai do galho, cai, quica uma vez e assenta no chão', () => {
    const g: [number, number, number] = [0, 3, 0];
    const c: [number, number, number] = [0.4, 0.1, 0.2];
    expect(posicaoNaQueda(0, g, c)).toEqual([0, 3, 0]);
    const fim = posicaoNaQueda(1, g, c);
    expect(fim[0]).toBeCloseTo(0.4, 6);
    expect(fim[1]).toBeCloseTo(0.1, 6);
    expect(fim[2]).toBeCloseTo(0.2, 6);
    // desce sem subir até tocar o chão
    let ant = 3;
    for (let t = 0.05; t <= 0.65; t += 0.05) {
      const y = posicaoNaQueda(t, g, c)[1];
      expect(y).toBeLessThanOrEqual(ant + 1e-9);
      ant = y;
    }
    // o quique sobe acima do chão (até 0,35 u)
    const topo = posicaoNaQueda(0.825, g, c)[1];
    expect(topo).toBeGreaterThan(0.1 + 0.2);
    expect(topo).toBeLessThanOrEqual(0.1 + 0.35 + 1e-9);
  });

});
