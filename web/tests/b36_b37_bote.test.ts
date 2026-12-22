import { describe, expect, it } from 'vitest';
import { Boneco } from './boneco';
import { CameraRig, FOCO_SALTO_M } from '../src/controls';
import { montar } from '../src/sim/alvos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { destinoDoBote } from '../src/sim/marca';
import { distance, v2, type Vec2 } from '../src/sim/vec';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';

// B36 (o bote andando segue o caminho) e B37 (o bote às vezes quebrava o jogo).
const acoes = acoesJson as unknown as Defs;
const terrenos = terrenosJson as unknown as Terrenos;
const DT = 1 / 30;
const GRAMA = Array.from({ length: 40 }, () => ','.repeat(40));

function setup(mapa = GRAMA, pos = v2(80, 192)): [Mundo, Corpo] {
  const m = Mundo.criar({ celula_px: 32, celulas: mapa, subsolo: [] }, terrenos);
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = pos;
  c.olhar = v2(1, 0);
  return [m, c];
}

const finito = (p: Vec2): boolean => Number.isFinite(p.x) && Number.isFinite(p.y);

/** Roda `s` segundos conferindo a cada quadro que nada ficou inválido nem saltou. */
function rodar(c: Corpo, m: Mundo, s: number, alvos = montar([], [], m), antes?: (t: number) => void): string[] {
  const evs: string[] = [];
  let ant = { ...c.pos };
  for (let t = 0; t < s; t += DT) {
    antes?.(t);
    ant = { ...c.pos };
    c.passo(DT, m, alvos);
    evs.push(...c.drenarEventos());
    expect(finito(c.pos)).toBe(true);
    expect(Number.isFinite(c.z)).toBe(true);
    // nenhum quadro anda mais que um bote inteiro (o voo leva ~0,42 s)
    expect(distance(ant, c.pos)).toBeLessThan(c.comprimentoBote());
  }
  return evs;
}

/** Roda até o pouso do bote (o quadro em que ele termina), sem andar depois. */
function ateOPouso(c: Corpo, m: Mundo, alvos = montar([], [], m)): string[] {
  const evs: string[] = [];
  for (let k = 0; k < 60 && c._bote; k++) {
    c.passo(DT, m, alvos);
    evs.push(...c.drenarEventos());
    expect(finito(c.pos)).toBe(true);
  }
  expect(c._bote).toBe(false);
  return evs;
}

function pular(c: Corpo, m: Mundo, alvos = montar([], [], m)): string {
  return c.comandar({ acao: 'pular' } as never, m, alvos);
}

