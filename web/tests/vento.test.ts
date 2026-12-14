import { describe, expect, it } from 'vitest';
import { Vento, type VentoUniforme } from '../src/sim/vento';
import { type Vec2, distance, dot, length, mul, sub } from '../src/sim/vec';
import ventoJson from '../src/data/vento.json';

/**
 * Porte de `testes/test_vento.gd`: a regra pura — brisa, rajadas que varrem o
 * mapa, vento forte, turbulência e as fontes de habilidade — e o contrato de
 * `uniformizar()`, que a apresentação (shader) lê.
 */

interface DadosVento {
  _leia: string;
  brisa: Record<string, number>;
  rajada: Record<string, number>;
  vento_forte: Record<string, number>;
  turbulencia: Record<string, number>;
  fonte: Record<string, number>;
}

const dados = ventoJson as unknown as DadosVento;

/** Equivalente a `perto(veio, esperado, tol)` do caso.gd. */
function perto(veio: number, esperado: number, tol = 0.001): void {
  expect(Math.abs(veio - esperado)).toBeLessThanOrEqual(tol);
}

/** Equivalente a `perto_v(veio, esperado, tol)` do caso.gd. */
function pertoV(veio: Vec2, esperado: Vec2, tol = 0.001): void {
  expect(distance(veio, esperado)).toBeLessThanOrEqual(tol);
}

/** Pontos espalhados pelo mapa, para amostrar o campo. */
function pontos(): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: 1.5, y: -2.0 },
    { x: -7.25, y: 3.5 },
    { x: 12.0, y: 9.75 },
  ];
}

/** Rumo unitário a partir de um ângulo (y = z local). */
function rumo(ang: number): Vec2 {
  return { x: Math.cos(ang), y: Math.sin(ang) };
}

