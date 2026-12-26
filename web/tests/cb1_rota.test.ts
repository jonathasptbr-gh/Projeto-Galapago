import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, distance, v2 } from '../src/sim/vec';

/** A rota até o fim: o dedo que fica, a ida e volta por um sólido, o tronco-ponte, a batida, o bote e o passeio. */

const PX = 32, DT = 1 / 60;
const PORTES = [0.5, 0.75, 1];
const metros = (x: number, y: number): Vec2 => v2(x * PX, y * PX);

function campo(largura: number, altura: number, arvores: Colisor[] = [], flora: Colisor[] = []): Mundo {
  const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: altura }, () => ','.repeat(largura)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
  colisoresDe(m).definir('arvores', arvores);
  colisoresDe(m).definir('flora', flora);
  return m;
}

function criatura(semente: number, em: Vec2, porte = 1): Corpo {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(semente);
  c._autoEspera = 1e9;
  c.porte = porte;
  c.pos = { ...em };
  return c;
}

/** O desenho pelos cantos `via` (px), um ponto a cada ~20 cm. */
function desenho(via: Vec2[]): Vec2[] {
  const pts = [{ ...via[0] }];
  for (let i = 1; i < via.length; i++) {
    const n = Math.max(1, Math.round(distance(via[i - 1], via[i]) / (0.2 * PX)));
    for (let k = 1; k <= n; k++) pts.push(v2(via[i - 1].x + ((via[i].x - via[i - 1].x) * k) / n, via[i - 1].y + ((via[i].y - via[i - 1].y) * k) / n));
  }
  return pts;
}

const graus = (a: Vec2, b: Vec2): number => Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)) * (180 / Math.PI);

/** Anda até a rota acabar (ou `s` segundos). Devolve se acabou. */
function ateOFim(c: Corpo, m: Mundo, s = 20): boolean {
  for (let t = 0; t < s && c.emRota(); t += DT) c.passo(DT, m, []);
  return !c.emRota();
}

describe('a linha do caminho apaga o pedaço andado', () => {
  it('o arco andado é o do ponto do traço mais perto dela, longe da origem, também na curva', () => {
    const c = criatura(3, metros(40, 25)), arco = 0.1 * PX;
    c.traco = desenho([metros(40, 25), metros(46, 25), metros(46, 31)]);
    for (let s = 0; s <= 12 * PX; s += arco) {
      const x = Math.min(s, 6 * PX), y = Math.max(0, s - 6 * PX);
      c._atualizarTracoT(DT, v2(40 * PX + x, 25 * PX + y));
      expect(Math.abs(c.tracoT - s)).toBeLessThan(0.1 * PX);
    }
  });
});

