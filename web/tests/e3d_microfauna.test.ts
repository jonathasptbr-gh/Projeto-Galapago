import { afterEach, describe, expect, it } from 'vitest';
import { Comidos, procurarNoBuffer } from '../src/sim/comer';
import {
  ESCADA, aproveitamento, come, dietaInicial, nutricao, podePastar, proximaDieta, type Dieta, type ItemEscada,
} from '../src/sim/dieta';
import {
  E3C, ESPECIES_FRUTO, FRUTOS_TESTE, PASSO_FRUTO, estadoAgora, fenologiaDe, indiceDaEspecie, novosBuffersFruto, posicaoNaQueda, preencherFrutos,
} from '../src/sim/frutos';
import { Quedas } from '../src/sim/derrubar';
import {
  DEFS_MICRO, Microfauna, capturaDe, densidade, habitatEm, type ContextoMicro, type JogadorMicro, type MundoMicro,
} from '../src/sim/microfauna';

/** Um mundo de mentira: planície seca para x < 20, água rasa de 20 a 30, funda além. */
const mundo: MundoMicro = {
  prof: (x) => (x < 20 ? 0 : x < 30 ? 0.2 : 2),
  bioma: () => 'planicie',
  junco: (x, z) => ({ x: x + 1.5, z }),
};
const ctx = (o: Partial<ContextoMicro> = {}): ContextoMicro => ({
  estacao: 0, noite: false, dias: 0, come: () => true, comFome: true, ...o,
});
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o,
});

describe('E3d — dieta', () => {
  it('cada dieta come o que é dela (herbívora pasta, carnívora não aproveita fruta, onívora sem grama)', () => {
    expect(come('herbivora', 'grama')).toBe(true);
    expect(come('herbivora', 'fruta')).toBe(true);
    expect(come('herbivora', 'micro')).toBe(false);
    expect(come('herbivora', 'presa')).toBe(false);
    expect(come('carnivora', 'micro')).toBe(true);
    expect(come('carnivora', 'presa')).toBe(true);
    expect(come('carnivora', 'fruta')).toBe(false);
    expect(come('carnivora', 'grama')).toBe(false);
    expect(come('onivora', 'micro')).toBe(true);
    expect(come('onivora', 'fruta')).toBe(true);
    expect(come('onivora', 'presa')).toBe(true);
    expect(come('onivora', 'grama')).toBe(false);
    expect(nutricao('carnivora', 'fruta', 0.15)).toBe(0);
    expect(nutricao('onivora', 'grama')).toBe(0);
    expect(nutricao('herbivora', 'rato')).toBe(0);
  });

  it('cada dieta aproveita mais o que é dela; a onívora é generalista', () => {
    expect(aproveitamento('herbivora', 'fruta')).toBeGreaterThan(aproveitamento('onivora', 'fruta'));
    expect(aproveitamento('carnivora', 'micro')).toBeGreaterThan(aproveitamento('onivora', 'micro'));
    expect(nutricao('carnivora', 'presa')).toBeGreaterThan(nutricao('onivora', 'presa'));
    expect(nutricao('herbivora', 'grama')).toBeGreaterThan(ESCADA.grama);
  });

  it('padrão onívora, guardada, e o botão gira herbívora → carnívora → onívora', () => {
    expect(dietaInicial(null)).toBe('onivora');
    expect(dietaInicial('xx')).toBe('onivora');
    expect(dietaInicial('carnivora')).toBe('carnivora');
    let d: Dieta = 'herbivora';
    const vistas: Dieta[] = [d];
    for (let i = 0; i < 3; i++) vistas.push((d = proximaDieta(d)));
    expect(vistas).toEqual(['herbivora', 'carnivora', 'onivora', 'herbivora']);
  });

  it('a herbívora pasta parada, no seco, com fome; as outras não', () => {
    const base = { parada: true, noSeco: true, fome: 0.5, saciada: 0.98, desdeS: 1 };
    expect(podePastar({ ...base, dieta: 'herbivora' })).toBe(true);
    expect(podePastar({ ...base, dieta: 'onivora' })).toBe(false);
    expect(podePastar({ ...base, dieta: 'carnivora' })).toBe(false);
    expect(podePastar({ ...base, dieta: 'herbivora', parada: false })).toBe(false);
    expect(podePastar({ ...base, dieta: 'herbivora', noSeco: false })).toBe(false);
    expect(podePastar({ ...base, dieta: 'herbivora', fome: 0.99 })).toBe(false);
  });
});

