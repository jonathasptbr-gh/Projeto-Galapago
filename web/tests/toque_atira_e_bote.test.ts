import { describe, expect, it } from 'vitest';
import { Boneco } from './boneco';
import { montar } from '../src/sim/alvos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Tocavel, destinoDoBote, toqueAtira } from '../src/sim/toque';
import { distance, v2 } from '../src/sim/vec';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';

// E2b — toque, tiro e bote (docs/guias/criatura.md#toque-tiro-e-bote).
const acoes = acoesJson as unknown as Defs;
const terrenos = terrenosJson as unknown as Terrenos;
const DT = 1 / 30;
const MAPA = Array.from({ length: 12 }, () => ',,,,,,,,,,,,,,,,,,,,');

function setup(): [Mundo, Corpo] {
  const m = Mundo.criar({ celula_px: 32, celulas: MAPA, subsolo: [] }, terrenos);
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = v2(80, 192);
  c.olhar = v2(1, 0);
  return [m, c];
}

function rodar(c: Corpo, m: Mundo, s: number, alvos = montar([], [], m)): string[] {
  const evs: string[] = [];
  for (let t = 0; t < s; t += DT) {
    c.passo(DT, m, alvos);
    evs.push(...c.drenarEventos());
  }
  return evs;
}

const ELA: Tocavel = { pos: v2(0, 0), raio: 12 };

describe('o toque não anda', () => {
  it('no meio de um caminho, o toque atira para o destino, também fora do chão', () => {
    for (const ponto of [v2(600, 600), null]) for (const ela of [ELA, null]) expect(toqueAtira(ponto, ela, 26, v2(260, 192))).toBe(true);
  });

  it('sem caminho, não faz nada', () => {
    for (const ponto of [v2(600, 600), null]) expect(toqueAtira(ponto, ELA, 26, null)).toBe(false);
  });

  it('o toque nela não atira; a folga do dedo conta', () => {
    expect(toqueAtira(v2(3, 2), ELA, 26, v2(260, 192))).toBe(false);
    expect(toqueAtira(v2(37, 0), ELA, 26, v2(260, 192))).toBe(false);
    expect(toqueAtira(v2(39, 0), ELA, 26, v2(260, 192))).toBe(true);
  });

  it('de lado para a câmera, vale do pé ao meio do corpo como se vê', () => {
    const vista = { ...ELA, visto: v2(60, 80) };
    for (const [x, y, atira] of [[30, 40, false], [60, 80, false], [90, 120, true], [30 + 40, 40 - 30, true]] as const) {
      expect(toqueAtira(v2(x, y), vista, 26, v2(260, 192)), `${x}, ${y}`).toBe(atira);
    }
  });

});

describe('tiro = fogo', () => {
  it('sem destino o tiro é recusado', () => {
    const [m, c] = setup();
    c.cargaTiroS = 0;
    expect(c.comandar({ acao: 'tiro' } as never, m, [])).toBe('recusado: sem alvo');
    expect(c.efeitos.length).toBe(0);
  });

  it('sai na direção do destino, com elemento fogo, acerta quem está ali e acende no impacto', () => {
    const [m, c] = setup();
    const b = new Boneco();
    b.pos = v2(80, 320);
    const alvos = montar([], [b], m);
    c.cargaTiroS = 0;
    expect(c.comandar({ acao: 'tiro', destino: v2(80, 320) } as never, m, alvos)).toBe('ok: tiro');
    const ef = c.efeitos[0];
    expect(ef.elemento).toBe('fogo');
    expect(ef.dir.y).toBeGreaterThan(0.99);
    const evs = rodar(c, m, 1, alvos);
    expect(evs).toContain('acerto:' + alvos[0].id);
    expect(c.drenarImpactos().length).toBe(1);
  });
});