describe('campo de vento', () => {
  it('dados/vento.json tem as seções e chaves', () => {
    expect(dados).toBeTruthy();
    expect(typeof dados._leia).toBe('string');
    const esperado: Record<string, string[]> = {
      brisa: ['forca', 'direcao_rad', 'vaivem_rad', 'giro_s'],
      rajada: ['forca', 'periodo_s', 'largura', 'velocidade', 'percurso'],
      vento_forte: ['forca', 'periodo_s', 'duracao_s'],
      turbulencia: ['forca', 'escala', 'velocidade'],
      fonte: ['duracao_s', 'raio', 'teto'],
    };
    for (const secao of Object.keys(esperado)) {
      expect(dados).toHaveProperty(secao);
      const sec = (dados as unknown as Record<string, unknown>)[secao];
      expect(typeof sec).toBe('object');
      for (const chave of esperado[secao]) {
        expect(sec).toHaveProperty(chave);
        expect(typeof (sec as Record<string, unknown>)[chave]).toBe('number');
      }
    }
  });

  it('mesmo cfg e mesmo avancar dão o mesmo vetor', () => {
    const a = new Vento(dados);
    const b = new Vento(dados);
    for (let i = 0; i < 20; i++) {
      a.avancar(0.13);
      b.avancar(0.13);
      for (const p of pontos()) {
        const ca = a.campo(p);
        const cb = b.campo(p);
        expect(ca.vetor).toEqual(cb.vetor);
        expect(ca.direcao).toEqual(cb.direcao);
        expect(ca.forca).toEqual(cb.forca);
        expect(ca.rajada).toEqual(cb.rajada);
      }
    }
  });

  it('direção unitária e força não negativa', () => {
    for (const instante of [0.0, 0.7, 5.3, 20.0, 43.0]) {
      const v = new Vento(dados);
      v.avancar(instante);
      for (const p of pontos()) {
        perto(length(v.direcao(p)), 1.0, 0.001);
        expect(v.forca(p)).toBeGreaterThanOrEqual(0.0);
        expect(Number.isFinite(v.forca(p))).toBe(true);
      }
    }
  });

  it('avancar acumula tempo e ignora dt não positivo', () => {
    const v = new Vento(dados);
    perto(v.tempo, 0.0, 0.0);
    v.avancar(0.5);
    perto(v.tempo, 0.5, 0.000001);
    v.avancar(0.0);
    perto(v.tempo, 0.5, 0.000001);
    v.avancar(-1.0);
    perto(v.tempo, 0.5, 0.000001);
    v.avancar(0.25);
    perto(v.tempo, 0.75, 0.000001);
    const p = { x: 1.0, y: 1.0 };
    const antes = v.vetor(p);
    v.avancar(0.0);
    expect(v.vetor(p)).toEqual(antes);
  });

  it('brisa varia no tempo', () => {
    const v = new Vento(dados);
    const p = { x: 3.5, y: -2.25 };
    let mn = Infinity;
    let mx = -Infinity;
    for (let i = 0; i < 300; i++) {
      v.avancar(0.1);
      const f = v.forca(p);
      mn = Math.min(mn, f);
      mx = Math.max(mx, f);
    }
    expect(mx - mn).toBeGreaterThan(0.05);
  });

  it('vento forte entra e sai do envelope', () => {
    const dur = dados.vento_forte.duracao_s;
    for (const instante of [3.5, 20.0]) {
      const com = new Vento(dados);
      const sem = new Vento({ vento_forte: { forca: 0.0 } });
      com.avancar(instante);
      sem.avancar(instante);
      let esperado = 0.0;
      if (instante < dur) esperado = dados.vento_forte.forca * Math.sin((Math.PI * instante) / dur);
      perto(com.uniformizar().forca - sem.uniformizar().forca, esperado, 0.000001);
    }
  });

  it('rajada automática nasce em tempo zero', () => {
    const v = new Vento(dados);
    const u = v.uniformizar();
    const k0 = dados.rajada.forca * (0.7 + 0.3 * Math.sin(0.0));
    expect(v.frentesVivas()).toBe(1);
    perto(u.frente_forca, 0.0, 0.000001);
    const dir = rumo(dados.brisa.direcao_rad);
    const inicio = Math.min(dados.rajada.percurso * 0.5, 22.0);
    pertoV(u.frente, mul(dir, -inicio), 0.001);
    // percorreu a entrada (6 unidades): a força chega ao k0
    v.avancar(6.0 / dados.rajada.velocidade);
    perto(v.uniformizar().frente_forca, k0, 0.000001);
    // V2b: a próxima nasce em até `periodo_s` (60% a 100% dele); a primeira
    // já saiu (percurso ÷ velocidade < periodo_s), então a viva é nova.
    v.avancar(dados.rajada.periodo_s);
    expect(dados.rajada.percurso / dados.rajada.velocidade).toBeLessThan(dados.rajada.periodo_s);
    expect(v.frentesVivas()).toBeGreaterThanOrEqual(1);
  });

  it('rajada varre o mapa', () => {
    const v = new Vento(dados);
    const centro: Vec2 = { x: 0.0, y: 0.0 };
    v.criarFrente(centro, 0.9);
    const pertoCentro = v.forca(centro);
    const longe = v.forca({ x: centro.x + 90.0, y: centro.y });
    expect(pertoCentro).toBeGreaterThan(longe + 0.2);
    const u = v.uniformizar();
    expect(u.frente_forca).toBeGreaterThan(0.0);
    expect(u.frente).toEqual(centro);
    expect(v.rajada(centro)).toBeGreaterThan(v.rajada({ x: centro.x + 90.0, y: centro.y }));
  });

  it('frente anda na direção do vento', () => {
    const v = new Vento(dados);
    const pos: Vec2 = { x: 1.0, y: 2.0 };
    v.criarFrente(pos, 0.9);
    const antes = v.uniformizar().frente;
    pertoV(antes, pos, 0.001);
    v.avancar(1.0);
    const depois = v.uniformizar().frente;
    const dir = rumo(dados.brisa.direcao_rad); // em t = 0 o vaivém é 0
    const delta = sub(depois, antes);
    perto(dot(delta, dir), dados.rajada.velocidade, 0.01);
    perto(dot(delta, { x: -dir.y, y: dir.x }), 0.0, 0.001);
  });

  it('fonte de habilidade soma e decai', () => {
    const p: Vec2 = { x: 2.0, y: -1.0 };
    const v = new Vento(dados);
    const gemeo = new Vento(dados);
    const antes = v.vetor(p);
    const id = v.adicionarFonte(p, { x: 0.0, y: 1.0 }, 3.0, 4.0, 1.6);
    expect(id).toBeGreaterThan(0);
    expect(v.forca(p)).toBeGreaterThan(length(antes) + 1.0);
    expect(gemeo.vetor(p)).toEqual(antes);
    v.limparFontes();
    expect(v.vetor(p)).toEqual(antes);
    // decai com a idade e desaparece no tempo de vida
    const id2 = v.adicionarFonte(p, { x: 0.0, y: 1.0 }, 3.0, 4.0, 1.6);
    expect(id2).toBeGreaterThan(id);
    gemeo.avancar(0.8);
    v.avancar(0.8);
    expect(v.forca(p)).toBeGreaterThan(gemeo.forca(p) + 0.5);
    gemeo.avancar(1.0);
    v.avancar(1.0);
    perto(v.forca(p), gemeo.forca(p), 0.000001);
  });

  it('uniformizar tem as chaves, tipos e direção do contrato', () => {
    const v = new Vento(dados);
    v.criarFrente({ x: 3.0, y: 4.0 }, 0.8);
    v.adicionarFonte({ x: 1.0, y: 1.0 }, { x: 1.0, y: 0.0 }, 1.0, 3.0, 1.0);
    v.avancar(0.5);
    const u = v.uniformizar();
    const esperadas = [
      'direcao',
      'forca',
      'frente',
      'frente_forca',
      'frente2',
      'frente2_forca',
      'frente_total',
      'frente_largura',
      'tempo',
      'turbulencia',
    ];
    expect(Object.keys(u).sort()).toEqual([...esperadas].sort());
    for (const chave of esperadas) expect(u).toHaveProperty(chave);
    expect(typeof u.direcao.x).toBe('number');
    expect(typeof u.direcao.y).toBe('number');
    expect(typeof u.frente.x).toBe('number');
    expect(typeof u.frente2.x).toBe('number');
    expect(typeof u.forca).toBe('number');
    expect(typeof u.frente_forca).toBe('number');
    expect(typeof u.frente2_forca).toBe('number');
    expect(typeof u.frente_total).toBe('number');
    expect(typeof u.frente_largura).toBe('number');
    expect(typeof u.turbulencia).toBe('number');
    expect(typeof u.tempo).toBe('number');
    perto(length(u.direcao), 1.0, 0.001);
    expect(u.frente_largura).toBeGreaterThan(0.0);
    perto(u.tempo, 0.5, 0.000001);
    expect(Number.isFinite(u.forca) && Number.isFinite(u.turbulencia)).toBe(true);
  });

  it('cfg parcial e absurdo não quebram', () => {
    const padrao = new Vento();
    const vazio = new Vento({});
    const p: Vec2 = { x: 2.0, y: -3.0 };
    expect(vazio.vetor(p)).toEqual(padrao.vetor(p));
    const parcial = new Vento({ brisa: { forca: 0.5 } });
    expect(Math.abs(parcial.uniformizar().forca - padrao.uniformizar().forca)).toBeGreaterThan(1e-5);
    perto(parcial.uniformizar().frente_largura, padrao.uniformizar().frente_largura, 0.001);
    const casos: Record<string, unknown>[] = [
      { rajada: { largura: 0.0, periodo_s: 0.0, velocidade: -5.0, percurso: 0.0 } },
      { brisa: { forca: NaN, giro_s: 0.0 } },
      { turbulencia: { forca: -50.0, escala: 0.0, velocidade: 0.0 } },
      { fonte: { teto: 0, raio: 0.0, duracao_s: 0.0 } },
      { vento_forte: { forca: Infinity, periodo_s: 0.0, duracao_s: 0.0 } },
      { brisa: 'quebrado', rajada: 3, fonte: [] },
    ];
    for (const cfgCaso of casos) {
      const v = new Vento(cfgCaso);
      v.criarFrente({ x: 1.0, y: 1.0 }, 2.0);
      v.adicionarFonte({ x: 1.0, y: 1.0 }, { x: 1.0, y: 0.0 }, 5.0, 0.0, 0.0);
      for (const t of [0.0, 1.3, 60.0]) {
        v.avancar(t);
        for (const q of pontos()) {
          expect(Number.isFinite(v.forca(q))).toBe(true);
          const vq = v.vetor(q);
          expect(Number.isFinite(vq.x) && Number.isFinite(vq.y)).toBe(true);
          expect(v.forca(q)).toBeGreaterThanOrEqual(0.0);
        }
        const u = v.uniformizar();
        expect(Number.isFinite(u.forca)).toBe(true);
        expect(Number.isFinite(u.frente_forca)).toBe(true);
        expect(Number.isFinite(u.frente_largura)).toBe(true);
        expect(u.frente_largura).toBeGreaterThan(0.0);
      }
    }
  });

  /** Soma das duas bandas desenhadas num ponto — o que o shader faz por vértice. */
  function somaDesenho(u: VentoUniforme, p: Vec2, larguraFrente: number): number {
    const w = Math.max(larguraFrente, 0.001);
    let s = 0.0;
    const pares: [Vec2, number][] = [
      [u.frente, u.frente_forca],
      [u.frente2, u.frente2_forca],
    ];
    for (const [pos, forca] of pares) {
      const d = distance(p, pos) / w;
      s += forca * Math.exp(-d * d);
    }
    return s;
  }

  it('desenho não tem salto no tempo (as duas bandas somam, não cortam)', () => {
    const v = new Vento(dados);
    const largura = dados.rajada.largura;
    const sondas: Vec2[] = [];
    for (const x of [-10.0, 0.0, 10.0]) {
      for (const z of [-10.0, 0.0, 10.0]) sondas.push({ x, y: z });
    }
    const antes = sondas.map((p) => somaDesenho(v.uniformizar(p), p, largura));
    for (let i = 0; i < 600; i++) {
      v.avancar(0.1);
      for (let k = 0; k < sondas.length; k++) {
        const agora = somaDesenho(v.uniformizar(sondas[k]), sondas[k], largura);
        expect(Math.abs(agora - antes[k])).toBeLessThanOrEqual(0.08);
        antes[k] = agora;
      }
    }
  });
});