describe('o dedo continua na tela depois do fim do traço', () => {
  const casos = Array.from({ length: 30 }, (_, i) => i + 1);

  it.each(casos)('semente %i: chega, para e fica parada; ao soltar, não recomeça', (s) => {
    const rng = new Rng(s), m = campo(60, 60), c = criatura(s, metros(30, 30), PORTES[s % 3]);
    const via = [c.pos];
    for (let k = 0; k < 1 + (s % 3); k++) via.push(metros(rng.range(22, 38), rng.range(22, 38)));
    if (s % 5 === 0) via.push(via[0]); // o laço que fecha
    const pts = desenho(via);
    c.tracar(pts, m, true, []);
    let t = 0;
    for (; t < 60 && !c.tracoFeito(); t += DT) { c.passo(DT, m, []); c.tracar(pts, m, false, []); }
    expect(c.tracoFeito()).toBe(true);
    // a inércia da chegada acaba
    for (let k = 0; k < 90; k++) { c.passo(DT, m, []); c.tracar(pts, m, false, []); }
    c._autoEspera = 1e9; // o passeio sozinho, daqui a 5 s, não é o assunto
    const onde = { ...c.pos }, olhar = { ...c.olhar };
    for (let k = 0; k < 600; k++) {
      // o dedo parado treme uns px
      const tremor = [...pts, v2(pts[pts.length - 1].x + (k % 3), pts[pts.length - 1].y - (k % 2))];
      c.passo(DT, m, []);
      c.tracar(tremor, m, false, []);
    }
    c.tracar(pts, m, false, []);
    c.finalizarRota([]);
    for (let k = 0; k < 60; k++) c.passo(DT, m, []);
    expect(distance(c.pos, onde)).toBeLessThan(1);
    expect(graus(olhar, c.olhar)).toBeLessThan(1);
    expect(c.emRota()).toBe(false);
  });

  it.each(casos.slice(0, 10))('semente %i: o dedo segue desenhando e só o pedaço novo vale', (s) => {
    const rng = new Rng(s), m = campo(60, 60), c = criatura(s, metros(30, 30));
    const fim1 = metros(rng.range(33, 36), rng.range(26, 34)), fim2 = metros(rng.range(33, 37), rng.range(20, 24));
    const pts = desenho([c.pos, fim1]);
    c.tracar(pts, m, true, []);
    for (let t = 0; t < 30 && !c.tracoFeito(); t += DT) c.passo(DT, m, []);
    const meio = { ...c.pos };
    const mais = [...pts, ...desenho([fim1, fim2]).slice(1)];
    c.tracar(mais, m, false, []);
    expect(c.emRota()).toBe(true);
    for (let k = 0; k < 20; k++) c.passo(DT, m, []);
    expect(distance(c.traco[0], meio)).toBeLessThan(1);
    c.tracar(mais, m, false, []);
    expect(ateOFim(c, m)).toBe(true);
    expect(distance(c.pos, fim2)).toBeLessThan(PX);
  });

  it.each(casos)('semente %i: andando, o traço novo que começa com um pedaço curto vale inteiro', (s) => {
    const rng = new Rng(s), m = campo(80, 80), c = criatura(s, metros(40, 40), PORTES[s % 3]);
    c.tracar(desenho([c.pos, metros(40 + rng.range(-3, 3), 60)]), m, true, []);
    for (let k = 0; k < 60 + s * 4; k++) c.passo(DT, m, []);
    expect(c.emRota()).toBe(true);
    const a = rng.range(0, Math.PI * 2), d = rng.range(3, 12) * PX, de = { ...c.pos }, fim = v2(de.x + Math.cos(a) * d, de.y + Math.sin(a) * d);
    const curto = [de, v2(de.x + Math.cos(a) * 2, de.y + Math.sin(a) * 2), v2(de.x + Math.cos(a) * 5, de.y + Math.sin(a) * 5)];
    for (let k = 2; k <= 3; k++) { c.tracar(curto.slice(0, k), m, k === 2, []); c.passo(DT, m, []); }
    c.tracar([...curto, ...desenho([curto[2], fim]).slice(1)], m, false, []);
    expect(c.rotaT).toBe(0);
    expect(ateOFim(c, m, 40)).toBe(true);
    expect(distance(c.pos, fim)).toBeLessThan(PX);
  });

  it('a rota desfeita com o dedo na tela não volta; o pedaço novo, sim', () => {
    const m = campo(60, 60), c = criatura(2, metros(30, 30)), pts = desenho([c.pos, metros(38, 30)]);
    c.tracar(pts, m, true, []);
    for (let k = 0; k < 40; k++) c.passo(DT, m, []);
    c.cancelarRota();
    c.tracar(pts, m, false, []);
    expect(c.emRota()).toBe(false);
    c.tracar([...pts, ...desenho([metros(38, 30), metros(38, 36)]).slice(1)], m, false, []);
    expect(c.emRota()).toBe(true);
  });

  it('um traço novo depois do feito vale desde o começo', () => {
    const m = campo(60, 60), c = criatura(1, metros(30, 30));
    c.tracar(desenho([c.pos, metros(33, 30)]), m, true, []);
    expect(ateOFim(c, m)).toBe(true);
    c.tracar(desenho([c.pos, metros(30, 33)]), m, true, []);
    expect(c.tracoFeito()).toBe(false);
    expect(ateOFim(c, m)).toBe(true);
    expect(distance(c.pos, metros(30, 33))).toBeLessThan(PX);
  });
});