describe('o destino do tiro é o do caminho que o jogador fez', () => {
  const FIM = v2(260, 192), OUTRO = v2(200, 60);
  const traca = (c: Corpo, m: Mundo, fim = FIM) => c.tracar([{ ...c.pos }, { ...fim }], m, true, []);
  const vai = (c: Corpo, m: Mundo, fim = OUTRO) => c.comandar({ acao: 'mover', pontos: [{ ...fim }] } as never, m, []);

  it('no traço, é o fim dele; parada ou desfeito, nenhum', () => {
    const [m, c] = setup();
    expect(c.destinoDoTraco()).toBeNull();
    traca(c, m);
    rodar(c, m, 0.3);
    expect(distance(c.destinoDoTraco()!, FIM)).toBeLessThan(1);
    c.cancelarRota();
    expect(c.destinoDoTraco()).toBeNull();
  });

  it('indo sozinha, nenhum, mesmo depois de um traço; o traço por cima devolve', () => {
    const [m, c] = setup();
    traca(c, m);
    c.cancelarRota();
    vai(c, m);
    expect(c.emRota()).toBe(true);
    expect(c.destinoDoTraco()).toBeNull();
    traca(c, m);
    expect(distance(c.destinoDoTraco()!, FIM)).toBeLessThan(1);
  });
});

describe('o tiro vai para o destino do caminho', () => {
  const ALCANCE = (acoes.combate as Record<string, number>).tiro_alcance;
  /** No caminho até `fim`, com `s` segundos já andados, toca: devolve onde o tiro caiu e onde ela acabou. */
  const atirar = (fim: { x: number; y: number }, s = 0.3) => {
    const [m, c] = setup();
    const alvos = montar([], [], m);
    c.comandar({ acao: 'mover', pontos: [{ ...c.pos }, v2(fim.x, fim.y)] } as never, m, alvos);
    rodar(c, m, s, alvos);
    expect(c.emRota()).toBe(true);
    const destino = c.rota[c.rota.length - 1];
    expect(c.comandar({ acao: 'tiro', destino } as never, m, alvos)).toBe('ok: carregando');
    const de = { ...c.pos };
    let quedas: { x: number; y: number }[] = [];
    for (let t = 0; t < 8 && !quedas.length; t += DT) {
      c.passo(DT, m, alvos);
      quedas = c.drenarImpactos();
    }
    expect(c.emRota()).toBe(true);
    rodar(c, m, 12, alvos);
    return { de, queda: quedas[0], final: { ...c.pos }, c };
  };

  it('cai no destino, em qualquer rumo, e ela retoma o caminho até ele', () => {
    for (const fim of [v2(260, 192), v2(200, 60), v2(230, 330), v2(80, 340)]) {
      const r = atirar(fim);
      expect(distance(r.queda, fim)).toBeLessThan(4);
      expect(distance(r.final, fim)).toBeLessThan(24);
    }
  });

  it('além do alcance, vai na direção do destino até o alcance', () => {
    const fim = v2(600, 200);
    const r = atirar(fim);
    const andou = distance(r.queda, r.de);
    expect(andou).toBeGreaterThanOrEqual(ALCANCE);
    expect(andou).toBeLessThan(distance(fim, r.de) - 20);
    expect(Math.abs((r.queda.y - r.de.y) / andou - (fim.y - r.de.y) / distance(fim, r.de))).toBeLessThan(0.01);
  });

  it('a troca de janela no meio da carga não muda onde ele cai', () => {
    const [m, c] = setup();
    c.comandar({ acao: 'mover', pontos: [{ ...c.pos }, v2(260, 192)] } as never, m, []);
    rodar(c, m, 0.2);
    c.comandar({ acao: 'tiro', destino: c.rota[c.rota.length - 1] } as never, m, []);
    rodar(c, m, 0.1);
    c.rebasear(32, 64);
    let q: { x: number; y: number }[] = [];
    for (let t = 0; t < 3 && !q.length; t += DT) { c.passo(DT, m, montar([], [], m)); q = c.drenarImpactos(); }
    expect(distance(q[0], v2(228, 128))).toBeLessThan(4);
  });

  it('um traço novo durante a carga desfaz o tiro, e o destino velho não volta no próximo', () => {
    const [m, c] = setup();
    c.comandar({ acao: 'mover', pontos: [{ ...c.pos }, v2(260, 192)] } as never, m, []);
    c.comandar({ acao: 'tiro', destino: v2(260, 192) } as never, m, []);
    c.comandar({ acao: 'mover', pontos: [{ ...c.pos }, v2(80, 330)] } as never, m, []);
    expect(rodar(c, m, 1)).not.toContain('tiro:disparo');
    expect(c._cargaPonto).toBeNull();
  });
});