describe('a direção da brisa é estável', () => {
  it('gira devagar: nada de trocar de lado a cada instante', () => {
    const vento = new Vento(dados);
    let anterior = vento.uniformizar().direcao;
    let maiorGraus = 0;
    for (let i = 0; i < 240; i++) {
      vento.avancar(0.5);
      const d = vento.uniformizar().direcao;
      const ang = (Math.acos(Math.max(-1, Math.min(1, dot(d, anterior)))) * 180) / Math.PI;
      maiorGraus = Math.max(maiorGraus, ang);
      anterior = d;
    }
    // Em 0,5 s de jogo a direção não pode virar mais que ~1,5°.
    expect(maiorGraus).toBeLessThan(1.5);
  });
});

describe('frentes de rajada somadas', () => {
  it('a soma de TODAS as frentes não dá degrau (era o pulo das árvores)', () => {
    const vento = new Vento(dados);
    const p: Vec2 = { x: 0, y: 0 };
    let antes = vento.uniformizar(p).frente_total;
    let maior = 0;
    for (let i = 0; i < 1200; i++) {
      vento.avancar(1 / 60);
      const agora = vento.uniformizar(p).frente_total;
      maior = Math.max(maior, Math.abs(agora - antes));
      antes = agora;
    }
    expect(maior).toBeLessThan(0.02);
  });
});
