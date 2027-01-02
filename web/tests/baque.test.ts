import { describe, expect, it } from 'vitest';
import corteJson from '../../dados/corte.json';
import terrenosJson from '../../dados/terrenos.json';
import { MAX_DO_BAQUE, MODO_PECA, SoltasNoVento, DO_BAQUE } from '../src/sim/ar_vento';
import { MAX_POEIRA_DO_BAQUE, PoeiraDoBaque, naFaixa, sairDeLado, sortearBaque, type Baque, type Barreira, type Quem, type Vao } from '../src/sim/baque';
import { CenarioVivo } from '../src/sim/cenario_vivo';
import { girarNaQueda, quandoGira, type Queda } from '../src/sim/corte';
import { FOLHAGENS } from '../src/sim/folhas_especie';
import { Levantado } from '../src/sim/levantado';
import { Microfauna, novoBicho } from '../src/sim/microfauna';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng, distAoSegmento } from '../src/sim/rng';
import { criarCriatura } from '../src/sistemas/criatura';
import type { Jogo } from '../src/sistemas/tipos';
import { chaoDoVento } from './apoio/chao_do_vento';

// VF1e (docs/guias/arvores.md#corte-e-queda): a árvore que bate no chão.
const SEMENTES = [1, 7, 42, 99, 1234, 777];
const FAIXA = { x: 0, z: 0, x1: 10, z1: 0, raio: 0.4 };
const vao = (o: Partial<Vao> = {}): Vao => ({ faixa: FAIXA, dt: 1 / 30, falta: () => 0, barra: [], firme: () => true, fundura: () => 0, ...o });
const ELA = { raio: 0.2, alto: 0.9, passa: 0.12, fundo: 0.5 };
const pedra = (x: number, z: number, raio: number, altura = 1): Barreira => ({ ax: x, az: z, bx: x, bz: z, raio, altura });