describe('E3d — escada de qualidade', () => {
  /** Os degraus da escada, do mais fraco ao mais forte (cada grupo com a mesma qualidade). */
  const DEGRAUS: readonly (readonly ItemEscada[])[] = [
    ['grama', 'insetos'],
    ['rato', 'passaro', 'sapo', 'cigarra'],
    ['peixe'],
    ['fruta'],
    ['presa'],
  ];

  it('grama e insetos < rato, pássaro, sapo, cigarra < peixe < fruta < presa', () => {
    for (let i = 0; i < DEGRAUS.length; i++) {
      const v = ESCADA[DEGRAUS[i][0]];
      for (const item of DEGRAUS[i]) expect(ESCADA[item]).toBe(v);
      if (i > 0) expect(v).toBeGreaterThan(ESCADA[DEGRAUS[i - 1][0]]);
    }
  });

  it('quanto mais comum, mais fraca: a densidade cai degrau a degrau (insetos > bichos pequenos)', () => {
    expect(DEFS_MICRO.especies.insetos.densidade).toBeGreaterThan(DEFS_MICRO.especies.rato.densidade);
  });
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

  it('insetos e cigarra são comidos ao passar (andando, com fome); parada ou saciada, não', () => {
    const b = { x: 0.5, z: 0, esp: 'insetos' as const };
    expect(capturaDe(b, 'passar', 0.5, jog({ movendo: true }), ctx(), null)).toBe('passar');
    expect(capturaDe(b, 'passar', 0.5, jog(), ctx(), null)).toBeNull();
    expect(capturaDe(b, 'passar', 0.5, jog({ movendo: true }), ctx({ comFome: false }), null)).toBeNull();
    expect(capturaDe(b, 'passar', 0.5, jog({ movendo: true }), ctx({ come: () => false }), null)).toBeNull();
    expect(capturaDe(b, 'passar', 2, jog({ movendo: true }), ctx(), null)).toBeNull();
  });

  it('a caminhada não pega; a corrida e o pouso do bote pegam; nadando, nada', () => {
    const b = { x: 0.5, z: 0, esp: 'rato' as const };
    expect(capturaDe(b, 'caca', 0.5, jog({ movendo: true }), ctx(), null)).toBeNull();
    expect(capturaDe(b, 'caca', 0.5, jog({ movendo: true, correndo: true }), ctx(), null)).toBe('corrida');
    expect(capturaDe(b, 'caca', 3, jog(), ctx(), { x: 0.6, z: 0.2 })).toBe('bote');
    expect(capturaDe(b, 'caca', 0.5, jog({ correndo: true, nadando: true }), ctx(), null)).toBeNull();
  });

  it('o rato foge para o buraco quando ela chega andando, e a caminhada atrás não o pega', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const rato = mf.bichos.get('teste:rato')!;
    // ela anda até 1 m dele
    const j = jog({ x: rato.x - 1, z: rato.z, movendo: true });
    mf.passo(0.05, j, ctx(), mundo, null);
    expect(rato.estado).toBe('fugindo');
    for (let t = 0; t < 10; t++) {
      // anda atrás dele, a 0,5 m (caminhada: não pega)
      mf.passo(0.1, jog({ x: rato.x - 0.5, z: rato.z, movendo: true }), ctx(), mundo, null);
    }
    expect(mf.bichos.has('teste:rato')).toBe(true);
    expect(rato.estado).toBe('escondido');
    expect(Math.hypot(rato.x - rato.refX, rato.z - rato.refZ)).toBeLessThan(1e-6);
  });

  it('o pássaro foge voando alto; a corrida em cima pega o rato; o bote pega o sapo', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const p = mf.bichos.get('teste:passaro')!;
    for (let k = 0; k < 5; k++) mf.passo(0.1, jog({ x: p.casaX - 1, z: p.casaZ, movendo: true }), ctx(), mundo, null);
    expect(p.voo).toBeGreaterThan(1);
    const l = mf.bichos.get('teste:rato')!;
    const r1 = mf.passo(0.02, jog({ x: l.x - 0.3, z: l.z, movendo: true, correndo: true }), ctx(), mundo, null);
    expect(r1.map((c) => c.esp)).toContain('rato');
    const s = mf.bichos.get('teste:sapo')!;
    // B51c: longe do susto, mas dentro do anel (o anel lido aos poucos ainda se refaz neste quadro).
    const r2 = mf.passo(0.02, jog({ x: s.x + 10, z: s.z }), ctx(), mundo, { x: s.x + 0.4, z: s.z });
    expect(r2.map((c) => `${c.esp}:${c.como}`)).toContain('sapo:bote');
    expect(mf.contagem.sapo).toBe(1);
  });

  it('o sapo foge para o junco da água (a faixa do B40)', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const s = mf.bichos.get('teste:sapo')!;
    expect(s.refX).toBeCloseTo(s.casaX + 1.5, 5);
  });

  it('peixe só no raso; a mira automática do bote mira o bicho à frente, não o de trás nem a nuvem', () => {
    const mf = new Microfauna(7);
    expect(mf.chamar(0, 0, mundo)).toBe(3); // sem água rasa a 12 m, sem peixe
    expect(mf.chamar(15, 0, mundo)).toBe(4);
    const peixe = mf.bichos.get('teste:peixe')!;
    expect(habitatEm(mundo, peixe.x, peixe.z)).toBe('raso');
    const rato = mf.bichos.get('teste:rato')!;
    const de = { x: rato.x - 2, z: rato.z };
    const alvo = mf.alvoDoBote(de, { x: 1, z: 0 }, 4.5, 0.5, ctx());
    expect(alvo && Math.hypot(alvo.x - rato.x, alvo.z - rato.z)).toBeLessThan(0.01);
    expect(mf.alvoDoBote(de, { x: -1, z: 0 }, 1.5, 0.5, ctx())).toBeNull();
    expect(mf.alvoDoBote(de, { x: 1, z: 0 }, 4.5, 0.5, ctx({ come: () => false }))).toBeNull();
  });

  it('volta quando é seguro: ela longe (> 8 m) por 12 s (R18c: o rato demora a confiar; eram 5 s), ou parada escondida; perto e andando, não', () => {
    const mf = new Microfauna(7);
    mf.chamar(0, 0, mundo);
    const r = mf.bichos.get('teste:rato')!;
    r.estado = 'escondido';
    for (let t = 0; t < 60; t++) mf.passo(0.1, jog({ x: r.x + 2, z: r.z, movendo: true }), ctx(), mundo, null);
    expect(r.estado).toBe('escondido');
    // parada escondida a 2 m: volta em ~12 s
    for (let t = 0; t < 115; t++) mf.passo(0.1, jog({ x: r.x + 2, z: r.z, escondida: true }), ctx(), mundo, null);
    expect(r.estado).toBe('escondido');
    for (let t = 0; t < 10; t++) mf.passo(0.1, jog({ x: r.x + 2, z: r.z, escondida: true }), ctx(), mundo, null);
    expect(r.estado).toBe('livre');
    // longe, mas correndo (brusco): não volta
    r.estado = 'escondido';
    for (let t = 0; t < 80; t++) mf.passo(0.1, jog({ x: r.x + 12, z: r.z, movendo: true, correndo: true }), ctx(), mundo, null);
    expect(r.estado).toBe('escondido');
    for (let t = 0; t < 125; t++) mf.passo(0.1, jog({ x: r.x + 12, z: r.z, movendo: true }), ctx(), mundo, null);
    expect(r.estado).toBe('livre');
  });

  it('a população nunca zera e o comido volta em ~1 dia de jogo', () => {
    const mf = new Microfauna(11);
    mf.refazer(0, 0, mundo, ctx({ dias: 0 }));
    expect(mf.bichos.size).toBeGreaterThan(0);
    expect(mf.bichos.size).toBeLessThanOrEqual(DEFS_MICRO.populacao.max);
    const [id, b] = [...mf.bichos].find(([, x]) => x.esp === 'insetos') ?? [...mf.bichos][0];
    const como = b.esp === 'insetos' ? jog({ x: b.x, z: b.z, movendo: true }) : jog({ x: b.x, z: b.z, movendo: true, correndo: true });
    const r = mf.passo(0.01, como, ctx({ dias: 0.1 }), mundo, null);
    expect(r.map((c) => c.id)).toContain(id);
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

describe('E3d — frutos do E3c (queda e mordida no marcado)', () => {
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
      expect(preencherFrutos(pontos, 0.5, buf, undefined, undefined, null, quedas)).toBe(1);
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

  it('com dois frutos da mesma espécie ao alcance, a busca no ponto marcado acha o marcado, não o mais perto', () => {
    FRUTOS_TESTE.maduros = true;
    const iEsp = indiceDaEspecie('macieira');
    const fen = fenologiaDe(iEsp)!;
    const sementes: number[] = [];
    for (let s = 1; sementes.length < 2 && s < 5000; s++) if (estadoAgora(fen, 0.5, s, 0, 0).fase === 'maduro') sementes.push(s);
    const fruto = (x: number, s: number) => [x, 0.8, 0, x, 0, 0, 0, 0, 0, 0, iEsp, s, 0, 0, 0];
    const pontos = new Float32Array([...fruto(0.4, sementes[0]), ...fruto(0.9, sementes[1])]);
    expect(pontos.length).toBe(2 * PASSO_FRUTO);
    const perto = procurarNoBuffer(pontos, 0.5, 0, 0, 0, 1.1, 1.4, ESPECIES_FRUTO, new Comidos(), null);
    expect(perto?.x).toBeCloseTo(0.4, 5);
    // o marcado é o de 0,9 m: procurado no ponto da marca, com folga mínima
    const marcado = procurarNoBuffer(pontos, 0.5, 0.9, 0, 0, 0.08, 1.4, ESPECIES_FRUTO, new Comidos(), null);
    expect(marcado?.x).toBeCloseTo(0.9, 5);
  });
});