describe('o segundo toque abre a cratera no tiro', () => {
  const RECARGA = (acoes.combate as Record<string, number>).tiro_recarga_s, FIM = v2(300, 192);
  /** Atira na hora e anda `s` segundos. */
  const solto = (s: number): [Mundo, Corpo] => {
    const [m, c] = setup();
    c.cargaTiroS = 0;
    c.comandar({ acao: 'tiro', destino: FIM }, m, []);
    rodar(c, m, s);
    return [m, c];
  };
  const segundo = (c: Corpo, m: Mundo) => c.comandar({ acao: 'segundo_toque' }, m, []);

  it('no ar, onde ele está, e ali ele acaba, sem fogo', () => {
    const [m, c] = solto(0.2), onde = { ...c.efeitos[0].pos };
    expect(onde.x).toBeGreaterThan(c.pos.x + 32);
    expect(onde.x).toBeLessThan(FIM.x - 32);
    expect([segundo(c, m), c.drenarCrateras(), c.efeitos]).toEqual(['ok: cratera', [onde], []]);
    rodar(c, m, 1);
    expect(c.drenarImpactos()).toEqual([]);
  });

  it('já caído, onde caiu; e uma por tiro', () => {
    const [m, c] = solto(0.7);
    expect(c.efeitos).toEqual([]);
    expect([segundo(c, m), segundo(c, m)]).toEqual(['ok: cratera', 'recusado: sem tiro']);
    const [onde, ...mais] = c.drenarCrateras();
    expect(distance(onde, FIM)).toBeLessThan(1);
    expect(mais).toEqual([]);
  });

  it('vale até o tiro recarregar, quando o toque volta a ser tiro', () => {
    const [m, c] = solto(RECARGA - 0.1);
    expect(c.tiroSolto()).toBe(true);
    rodar(c, m, 0.2);
    expect(c.tiroSolto()).toBe(false);
    expect(new Corpo(acoes).tiroSolto()).toBe(false);
  });

  it('a troca de janela antes do segundo toque, ou antes de a cratera abrir, não a tira do lugar', () => {
    for (const antes of [true, false]) {
      const [m, c] = solto(0.7);
      if (antes) c.rebasear(32, 64);
      segundo(c, m);
      if (!antes) c.rebasear(32, 64);
      expect(distance(c.drenarCrateras()[0], v2(FIM.x - 32, FIM.y - 64))).toBeLessThan(1);
    }
  });
});

describe('o pulo é um bote', () => {
  it('parada, o bote vai para frente, mais longe que o pulo de hoje (que não andava)', () => {
    const [m, c] = setup();
    const de = { ...c.pos };
    expect(c.comandar({ acao: 'pular' } as never, m, [])).toBe('ok: bote');
    const evs = rodar(c, m, 0.8);
    expect(evs).toContain('bote:on');
    expect(c.pos.x - de.x).toBeCloseTo(acoes.pular!.bote!.distancia_px!, 0);
    expect(Math.abs(c.pos.y - de.y)).toBeLessThan(1);
  });

  it('destinoDoBote: reto no comprimento; com caminho, no ponto dele', () => {
    expect(destinoDoBote(v2(0, 0), v2(2, 0), 100)).toEqual(v2(100, 0));
    expect(destinoDoBote(v2(0, 0), v2(3, 4), 100)).toEqual(v2(60, 80));
    expect(destinoDoBote(v2(0, 0), v2(1, 0), 100, v2(30, 40))).toEqual(v2(30, 40));
  });

  it('o bote que cai em cima de um bicho o empurra', () => {
    const [m, c] = setup();
    const b = new Boneco();
    b.pos = v2(c.pos.x + c.comprimentoBote(), c.pos.y);
    const alvos = montar([], [b], m);
    c.comandar({ acao: 'pular' } as never, m, alvos);
    expect(rodar(c, m, 0.8, alvos)).toContain('bote:acerto:' + alvos[0].id);
  });

  it('o esbarrão do bote empurra mais que a batida', () => {
    expect(acoes.pular!.bote!.empurrao!).toBeGreaterThan((acoes as { batida?: unknown } & Defs).combate!.batida_empurrao as number);
  });

  it('o pulo automático do degrau não é bote', () => {
    const [m, c] = setup();
    const de = { ...c.pos };
    c._iniciarPulo();
    const evs = rodar(c, m, 0.8);
    expect(evs).not.toContain('bote:on');
    expect(distance(c.pos, de)).toBeLessThan(1);
  });

});