describe.each(SEMENTES)('quem está no caminho, semente %i', (s) => {
  const r = new Rng(s);
  /** Pedras e troncos espalhados, um barranco e água funda de um lado. */
  const barra: Barreira[] = Array.from({ length: 14 }, () => pedra(r.range(-1, 11), r.range(-2.5, 2.5), r.range(0.15, 0.6)));
  barra.push({ ax: 3, az: 1.5, bx: 7, bz: 2.2, raio: 0.3, altura: 0.6 });
  const fundura = (_x: number, z: number): number => (z < -1.1 ? 2 : 0), firme = (x: number, _z: number): boolean => x < 9.5;
  const mundo = { barra, fundura, firme };
  const quem = Array.from({ length: 300 }, (): Quem => ({ ...ELA, x: r.range(-1, 11), z: r.range(-0.8, 0.8) })).filter((q) => barra.every((c) => distAoSegmento(q.x, q.z, c.ax, c.az, c.bx, c.bz) >= c.raio + q.raio) && firme(q.x, q.z));
  const dentro = quem.filter((q) => naFaixa(FAIXA, q.x, q.z, q.raio));
  it('sai do tronco pelo mais perto, e nunca para dentro de pedra, outro tronco, paredão ou água funda', () => {
    expect(dentro.length).toBeGreaterThan(20);
    let sairam = 0;
    for (const q of dentro) {
      const ate = sairDeLado(vao(mundo), q);
      if (!ate) continue;
      sairam++;
      expect(naFaixa(FAIXA, ate.x, ate.z, q.raio)).toBe(false);
      for (const c of barra) expect(distAoSegmento(ate.x, ate.z, c.ax, c.az, c.bx, c.bz)).toBeGreaterThanOrEqual(c.raio + q.raio - 1e-9);
      expect(fundura(ate.x, ate.z)).toBeLessThanOrEqual(q.fundo);
      expect(firme(ate.x, ate.z)).toBe(true);
      expect(Math.hypot(ate.x - q.x, ate.z - q.z)).toBeLessThanOrEqual(corteJson.baque.sai_ate_m);
    }
    expect(sairam / dentro.length).toBeGreaterThan(0.9);
  });
  it('sem nada em volta, é só o bastante para sair; e quem não está embaixo não se mexe', () => {
    for (const q of dentro) {
      const ate = sairDeLado(vao(), q)!;
      expect(Math.hypot(ate.x - q.x, ate.z - q.z)).toBeCloseTo(FAIXA.raio + q.raio + corteJson.baque.folga_m - distAoSegmento(q.x, q.z, FAIXA.x, FAIXA.z, FAIXA.x1, FAIXA.z1), 9);
    }
    for (const q of quem) if (!dentro.includes(q)) expect(sairDeLado(vao(), q)).toBeNull();
    // Atrás do pé, o toco é um pouco mais largo que o tronco: passa dele, e não mais que isso.
    const q = { ...ELA, x: -0.52, z: 0.1 }, ate = sairDeLado(vao({ barra: [pedra(0, 0, 0.5)] }), q)!;
    expect(Math.hypot(ate.x, ate.z)).toBeGreaterThanOrEqual(0.5 + q.raio);
    expect(Math.hypot(ate.x - q.x, ate.z - q.z)).toBeLessThan(0.5 + q.raio + 0.05 - Math.hypot(q.x, q.z) + 1e-9);
  });
  it('sai aos poucos, e já está fora quando o tronco chega, em qualquer taxa de quadros', () => {
    for (const dt of [1 / 60, 1 / 24, 0.11]) for (const q of dentro.slice(0, 20)) {
      if (!sairDeLado(vao(mundo), q)) continue;
      const o = { ...q };
      let maior = 0;
      for (let t = 0.5; ; t -= dt) {
        const ate = sairDeLado(vao({ ...mundo, dt, falta: () => t }), o);
        if (t > corteJson.baque.antes_s) expect(ate).toBeNull();
        if (ate) {
          maior = Math.max(maior, Math.hypot(ate.x - o.x, ate.z - o.z));
          Object.assign(o, ate);
        }
        if (t <= 0) break;
      }
      expect(naFaixa(FAIXA, o.x, o.z, o.raio)).toBe(false);
      if (dt < 0.02) expect(maior).toBeLessThan(0.35);
    }
  });
});

describe('os casos do caminho', () => {
  it('a pedra baixa não barra; cercado, ele fica onde está; quem nada continua na água', () => {
    const q = { ...ELA, x: 5, z: 0.1 };
    expect(sairDeLado(vao({ barra: [pedra(5, 0.9, 0.3, 0.1)] }), q)!.x).toBeCloseTo(5, 6);
    expect(sairDeLado(vao({ firme: () => false }), q)).toBeNull();
    expect(sairDeLado(vao({ fundura: () => 2 }), q)).not.toBeNull();
    expect(sairDeLado(vao({ fundura: (_x, z) => (Math.abs(z) > 0.3 ? 2 : 0) }), q)).toBeNull();
  });
  it('em cima de uma ponte, sai andando por ela', () => {
    const ponte = { ax: 5, az: -4, bx: 5, bz: 4, raio: 0.35, altura: 0.7 };
    const ate = sairDeLado(vao({ barra: [ponte], fundura: (x) => (Math.abs(x - 5) > 0.35 ? 2 : 0) }), { ...ELA, x: 5, z: 0.1 })!;
    expect(Math.abs(ate.x - 5)).toBeLessThan(0.35);
    expect(ate.z).toBeGreaterThan(0.6);
  });
  it('a hora em que o tronco chega a um ângulo é o inverso da queda', () => {
    for (const desce of [-0.4, 0, 0.5]) for (const escala of [0.5, 1.5, 3]) {
      const q: Queda = { x: 0, z: 0, raio: 0.2, escala, rumo: 0, desce, y: 0 };
      for (const t of [0.2, 0.7, 1]) {
        const { angulo, parte } = girarNaQueda(q, t);
        if (parte < 1) expect(quandoGira(q, angulo)).toBeCloseTo(t, 6);
      }
      expect(girarNaQueda(q, quandoGira(q, 9) + 1e-6).parte).toBe(1);
    }
  });
});