describe('B37 — o bote não quebra o jogo', () => {
  it('a CAUSA: a troca de janela no meio do voo não teletransporta (o bote é rebaseado)', () => {
    const [m, c] = setup(GRAMA, v2(600, 600));
    const de = { ...c.pos };
    expect(pular(c, m)).toBe('ok: bote');
    rodar(c, m, 0.15);
    // a janela anda 16 células para leste: tudo que é local volta 512 px
    c.rebasear(512, 0);
    rodar(c, m, 0.8);
    const L = c.comprimentoBote();
    // no MUNDO ela andou o bote, nada mais (antes caía 512 px à frente)
    expect(c.pos.x - (de.x - 512)).toBeCloseTo(L, 0);
    expect(Math.abs(c.pos.y - de.y)).toBeLessThan(1);
  });

  it('a decolagem do pulo também é rebaseada (o pouso no relevo não volta à janela velha)', () => {
    const [, c] = setup();
    c._puloDecolagem = v2(300, 300);
    c._boteDe = v2(300, 300);
    c._boteAte = v2(396, 300);
    c.rebasear(64, -32);
    expect(c._puloDecolagem).toEqual(v2(236, 332));
    expect(c._boteDe).toEqual(v2(236, 332));
    expect(c._boteAte).toEqual(v2(332, 332));
  });

  it('bote parado: cai à frente, tudo finito', () => {
    const [m, c] = setup();
    const de = { ...c.pos };
    pular(c, m);
    rodar(c, m, 0.8);
    expect(c.pos.x - de.x).toBeCloseTo(c.comprimentoBote(), 0);
  });

  it('bote andando (rota reta): cai no caminho, tudo finito', () => {
    const [m, c] = setup();
    c.tracar([v2(80, 192), v2(400, 192), v2(900, 192)], m, true);
    rodar(c, m, 0.3);
    expect(pular(c, m)).toBe('ok: bote');
    rodar(c, m, 1.0);
    expect(Math.abs(c.pos.y - 192)).toBeLessThan(12);
  });

  it('bote perto da borda da janela, para fora: fica dentro da janela', () => {
    const [m, c] = setup(GRAMA, v2(40 * 32 - 20, 300));
    pular(c, m);
    rodar(c, m, 0.8);
    expect(m.dentro(m.celulaDe(c.pos))).toBe(true);
    const [m2, c2] = setup(GRAMA, v2(10, 300));
    c2.olhar = v2(-1, 0);
    pular(c2, m2);
    rodar(c2, m2, 0.8);
    expect(m2.dentro(m2.celulaDe(c2.pos))).toBe(true);
  });

  it('bote sobre a água: não pousa nela, recua pela linha do salto', () => {
    const agua = GRAMA.map((l, y) => (y >= 5 && y <= 7 ? l : l.slice(0, 5) + '~~~~~~~~' + l.slice(13)));
    const [m, c] = setup(agua, v2(4 * 32 + 16, 300));
    pular(c, m);
    rodar(c, m, 0.8);
    expect(m.andavel(m.celulaDe(c.pos), SUPERFICIE)).toBe(true);
  });

  it('bote com o alvo marcado EM CIMA dela (distância zero): finito, fica no lugar', () => {
    const [m, c] = setup();
    const b = new Boneco();
    b.pos = { ...c.pos };
    const alvos = montar([], [b], m);
    c.marcar(alvos[0].id);
    const de = { ...c.pos };
    pular(c, m, alvos);
    rodar(c, m, 0.8, alvos);
    expect(distance(c.pos, de)).toBeLessThan(2);
    expect(destinoDoBote(v2(5, 5), v2(0, 0), 96, 1.5, v2(5, 5))).toEqual({ ate: v2(5, 5), mirou: true });
  });

  it('vários botes seguidos (o pedido no ar emenda o próximo), com trocas de janela no meio', () => {
    const [m, c] = setup(Array.from({ length: 40 }, () => ','.repeat(90)), v2(200, 640));
    const L = c.comprimentoBote();
    const de = { ...c.pos };
    let deslocado = 0;
    const n = 6;
    const evs = rodar(c, m, n * 0.55, montar([], [], m), (t) => {
      if (t === 0 || c._puloT <= 0) pular(c, m);
      else if (c._puloT < 0.2) pular(c, m); // na fila
      // uma troca de janela a cada ~0,7 s, no meio do voo
      if (Math.abs((t % 0.7) - 0.2) < DT / 2) {
        c.rebasear(-64, 0);
        deslocado += 64;
      }
    });
    expect(finito(c.pos)).toBe(true);
    while (c._bote) c.passo(DT, m, []);
    // a distância percorrida no mundo é feita de botes, sem saltos de janela
    const botes = evs.filter((e) => e === 'bote:on').length + c.drenarEventos().filter((e) => e === 'bote:on').length;
    expect(botes).toBeGreaterThanOrEqual(n);
    expect(deslocado).toBeGreaterThan(0);
    const andou = c.pos.x - deslocado - de.x;
    expect(andou).toBeCloseTo(L * botes, 0);
  });

  it('a proteção: posição inválida volta à última boa e cancela o bote; dt inválido não entra', () => {
    const [m, c] = setup();
    rodar(c, m, 0.1);
    const boa = { ...c.pos };
    pular(c, m);
    c._boteAte = v2(NaN, Infinity);
    c.passo(DT, m, []);
    expect(finito(c.pos)).toBe(true);
    expect(distance(c.pos, boa)).toBeLessThan(1);
    expect(c._bote).toBe(false);
    c.pos = v2(NaN, 3);
    c._empurraoExt = v2(Infinity, 0);
    c.passo(DT, m, []);
    expect(c.pos).toEqual(boa);
    expect(finito(c._empurraoExt)).toBe(true);
    c.passo(NaN, m, []);
    expect(finito(c.pos)).toBe(true);
    expect(destinoDoBote(v2(0, 0), v2(NaN, 0), NaN, 1.5, v2(NaN, NaN))).toEqual({ ate: v2(0, 0), mirou: false });
  });
});