describe('toda rota acaba', () => {
  const solidos: [Colisor['tipo'], number][] = [['arvore', 0.2], ['arvore', 0.3], ['arvore', 0.45], ['pedra', 0.4], ['pedra', 0.55]];
  it.each(solidos)('ida e volta passando por %s de raio %f m, em 60 sementes, nos três portes', (tipo, raio) => {
    const semFim: string[] = [];
    for (let s = 1; s <= 60; s++) {
      const rng = new Rng(s), k = metros(15, 15);
      const sol: Colisor[] = [{ tipo, a: k, b: { ...k }, raio: raio * PX, altura: tipo === 'pedra' ? 0.5 : 99 } as Colisor];
      const m = campo(34, 30, tipo === 'arvore' ? sol : [], tipo === 'pedra' ? sol : []);
      const via = [metros(10, 15 + rng.range(-0.8, 0.8)), metros(15 + rng.range(0.7, 4), 15 + rng.range(-0.8, 0.8)), metros(rng.range(9.5, 13.5), 15 + rng.range(-0.8, 0.8))];
      const c = criatura(s, via[0], PORTES[s % 3]);
      c.tracar(desenho(via), m, true, []);
      if (!ateOFim(c, m)) semFim.push(`${s}`);
    }
    expect(semFim).toEqual([]);
  }, 60_000);

  const ponte = (raio: number): Mundo => campo(45, 40, [], [{ tipo: 'tronco', a: metros(20, 20), b: metros(25, 20), raio: raio * PX, altura: raio * 2, ponte: true } as Colisor]);
  const naPonte: Record<string, (r: Rng) => Vec2[]> = {
    'vai e volta por cima': (r) => [metros(17, 20 + r.range(-0.4, 0.4)), metros(r.range(21.5, 24.5), 20 + r.range(-0.45, 0.45)), metros(17.5, 20 + r.range(-0.5, 0.5))],
    'nasce em cima, torto': (r) => {
      const a = r.range(0, 6.283), x = r.range(21, 24);
      return [metros(x, 20 + r.range(-0.1, 0.1)), metros(x + Math.cos(a) * 1.5, 20 + Math.sin(a) * 0.45), metros(x + (r.next() < 0.5 ? 6 : -6), 20 + r.range(-0.6, 0.6))];
    },
  };
  it.each(Object.keys(naPonte))('no tronco-ponte: %s, em 120 sementes', (nome) => {
    const semFim: number[] = [];
    for (let s = 1; s <= 120; s++) {
      const m = ponte(0.15 + (s % 4) * 0.05), via = naPonte[nome](new Rng(s));
      const c = criatura(s, via[0], PORTES[(s >> 2) % 3]);
      c.tracar(desenho(via), m, true, []);
      if (!ateOFim(c, m)) semFim.push(s);
    }
    expect(semFim).toEqual([]);
  }, 60_000);

  it('atravessando reto, ela segue em cima do tronco', () => {
    for (let s = 1; s <= 20; s++) {
      const m = ponte(0.25), c = criatura(s, metros(17, 20));
      c.tracar(desenho([c.pos, metros(28, 20)]), m, true, []);
      let fora = 0;
      while (c.emRota()) {
        c.passo(DT, m, []);
        if (c.pos.x > 20.5 * PX && c.pos.x < 24.5 * PX) fora = Math.max(fora, Math.abs(c.pos.y - 20 * PX));
      }
      expect(fora).toBeLessThan(0.25 * PX);
    }
  });
});