describe('os donos dos corpos', () => {
  const PX = 32, LADO = 40, origem = { x: 100, y: -60 };
  function criatura(x: number, z: number) {
    const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)) }, terrenosJson as unknown as Terrenos);
    const px = (mx: number, mz: number) => ({ x: (mx - origem.x) * PX, y: (mz - origem.y) * PX });
    const c = criarCriatura({ janela: { origem, mundo }, alvos: [], elemento: { ativo: () => true, tomba: () => 0, alternar: () => {} }, chao: { px, cena: (p: { x: number; y: number }) => ({ x: origem.x + p.x / PX, z: origem.y + p.y / PX }) } } as unknown as Jogo);
    c.nascer(px(x, z));
    return { c, onde: () => ({ x: origem.x + c.corpo.pos.x / PX, z: origem.y + c.corpo.pos.y / PX }) };
  }
  const faixa = { x: 110, z: -45, x1: 118, z1: -45, raio: 0.4 };
  it('ela sai de lado sem se ferir, sem ficar tonta e sem perder o que o jogador mandou', () => {
    const { c, onde } = criatura(114, -44.9);
    c.corpo.olhar = { x: 1, y: 0 };
    expect(c.abrirCaminho(vao({ faixa }))).toBe(false);
    expect(onde().x).toBeCloseTo(114, 6);
    expect(onde().z).toBeCloseTo(-45 + 0.4 + c.corpo.limitesContato().raioCorpo + corteJson.baque.folga_m, 6);
    expect(c.corpo.atordoado()).toBe(false);
    expect(c.corpo.drenarEventos()).toEqual([]);
    expect(c.corpo.olhar).toEqual({ x: 1, y: 0 });
  });
  it('no ar ela não é tocada; pousando ali, sai', () => {
    const { c, onde } = criatura(114, -44.9);
    c.corpo._puloT = 0.2;
    expect(c.abrirCaminho(vao({ faixa }))).toBe(true);
    expect(onde().z).toBeCloseTo(-44.9, 6);
    c.corpo._puloT = 0;
    let n = 0;
    while (c.abrirCaminho(vao({ faixa, falta: () => 0.1 }))) if (++n > 60) throw new Error('não saiu');
    expect(naFaixa(faixa, onde().x, onde().z, c.corpo.limitesContato().raioCorpo)).toBe(false);
  });
  it('o rato, o sapo no seco, o pássaro no chão e o esquilo saem, e a casa deles também; quem está na água, no buraco, na copa ou voando fica', () => {
    const mf = new Microfauna(3), por = (esp: Parameters<typeof novoBicho>[1], id: string, x: number) => {
      const b = novoBicho(id, esp, x, 0.1, x, 3, 0.5, true);
      mf.bichos.set(id, b);
      return b;
    };
    const saem = [por('rato', 'r', 2), por('sapo', 's', 3), por('passaro', 'p', 4)];
    const ficam = [Object.assign(por('rato', 'e', 5), { estado: 'escondido', casaZ: 3 }), Object.assign(por('passaro', 'c', 6), { poleiroY: 4, casaY: 4 }), por('cigarra', 'i', 7), por('peixe', 'x', 8), por('peixe', 'raso', 9)];
    mf.abrirCaminho(vao({ fundura: (x, z) => (x > 8.5 ? (Math.abs(z) < 0.3 ? 0.08 : 0) : x > 7.5 ? 1 : 0) }));
    for (const b of saem) for (const [x, z] of [[b.x, b.z], [b.casaX, b.casaZ]]) expect(naFaixa(FAIXA, x, z, 0.12), b.id).toBe(false);
    for (const b of ficam) expect(b.z, b.id).toBe(0.1);
    for (const b of ficam.slice(3)) expect(b.casaZ, b.id).toBe(ficam[2].casaZ);
    expect(mf.bichos.size).toBe(8);
    const cv = new CenarioVivo(3), noChao = { der: null, sobe: 0, estado: 'livre', x: 2, z: 0.1, casaX: 2, casaZ: 0.1 }, noTronco = { ...noChao, sobe: 1 };
    cv.seres.set('a', noChao as never);
    cv.seres.set('b', noTronco as never);
    cv.abrirCaminho(vao());
    expect(naFaixa(FAIXA, noChao.x, noChao.z, 0.12)).toBe(false);
    expect(noTronco.z).toBe(0.1);
  });
});