describe('B36 — o bote andando segue o caminho (atalho até o ponto no fim do alcance)', () => {
  /** Um L: 160 px para leste, depois 400 px para o sul. */
  const ROTA_L = [v2(80, 192), v2(240, 192), v2(240, 592)];

  it('rota com curva: cai no ponto da rota a um bote de arco de onde ela está, e segue dali', () => {
    const [m, c] = setup();
    c.tracar(ROTA_L, m, true);
    c.finalizarRota([]);
    // anda até ~45 px antes da curva (o bote, ~96 px, passa dela)
    for (let k = 0; k < 300 && c.pos.x < 240 - 45; k++) c.passo(DT, m, []);
    c.drenarEventos();
    const L = c.comprimentoBote();
    const sAntes = c.rotaT;
    const esperado = c._pontoEmRota(sAntes + L);
    const reto = { x: c.pos.x + L * c._tangenteEmRota(sAntes).x, y: c.pos.y + L * c._tangenteEmRota(sAntes).y };
    expect(pular(c, m)).toBe('ok: bote');
    ateOPouso(c, m);
    // caiu no ponto do caminho, não no reto para a frente
    // (no quadro do pouso ela já dá um passo da rota: ~4 px)
    expect(distance(c.pos, esperado)).toBeLessThan(6);
    expect(distance(esperado, reto)).toBeGreaterThan(20);
    // o arco da rota saltou junto: segue dali, para o sul, sem voltar
    expect(c.rotaT).toBeGreaterThanOrEqual(sAntes + L - 4);
    const y0 = c.pos.y;
    rodar(c, m, 0.5);
    expect(c.pos.y).toBeGreaterThan(y0 + 10);
    expect(Math.abs(c.pos.x - 240)).toBeLessThan(20);
  });

  it('o caminho acabando antes do alcance: o alvo é o fim do caminho', () => {
    const [m, c] = setup();
    c.tracar([v2(80, 192), v2(130, 192), v2(130, 222)], m, true);
    c.finalizarRota([]);
    rodar(c, m, 0.1);
    const fim = c._pontoEmRota(c.totalRota);
    pular(c, m);
    ateOPouso(c, m);
    expect(distance(c.pos, fim)).toBeLessThan(3);
  });

  it('com alvo marcado ao alcance, a mira no alvo vale primeiro', () => {
    const [m, c] = setup();
    c.tracar(ROTA_L, m, true);
    c.finalizarRota([]);
    rodar(c, m, 0.2);
    const b = new Boneco();
    b.pos = v2(c.pos.x, c.pos.y - 80); // para o norte, fora do caminho
    const alvos = montar([], [b], m);
    c.marcar(alvos[0].id);
    const alvo = { ...b.pos };
    pular(c, m, alvos);
    const evs = ateOPouso(c, m, alvos);
    expect(evs).toContain('bote:mira');
    expect(distance(c.pos, alvo)).toBeLessThan(6);
  });

  it('parada e sem rota, o bote segue reto como antes', () => {
    const [m, c] = setup();
    c.olhar = v2(0, 1);
    const de = { ...c.pos };
    pular(c, m);
    rodar(c, m, 0.8);
    expect(c.pos.y - de.y).toBeCloseTo(c.comprimentoBote(), 0);
    expect(Math.abs(c.pos.x - de.x)).toBeLessThan(1);
  });
});

describe('B37 — a câmera nunca fica inválida', () => {
  it('alvo NaN não move o foco; foco inválido ou salto de posição vão direto ao alvo', () => {
    const rig = new CameraRig();
    rig.elasticFollow(10, 1, 10, 0.016);
    const antes = rig.focus.clone();
    rig.elasticFollow(NaN, 1, Infinity, 0.016);
    expect(rig.focus.equals(antes)).toBe(true);
    rig.focus.set(NaN, 0, 0);
    rig.elasticFollow(12, 1, 12, 0.016);
    expect(rig.focus.x).toBeCloseTo(12, 3);
    rig.elasticFollow(12 + FOCO_SALTO_M + 5, 1, 12, 0.016);
    expect(rig.focus.x).toBeCloseTo(12 + FOCO_SALTO_M + 5, 3);
    rig.elasticFollow(13, 1, 12, NaN);
    expect(Number.isFinite(rig.focus.x + rig.focus.y + rig.focus.z)).toBe(true);
  });
});