describe('o corpo não vira nem desliza de estalo', () => {
  const MAIOR = 720 / 60 + 0.5; // giro_max_graus_s num passo

  it.each([1, 3, 7, 42])('semente %i: o passeio vira no ritmo da rota', (s) => {
    const m = campo(60, 60), c = criatura(s, metros(30, 30));
    c._autoEspera = 0;
    let maior = 0, antes = { ...c.olhar }, andou = 0;
    for (let k = 0; k < 120 * 60; k++) {
      const p = c.pos;
      c.passo(DT, m, []);
      andou += distance(p, c.pos);
      maior = Math.max(maior, graus(antes, c.olhar));
      antes = { ...c.olhar };
    }
    expect(andou).toBeGreaterThan(5 * PX);
    expect(maior).toBeLessThan(MAIOR);
  });

  it('o passeio segue a fase, a fraqueza e o chão', () => {
    const rapida = (fase: number, chao: number): number => {
      const m = campo(60, 60), c = criatura(5, metros(30, 30));
      c._autoEspera = 0;
      c.fatorVelocidade = fase;
      c.terreno = { fatorVelocidade: () => chao };
      let v = 0;
      for (let k = 0; k < 1200; k++) { const p = c.pos; c.passo(DT, m, []); v = Math.max(v, distance(p, c.pos)); }
      return v;
    };
    const base = rapida(1, 1);
    expect(base).toBeGreaterThan(0);
    for (const [fase, chao] of [[0.7, 1], [0.42, 1], [1, 0.5], [0.7, 0.5]]) expect(rapida(fase, chao)).toBeCloseTo(base * fase * chao, 3);
  });

  it.each([1, 7, 42])('semente %i: trotando, o traço para trás não a faz deslizar de costas', (s) => {
    const m = campo(80, 40), c = criatura(s, metros(20, 20));
    c.tracar(desenho([c.pos, metros(55, 20)]), m, true, []);
    for (let k = 0; k < 120; k++) c.passo(DT, m, []);
    expect(c.trotando()).toBe(true);
    c.tracar(desenho([c.pos, metros(20, 20 + (s % 3) * 0.2)]), m, true, []);
    let costas = 0;
    for (let k = 0; k < 60; k++) {
      const p = c.pos;
      c.passo(DT, m, []);
      const d = v2(c.pos.x - p.x, c.pos.y - p.y);
      if (Math.hypot(d.x, d.y) > 0.05 && graus(d, c.olhar) > 100) costas++;
    }
    expect(costas).toBe(0);
  });

  it('o passeio não entra em chamas, e sai de dentro delas', () => {
    for (let s = 1; s <= 30; s++) {
      const m = campo(60, 60), c = criatura(s, metros(30, 30));
      c._autoEspera = 0;
      const centro = s % 2 ? metros(32.2, 30) : { ...c.pos };
      const emChamas = (x: number, y: number): boolean => distance(v2(x, y), centro) < 1.2 * PX;
      c.terreno = { fatorVelocidade: () => 1, emChamas };
      let entrou = 0, dentro = emChamas(c.pos.x, c.pos.y);
      for (let k = 0; k < 30 * 60; k++) {
        c.passo(DT, m, []);
        const agora = emChamas(c.pos.x, c.pos.y);
        if (agora && !dentro) entrou++;
        dentro = agora;
      }
      expect({ s, entrou, dentro }).toEqual({ s, entrou: 0, dentro: false });
    }
  });

  it('na ladeira o passeio é mais lento, como a rota', () => {
    const andado = (fator: number): number => {
      const m = campo(60, 60), c = criatura(4, metros(30, 30));
      m.fatorInclinacao = () => fator;
      c._autoEspera = 0;
      let soma = 0;
      for (let k = 0; k < 60 * 60; k++) { const p = { ...c.pos }; c.passo(DT, m, []); soma += distance(p, c.pos); }
      return soma;
    };
    expect(andado(0.4)).toBeLessThan(andado(1) * 0.75);
  });

  it('na perseguição do fim do traço ela olha para onde anda', () => {
    for (const lado of [-1, 1]) {
      const m = campo(60, 40), c = criatura(1, metros(20, 20)), pos = metros(24, 20 + lado * 4);
      const alvos = [{ id: 'reativo:1', tipo: 'reativo', pos, raio: 14, travavel: true, dados: { pos, raio: 14, alvoVisivel: () => true, empurrar: () => undefined } }] as never;
      c.miraFinalId = 'reativo:1';
      c._perseguindo = true;
      c._perseguirT = 5;
      for (let k = 0; k < 40; k++) c.passo(DT, m, alvos);
      expect(graus(c.olhar, v2(pos.x - c.pos.x, pos.y - c.pos.y))).toBeLessThan(5);
    }
  });

  it.each([2.4, 2.8, 3.5, 5, 8])('no meio de um fogo de %f m de raio, o passeio a leva para fora', (raio) => {
    for (let s = 1; s <= 20; s++) {
      const m = campo(60, 60), c = criatura(s, metros(30, 30)), centro = { ...c.pos };
      c._autoEspera = 0;
      const emChamas = (x: number, y: number): boolean => distance(v2(x, y), centro) < raio * PX;
      c.terreno = { fatorVelocidade: () => 1, emChamas };
      let t = 0;
      for (; t < 60 && emChamas(c.pos.x, c.pos.y); t += DT) c.passo(DT, m, []);
      expect({ s, saiu: t < 60 }).toEqual({ s, saiu: true });
    }
  });
});