describe.each(SEMENTES)('o que salta no baque, semente %i', (s) => {
  const arvore = (L: number, folhas: number | null): Baque => ({ x: 0, z: 0, x1: L, z1: 0, raio: 0.05 * L, copa: folhas === null ? null : { x: 0.7 * L, z: 0, a: 0.35 * L, b: 0.2 * L, folhagem: 0, folhas } });
  const seco = () => chaoDoVento({ terra: 1 }), plano = () => 0;
  const sai = (b: Baque, chao: Parameters<typeof sortearBaque>[2] = seco, parte = 1) => sortearBaque(b, new Rng(s), chao, plano, parte);
  it('a árvore maior solta mais de tudo; o Artístico, metade', () => {
    const muda = sai(arvore(2, 1)), adulta = sai(arvore(8, 1)), metade = sai(arvore(8, 1), seco, 0.5);
    for (const k of ['folhas', 'gravetos', 'poeira'] as const) {
      expect(muda[k].length, k).toBeGreaterThan(0);
      expect(adulta[k].length, k).toBeGreaterThan(1.5 * muda[k].length);
      expect(metade[k].length / adulta[k].length, k).toBeCloseTo(0.5, 1);
    }
  });
  it('a folha segue a estação: meia copa, metade; nua ou queimada, nenhuma, com poeira e gravetos iguais', () => {
    const cheia = sai(arvore(8, 1)).folhas.length;
    expect(sai(arvore(8, 0.5)).folhas.length / cheia).toBeCloseTo(0.5, 1);
    for (const nua of [0, null]) {
      const q = sai(arvore(8, nua));
      expect(q.folhas).toHaveLength(0);
      expect(q.gravetos.length).toBe(sai(arvore(8, 1)).gravetos.length);
      expect(q.poeira.length).toBe(sai(arvore(8, 1)).poeira.length);
    }
  });
  it('na água espirra em vez de levantar poeira; no molhado ela é rala, e na neve, branca', () => {
    const agua = sai(arvore(8, 1), () => chaoDoVento({ agua: true }));
    expect(agua.poeira).toHaveLength(0);
    expect(agua.gotas.length).toBeGreaterThan(10);
    const media = (q: ReturnType<typeof sai>, f: (t: (typeof q.poeira)[number]) => number): number => q.poeira.reduce((n, t) => n + f(t), 0) / q.poeira.length;
    const seca = sai(arvore(8, 1)), molhada = sai(arvore(8, 1), () => chaoDoVento({ terra: 1, umidade: 1 })), neve = sai(arvore(8, 1), () => chaoDoVento({ terra: 1, neve: 1 }));
    expect(seca.gotas).toHaveLength(0);
    expect(media(molhada, (t) => t.alfa)).toBeLessThan(0.5 * media(seca, (t) => t.alfa));
    expect(media(neve, (t) => t.cor[2] / t.cor[0])).toBeGreaterThan(0.95);
    expect(media(seca, (t) => t.cor[2] / t.cor[0])).toBeLessThan(0.7);
  });
  it('tudo sai para fora do tronco e para cima, e a poeira some', () => {
    const q = sai(arvore(8, 1));
    for (const g of [...q.folhas, ...q.gravetos]) expect(g.vy).toBeGreaterThan(0);
    for (const t of q.poeira) expect(Math.abs(t.z1)).toBeGreaterThan(Math.abs(t.z));
    const p = new PoeiraDoBaque(), n = MAX_POEIRA_DO_BAQUE * 2, pos = new Float32Array(n * 3), outro = new Float32Array(n * 3), fita = new Float32Array(n * 4), cor = new Float32Array(n * 3);
    for (let i = 0; i < 9; i++) p.por(q.poeira);
    expect(p.quantos).toBe(MAX_POEIRA_DO_BAQUE);
    for (let t = 0; p.quantos; t += 0.05) {
      const k = p.preencher({ x: 0, y: 0, z: 0 }, pos, outro, fita, cor) * 2;
      for (let i = 0; i < k; i++) {
        expect(Number.isFinite(pos[i * 3] + pos[i * 3 + 1] + outro[i * 3] + fita[i * 4 + 1])).toBe(true);
        // Fase negativa e cor acesa: é assim que o desenho sabe que o tufo é de poeira.
        expect(fita[i * 4 + 3]).toBeLessThan(0);
        expect(cor[i * 3]).toBeGreaterThan(0);
      }
      p.passo(0.05);
      expect(t).toBeLessThan(3);
    }
  });
  it('as folhas caem e pousam, na cor da espécie; os gravetos quicam e somem; nada passa do teto', () => {
    const cores = [[[1, 0, 1]], [[0, 1, 0]], [[1, 1, 0]], []], soltas = new SoltasNoVento(cores, s), cheio = new Levantado(s), levantado = new Levantado(s), q = sai(arvore(10, 1));
    const perene = FOLHAGENS.find((f) => !f.seca.length)!, caduca = FOLHAGENS.find((f) => f.seca.length)!;
    soltas.arrancar(q.folhas.slice(0, 5), perene.indice, 2);
    for (const f of soltas.todas) expect([f.r, f.g, f.b]).toEqual([0, 1, 0]);
    expect(soltas.todas.map((f) => [f.vx, f.vy, f.vz])).toEqual(q.folhas.slice(0, 5).map((f) => [f.vx, f.vy, f.vz]));
    soltas.arrancar(q.folhas.slice(0, 5), caduca.indice, 2);
    expect(soltas.todas.slice(5).every((f) => f.g !== 1 && f.modo === MODO_PECA.folhaNoAr)).toBe(true);
    for (let i = 0; i < 9; i++) {
      soltas.arrancar(q.folhas, caduca.indice, 1);
      cheio.largar('graveto', q.gravetos);
    }
    expect(soltas.quantas(DO_BAQUE)).toBe(MAX_DO_BAQUE);
    expect(cheio.quantos).toMatchObject({ gravetos: 2 * corteJson.baque.gravetos.teto, pedrinhas: 0 });
    const vento = { bandas: new Float32Array(16), base: 0.1, dirX: 1, dirZ: 0, sopro: new Float32Array(8) }, foco = { x: 5, y: 0, z: 0 };
    const quadro = () => {
      soltas.atualizar({ dt: 0.05, foco, vento, intensidade: 0, posicaoEstacao: 1, copas: [], lugar: () => ({ quente: 0, campo: 0, umidade: 0, caiu: 0 }) }, seco, plano);
      levantado.atualizar({ dt: 0.05, foco, vento }, seco);
    };
    // O primeiro quadro é uma chegada: o ar recomeça, e o que havia sai.
    quadro();
    soltas.arrancar(q.folhas, caduca.indice, 1);
    levantado.largar('graveto', q.gravetos);
    let alto = 0;
    for (let i = 0; i < 20; i++) {
      quadro();
      alto = Math.max(alto, ...soltas.todas.map((f) => f.y));
    }
    expect(alto).toBeGreaterThan(1);
    expect(levantado.quantos.gravetos).toBe(q.gravetos.length);
    for (let i = 0; i < 320; i++) quadro();
    expect(soltas.quantas(DO_BAQUE) + levantado.quantos.gravetos).toBe(0);
  });
});
