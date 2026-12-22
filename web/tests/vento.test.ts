import { describe, expect, it } from 'vitest';
import { Vento } from '../src/sim/vento';
import { type Vec2, dot, length, mul } from '../src/sim/vec';
import ventoJson from '../../dados/vento.json';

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

/** Pontos espalhados pelo mapa, para amostrar o campo. */
function pontos(): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: 1.5, y: -2.0 },
    { x: -7.25, y: 3.5 },
    { x: 12.0, y: 9.75 },
  ];
}

/** A força do vento em `p` (o módulo do vetor). */
const forca = (v: Vento, p: Vec2): number => length(v.vetor(p));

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
        expect(a.vetor(p)).toEqual(b.vetor(p));
        expect(a.direcao(p)).toEqual(b.direcao(p));
        expect(a.rajada(p)).toEqual(b.rajada(p));
      }
    }
  });

  it('direção unitária e força não negativa', () => {
    for (const instante of [0.0, 0.7, 5.3, 20.0, 43.0]) {
      const v = new Vento(dados);
      v.avancar(instante);
      for (const p of pontos()) {
        perto(length(v.direcao(p)), 1.0, 0.001);
        expect(forca(v, p)).toBeGreaterThanOrEqual(0.0);
        expect(Number.isFinite(forca(v, p))).toBe(true);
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
      const f = forca(v, p);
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
    const k0 = dados.rajada.forca * (0.7 + 0.3 * Math.sin(0.0));
    expect(v.frentesVivas()).toBe(1);
    const dir = rumo(dados.brisa.direcao_rad);
    const inicio = Math.min(dados.rajada.percurso * 0.5, 22.0);
    // Nasce `inicio` atrás do centro, ainda sem força (a entrada).
    perto(v.uniformizar(mul(dir, -inicio)).frente_total, 0.0, 0.000001);
    // percorreu a entrada (6 unidades): a força chega ao k0, onde a banda está
    v.avancar(6.0 / dados.rajada.velocidade);
    perto(v.uniformizar(mul(dir, 6.0 - inicio)).frente_total, k0, 0.000001);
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
    const pertoCentro = forca(v, centro);
    const longe = forca(v, { x: centro.x + 90.0, y: centro.y });
    expect(pertoCentro).toBeGreaterThan(longe + 0.2);
    expect(v.uniformizar(centro).frente_total).toBeGreaterThan(0.0);
    expect(v.uniformizar(centro).frente_total).toBeGreaterThan(v.uniformizar({ x: centro.x + 90.0, y: centro.y }).frente_total);
    expect(v.rajada(centro)).toBeGreaterThan(v.rajada({ x: centro.x + 90.0, y: centro.y }));
  });

  it('frente anda na direção do vento', () => {
    const v = new Vento(dados);
    const pos: Vec2 = { x: 1.0, y: 2.0 };
    v.criarFrente(pos, 0.9);
    v.avancar(1.0);
    // A banda é uma gaussiana em volta de onde a frente está: o pico andou `velocidade` no rumo.
    const dir = rumo(dados.brisa.direcao_rad); // em t = 0 o vaivém é 0
    const lado = { x: -dir.y, y: dir.x };
    const em = (ao: number, aoLado = 0): number =>
      v.uniformizar({ x: pos.x + dir.x * ao + lado.x * aoLado, y: pos.y + dir.y * ao + lado.y * aoLado }).frente_total;
    const vel = dados.rajada.velocidade;
    expect(em(vel)).toBeGreaterThan(em(vel - 0.3));
    expect(em(vel)).toBeGreaterThan(em(vel + 0.3));
    // De lado a banda é uma faixa inteira: a força é a mesma.
    for (const l of [-60, -0.3, 0.3, 60]) perto(em(vel, l), em(vel), 0.000001);
  });

  it('a rajada de largo alcance é a do ponto, por mais de lado que o animal esteja', () => {
    // O animal andou de lado depois que a banda nasceu: `centro` fica para trás.
    for (const [cx, cy, lado] of [[0, 0, 30], [480, -730, -45], [-91, 37, 12]]) {
      const v = new Vento(dados);
      v.centro = { x: cx, y: cy };
      const r = rumo(dados.brisa.direcao_rad);
      const aqui = { x: cx - r.y * lado, y: cy + r.x * lado };
      let maior = 0;
      for (let k = 0; k < 1200; k++) {
        v.avancar(0.1);
        const total = v.uniformizar(aqui).frente_total;
        perto(Math.min(1, total), v.rajada(aqui), 0.000001);
        maior = Math.max(maior, total);
      }
      expect(maior).toBeGreaterThan(0.3);
    }
  });

  it('fonte de habilidade soma e decai', () => {
    const p: Vec2 = { x: 2.0, y: -1.0 };
    const v = new Vento(dados);
    const gemeo = new Vento(dados);
    const antes = v.vetor(p);
    const id = v.adicionarFonte(p, { x: 0.0, y: 1.0 }, 3.0, 4.0, 1.6);
    expect(id).toBeGreaterThan(0);
    expect(forca(v, p)).toBeGreaterThan(length(antes) + 1.0);
    expect(gemeo.vetor(p)).toEqual(antes);
    v.limparFontes();
    expect(v.vetor(p)).toEqual(antes);
    // decai com a idade e desaparece no tempo de vida
    const id2 = v.adicionarFonte(p, { x: 0.0, y: 1.0 }, 3.0, 4.0, 1.6);
    expect(id2).toBeGreaterThan(id);
    gemeo.avancar(0.8);
    v.avancar(0.8);
    expect(forca(v, p)).toBeGreaterThan(forca(gemeo, p) + 0.5);
    gemeo.avancar(1.0);
    v.avancar(1.0);
    perto(forca(v, p), forca(gemeo, p), 0.000001);
  });

  it('uniformizar tem as chaves, tipos e direção do contrato', () => {
    const v = new Vento(dados);
    v.criarFrente({ x: 3.0, y: 4.0 }, 0.8);
    v.adicionarFonte({ x: 1.0, y: 1.0 }, { x: 1.0, y: 0.0 }, 1.0, 3.0, 1.0);
    v.avancar(0.5);
    const u = v.uniformizar();
    const esperadas = ['direcao', 'forca', 'frente_total', 'tempo'];
    expect(Object.keys(u).sort()).toEqual([...esperadas].sort());
    expect(typeof u.direcao.x).toBe('number');
    expect(typeof u.direcao.y).toBe('number');
    expect(typeof u.forca).toBe('number');
    expect(typeof u.frente_total).toBe('number');
    expect(typeof u.tempo).toBe('number');
    perto(length(u.direcao), 1.0, 0.001);
    perto(u.tempo, 0.5, 0.000001);
    expect(Number.isFinite(u.forca) && Number.isFinite(u.frente_total)).toBe(true);
  });

  it('número inválido do cfg vale o do padrão', () => {
    const lixo = { rajada: { periodo_s: 'x', forca: NaN, largura: null }, vento_forte: { duracao_s: [] }, turbulencia: 7 };
    const torto = new Vento(lixo), padrao = new Vento();
    for (let i = 0; i < 90; i++) {
      torto.avancar(1);
      padrao.avancar(1);
      expect(torto.uniformizar()).toEqual(padrao.uniformizar());
    }
  });

  it('cfg parcial e absurdo não quebram', () => {
    const padrao = new Vento();
    const vazio = new Vento({});
    const p: Vec2 = { x: 2.0, y: -3.0 };
    expect(vazio.vetor(p)).toEqual(padrao.vetor(p));
    const parcial = new Vento({ brisa: { forca: 0.5 } });
    expect(Math.abs(parcial.uniformizar().forca - padrao.uniformizar().forca)).toBeGreaterThan(1e-5);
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
          expect(Number.isFinite(forca(v, q))).toBe(true);
          const vq = v.vetor(q);
          expect(Number.isFinite(vq.x) && Number.isFinite(vq.y)).toBe(true);
          expect(forca(v, q)).toBeGreaterThanOrEqual(0.0);
        }
        const u = v.uniformizar();
        expect(Number.isFinite(u.forca)).toBe(true);
        expect(Number.isFinite(u.frente_total)).toBe(true);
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