describe('contato e alvos', () => {
  /** Um bicho no caminho, com o dedo mantendo o traço; `vel`: px por quadro depois da batida. */
  function passagem(s: number, vel: number): number {
    const m = campo(60, 9), c = criatura(s, metros(26, 4.5));
    let golpes = 0, anda = 0;
    const dados = { pos: metros(30, 4.5), raio: 14, alvoVisivel: () => true, empurrar: () => { golpes++; } };
    const alvos = () => [{ id: 'reativo:1', tipo: 'reativo', pos: v2(30 * PX + anda, 4.5 * PX), raio: 14, travavel: true, dados }] as never;
    const pts = desenho([c.pos, metros(38, 4.5)]);
    c.tracar(pts, m, true, alvos());
    let batidas = 0;
    for (let q = 0; q < 400 && c.emRota(); q++) {
      c.passo(DT, m, alvos());
      batidas += c.drenarEventos().filter((e) => e === 'batida:reativo:1').length;
      if (golpes) anda += vel;
      if (c.emRota()) c.tracar(pts, m, false, alvos());
    }
    return batidas;
  }
  it('com o dedo na tela, a passagem dá uma batida, ande o bicho ou não', () => {
    for (let s = 1; s <= 5; s++) for (const vel of [0, 0.5, 1, 2]) expect({ s, vel, n: passagem(s, vel) }).toEqual({ s, vel, n: 1 });
  });

  it('o bicho mirado que some no fim do traço não é perseguido', () => {
    for (let s = 1; s <= 10; s++) {
      const m = campo(60, 40), c = criatura(s, metros(20, 20));
      let vivo = true;
      const dados = { pos: metros(32, 20), raio: 14, alvoVisivel: () => vivo, empurrar: () => undefined };
      const alvos = [{ id: 'reativo:1', tipo: 'reativo', pos: dados.pos, raio: 14, travavel: true, dados }] as never;
      const fim = metros(26, 20 + (s % 3) * 0.3);
      c.tracar(desenho([c.pos, fim]), m, true, alvos);
      c.finalizarRota(alvos);
      c.miraFinalId = 'reativo:1';
      for (let k = 0; k < 30; k++) c.passo(DT, m, alvos);
      vivo = false;
      for (let k = 0; k < 600; k++) { c._autoEspera = 1e9; c.passo(DT, m, alvos); }
      expect(c.miraFinalId).toBe('');
      expect(c.pos.x).toBeLessThan(fim.x + PX);
    }
  });

  it('o bote nunca pousa dentro de um tronco em pé ou de uma pedra alta', () => {
    for (let s = 1; s <= 60; s++) {
      const rng = new Rng(s), pedra = s % 2 === 0, raio = rng.range(0.2, 0.5) * PX;
      const de = metros(15, 15), a = rng.range(0, 6.283), d = rng.range(1.5, 3.5) * PX;
      const k = v2(de.x + Math.cos(a) * d, de.y + Math.sin(a) * d);
      const sol: Colisor[] = [{ tipo: pedra ? 'pedra' : 'arvore', a: k, b: { ...k }, raio, altura: pedra ? 0.6 : 99 } as Colisor];
      const m = campo(34, 30, pedra ? [] : sol, pedra ? sol : []), c = criatura(s, de, PORTES[s % 3]);
      c.olhar = v2(Math.cos(a), Math.sin(a));
      c._bote = true;
      c._boteDe = { ...de };
      // pousaria no eixo, ou a meio raio dele
      c.pos = v2(k.x - Math.cos(a) * raio * (s % 3) * 0.4, k.y - Math.sin(a) * raio * (s % 3) * 0.4);
      c._pousarBote(m, []);
      expect(distanciaAoEixo(c.pos, sol[0])).toBeGreaterThan(raio);
      expect(distance(c.pos, de)).toBeLessThanOrEqual(d);
    }
  });
});

describe('parada de propósito é parada', () => {
  const comRota = (s: number): [Mundo, Corpo] => {
    const m = campo(60, 40), c = criatura(s, metros(20, 20));
    c.tracar(desenho([c.pos, metros(35, 20)]), m, true, []);
    for (let k = 0; k < 30; k++) c.passo(DT, m, []);
    return [m, c];
  };
  it.each<[string, (c: Corpo) => void]>([
    ['hesitando', (c) => { c.hesitarS = 1; }],
    ['na pausa do tiro', (c) => { c._pausaT = 1; }],
    ['carregando o tiro', (c) => { c._cargaAtiva = true; }],
    ['apagada', (c) => { c.bloqueio.quieta = true; }],
    ['atordoada', (c) => { c.levarGolpe(v2(0, 1), 0, 0.6); }],
  ])('com a rota viva, %s não está em deslocamento', (_, segurar) => {
    const [m, c] = comRota(3);
    expect(c.emDeslocamento()).toBe(true);
    segurar(c);
    const p = { ...c.pos };
    c.passo(DT, m, []);
    expect(distance(c.pos, p)).toBeLessThan(0.01);
    expect(c.emDeslocamento()).toBe(false);
  });

  it('barrada com a rota viva, não está em deslocamento', () => {
    const [, c] = comRota(3);
    c._barrado = true;
    expect(c.emRota()).toBe(true);
    expect(c.emDeslocamento()).toBe(false);
  });

  it('apagar na inércia da chegada a para ali', () => {
    const m = campo(60, 40), c = criatura(3, metros(20, 20));
    c.tracar(desenho([c.pos, metros(32, 20)]), m, true, []);
    expect(ateOFim(c, m)).toBe(true);
    expect(c.emInercia()).toBe(true);
    c.bloqueio.quieta = true;
    c.passo(DT, m, []);
    c.bloqueio.quieta = false;
    const p = { ...c.pos };
    for (let k = 0; k < 30; k++) c.passo(DT, m, []);
    expect(distance(c.pos, p)).toBeLessThan(0.01);
  });

  it('apagar no meio do passeio para o passeio', () => {
    const m = campo(60, 60), c = criatura(3, metros(30, 30));
    c._autoEspera = 0;
    for (let k = 0; k < 6000 && !c.emDeslocamento(); k++) c.passo(DT, m, []);
    expect(c.emDeslocamento()).toBe(true);
    c.bloqueio.quieta = true;
    c.passo(DT, m, []);
    c.bloqueio.quieta = false;
    expect(c.autonomia).toBe('parado');
  });

  it('segurar na inércia do fim do caminho não abre cratera', () => {
    const m = campo(60, 40), c = criatura(3, metros(20, 20));
    c.tracar(desenho([c.pos, metros(32, 20)]), m, true, []);
    expect(ateOFim(c, m)).toBe(true);
    expect(c.emInercia()).toBe(true);
    c.drenarEventos();
    const r = c.comandar({ acao: 'segurar', alvo: v2(0, 0), pontos: [] } as never, m, []);
    expect(r).toBe('recusado: andando');
    for (let k = 0; k < 60; k++) c.passo(DT, m, []);
    expect(c.drenarEventos()).not.toContain('cratera:pedido');
    expect(c.comandar({ acao: 'segurar', alvo: v2(0, 0), pontos: [] } as never, m, [])).toMatch(/^ok/);
  });
});
