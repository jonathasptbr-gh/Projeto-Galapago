import { describe, expect, it } from 'vitest';
import { Boneco } from './boneco';
import { montar } from '../src/sim/alvos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import {
  type Tocavel, chaveHabilidade, destinoDoBote, marcaValida, resolverToque, seletorInicial,
} from '../src/sim/marca';
import { Necessidades, type DefsNecessidades } from '../src/sim/necessidades';
import { Perigo, type DefsPerigo } from '../src/sim/perigo';
import { distance, v2 } from '../src/sim/vec';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import necessidadesJson from '../../dados/necessidades.json';
import perigoJson from '../../dados/perigo.json';

// E2b — toque, marca e habilidades por gesto (docs/guias/criatura.md#toque-marca-e-habilidades-e2b).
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

const T: Tocavel[] = [
  { id: 'reativo:0', tipo: 'inimigo', pos: v2(200, 100), raio: 14 },
  { id: 'comida:1', tipo: 'comida', pos: v2(50, 300), raio: 6 },
  { id: 'animal', tipo: 'animal', pos: v2(0, 0), raio: 12 },
];

describe('E2b — o toque marca, não anda', () => {
  it('toque num tocável marca; no marcado desmarca; noutro troca', () => {
    expect(resolverToque(v2(205, 104), T, '', 26)).toEqual({ acao: 'marcar', id: 'reativo:0', tipo: 'inimigo' });
    expect(resolverToque(v2(205, 104), T, 'reativo:0', 26)).toEqual({ acao: 'desmarcar', id: 'reativo:0' });
    expect(resolverToque(v2(52, 300), T, 'reativo:0', 26)).toEqual({ acao: 'marcar', id: 'comida:1', tipo: 'comida' });
  });

  it('R42: no meio de um caminho, o toque no vazio atira para o destino; o inimigo marcado e o tocável sob o dedo valem mais', () => {
    for (const [ponto, marca, quer] of [
      [v2(600, 600), '', { acao: 'tiro', id: '' }], [null, '', { acao: 'tiro', id: '' }],
      [v2(600, 600), 'comida:1', { acao: 'tiro', id: '' }], [v2(600, 600), 'reativo:0', { acao: 'tiro', id: 'reativo:0' }],
      [v2(205, 104), '', { acao: 'marcar', id: 'reativo:0', tipo: 'inimigo' }], [v2(3, 2), '', { acao: 'animal' }],
    ] as const) expect(resolverToque(ponto, T, marca, 26, true)).toEqual(quer);
  });

  it('PED-2: sem fogo para atirar, o toque no vazio não a para; com inimigo marcado, o rosnado continua', () => {
    for (const marca of ['', 'comida:1']) expect(resolverToque(v2(600, 600), T, marca, 26, false).acao).toBe('nada');
    expect(resolverToque(v2(600, 600), T, 'reativo:0', 26, false)).toEqual({ acao: 'tiro', id: 'reativo:0' });
  });

  it('toque no vazio sem marca não faz nada (não cria caminho)', () => {
    expect(resolverToque(v2(600, 600), T, '', 26).acao).toBe('nada');
    expect(resolverToque(null, T, '', 26).acao).toBe('nada');
  });

  it('com inimigo marcado, toque fora de tocável ATIRA nele; com comida marcada, não', () => {
    expect(resolverToque(v2(600, 600), T, 'reativo:0', 26)).toEqual({ acao: 'tiro', id: 'reativo:0' });
    expect(resolverToque(v2(600, 600), T, 'comida:1', 26).acao).toBe('nada');
  });

  it('o próprio animal é tocável: não marca nem atira, o toque é dele (E3b: dormir)', () => {
    expect(resolverToque(v2(3, 2), T, 'reativo:0', 26)).toEqual({ acao: 'animal' });
  });

  it('a marca sai sozinha quando o alvo some', () => {
    expect(marcaValida('reativo:0', T)).toBe(true);
    expect(marcaValida('reativo:0', T.filter((t) => t.id !== 'reativo:0'))).toBe(false);
    expect(marcaValida('', T)).toBe(false);
  });

  it('o seletor do jogo começa com as quatro DESLIGADAS e lê o que foi salvo', () => {
    expect(seletorInicial(() => null, false)).toEqual({ fogo: false, cratera: false, agua: false, vento: false });
    const salvo: Record<string, string> = { [chaveHabilidade('vento')]: '1', [chaveHabilidade('fogo')]: 'x' };
    expect(seletorInicial((k) => salvo[k] ?? null, false)).toEqual({ fogo: false, cratera: false, agua: false, vento: true });
  });
});

describe('E2b — tiro = fogo', () => {
  it('sem marca nem destino o tiro é recusado', () => {
    const [m, c] = setup();
    c.cargaTiroS = 0;
    expect(c.comandar({ acao: 'tiro' } as never, m, [])).toBe('recusado: sem alvo');
    expect(c.efeitos.length).toBe(0);
  });

  it('com marca, o tiro sai na direção do alvo marcado, com elemento fogo, e acende no impacto', () => {
    const [m, c] = setup();
    const b = new Boneco();
    b.pos = v2(80, 320);
    const alvos = montar([], [b], m);
    c.marcar(alvos[0].id);
    c.cargaTiroS = 0;
    expect(c.comandar({ acao: 'tiro' } as never, m, alvos)).toBe('ok: tiro');
    const ef = c.efeitos[0];
    expect(ef.elemento).toBe('fogo');
    expect(ef.dir.y).toBeGreaterThan(0.99);
    const evs = rodar(c, m, 1, alvos);
    expect(evs).toContain('acerto:' + alvos[0].id);
    expect(c.drenarImpactos().length).toBe(1);
  });
});

describe('A1 — o destino do tiro é o do caminho que o jogador fez', () => {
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

  it('indo sozinha, nenhum, mesmo depois de um traço ou com o dedo velho na tela; o traço por cima devolve', () => {
    const [m, c] = setup();
    traca(c, m);
    const dedo = [{ ...c.pos }, { ...FIM }];
    c.cancelarRota();
    vai(c, m);
    expect(c.emRota()).toBe(true);
    expect(c.destinoDoTraco()).toBeNull();
    c._tracoFeito = { n: dedo.length, fim: { ...FIM } };
    c.tracar(dedo, m, false, []);
    expect(c.destinoDoTraco()).toBeNull();
    traca(c, m);
    expect(distance(c.destinoDoTraco()!, FIM)).toBeLessThan(1);
  });
});

describe('R42 — sem inimigo marcado, o tiro vai para o destino do caminho', () => {
  const ALCANCE = (acoes.combate as Record<string, number>).tiro_alcance;
  /** No caminho até `fim`, com `s` segundos já andados, toca: devolve onde o tiro caiu e onde ela acabou. */
  const atirar = (fim: { x: number; y: number }, o: { s?: number; marca?: { x: number; y: number }; shift?: number } = {}) => {
    const [m, c] = setup();
    const alvos = o.marca ? montar([], [Object.assign(new Boneco(), { pos: v2(o.marca.x, o.marca.y) })], m) : montar([], [], m);
    if (o.marca) c.marcar(alvos[0].id);
    c.comandar({ acao: 'mover', pontos: [{ ...c.pos }, v2(fim.x, fim.y)] } as never, m, alvos);
    rodar(c, m, o.s ?? 0.3, alvos);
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

  it('com inimigo marcado, mira nele e não no destino', () => {
    const r = atirar(v2(260, 192), { marca: { x: 90, y: 330 } });
    expect(r.queda.y).toBeGreaterThan(280);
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

describe('E2b — sem elemento, o tiro é um rosnado', () => {
  it('FOGO desligado: a mesma carga fixa solta só o rosnado, sem projétil', () => {
    const [m, c] = setup();
    const b = new Boneco();
    b.pos = v2(80, 320);
    const alvos = montar([], [b], m);
    c.marcar(alvos[0].id);
    c.tiroComElemento = false;
    expect(c.cargaTiroS).toBeCloseTo((acoes.combate!.tiro_carga_s as number), 6);
    expect(c.comandar({ acao: 'tiro' } as never, m, alvos)).toBe('ok: carregando');
    const evs = rodar(c, m, 0.6, alvos);
    expect(evs).toContain('rosnado:' + alvos[0].id);
    expect(c.efeitos.length).toBe(0);
    expect(c.drenarImpactos().length).toBe(0);
  });
});

describe('E2b — o pulo é um bote', () => {
  it('parada, o bote vai para frente, mais longe que o pulo de hoje (que não andava)', () => {
    const [m, c] = setup();
    const de = { ...c.pos };
    expect(c.comandar({ acao: 'pular' } as never, m, [])).toBe('ok: bote');
    const evs = rodar(c, m, 0.8);
    expect(evs).toContain('bote:on');
    expect(c.pos.x - de.x).toBeCloseTo(acoes.pular!.bote!.distancia_px!, 0);
    expect(Math.abs(c.pos.y - de.y)).toBeLessThan(1);
  });

  it('com alvo marcado a até 1,5× o bote, mira e cai nele; mais longe, pula reto', () => {
    const [m, c] = setup();
    const b = new Boneco();
    const L = c.comprimentoBote();
    b.pos = v2(c.pos.x + L * 0.9, c.pos.y + L * 0.9); // ≈ 1,27× o bote, na diagonal
    const alvos = montar([], [b], m);
    c.marcar(alvos[0].id);
    const alvoAntes = { ...b.pos };
    expect(c.comandar({ acao: 'pular' } as never, m, alvos)).toBe('ok: bote');
    const evs = rodar(c, m, 0.8, alvos);
    expect(evs).toContain('bote:mira');
    expect(distance(c.pos, alvoAntes)).toBeLessThan(2);
    expect(evs).toContain('bote:acerto:' + alvos[0].id);

    const [m2, c2] = setup();
    const longe = new Boneco();
    longe.pos = v2(c2.pos.x, c2.pos.y + L * 2);
    const alvos2 = montar([], [longe], m2);
    c2.marcar(alvos2[0].id);
    const de = { ...c2.pos };
    c2.comandar({ acao: 'pular' } as never, m2, alvos2);
    const evs2 = rodar(c2, m2, 0.8, alvos2);
    expect(evs2).toContain('bote:on');
    expect(c2.pos.x - de.x).toBeCloseTo(L, 0); // reto, na direção em que olha
  });

  it('destinoDoBote: o teto da mira é 1,5× o comprimento', () => {
    expect(destinoDoBote(v2(0, 0), v2(1, 0), 100, 1.5, v2(0, 149)).mirou).toBe(true);
    expect(destinoDoBote(v2(0, 0), v2(1, 0), 100, 1.5, v2(0, 151))).toEqual({ ate: v2(100, 0), mirou: false });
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

  it('sede zerada bloqueia o bote', () => {
    const [m, c] = setup();
    c.bloqueio.pular = true;
    expect(c.comandar({ acao: 'pular' } as never, m, [])).toBe('recusado: sem sede');
  });
});

describe('E2b — segurar parado = cratera', () => {
  it('segurar sem caminho pede cratera', () => {
    const [m, c] = setup();
    expect(c.comandar({ acao: 'segurar' } as never, m, [])).toBe('ok: cratera');
    expect(c.drenarEventos()).toContain('cratera:pedido');
    expect(c.habilidadeAtiva()).toBe(false);
  });
});

describe('E2b — gastos e bloqueio por trecho zerado', () => {
  const DEFS = necessidadesJson as unknown as DefsNecessidades;
  const S_DIA = 386;
  const ev = DEFS.barra.gasto_evento;

  it('o bote gasta bem mais sede que o pulo e que ~5 s de corrida', () => {
    const sprintS = (DEFS.barra.gasto_dia.sprint.sede ?? 0) / S_DIA;
    expect(ev.bote.sede!).toBeGreaterThan(ev.pulo.sede! * 2);
    expect(ev.bote.sede!).toBeGreaterThan(sprintS * 5);
  });

  it('tiro (fogo), cratera e vento gastam fome; correr com água gasta fome por segundo', () => {
    for (const h of ['fogo', 'cratera', 'vento'] as const) {
      expect(ev[h].fome!).toBeGreaterThan(ev[h].sede ?? 0);
    }
    expect(DEFS.barra.gasto_s.agua.fome!).toBeGreaterThan(0);
  });

  it('fome zerada não deixa sair habilidade; sede zerada, o bote', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.fome = 0;
    for (const h of ['fogo', 'cratera', 'vento'] as const) expect(n.gastar(h)).toBe(false);
    expect(n.gastarContinuo('agua', 1)).toBe(false);
    expect(n.gastar('bote')).toBe(true);
    const s = new Necessidades(DEFS, S_DIA);
    s.sede = 0;
    expect(s.gastar('bote')).toBe(false);
    expect(s.gastar('fogo')).toBe(true);
  });
});

describe('E2b — esbarrão nos bichos', () => {
  it('a presa é pega pelo bote', () => {
    const p = new Perigo(perigoJson as unknown as DefsPerigo, 3);
    p.presa = { x: 8, z: 8, rumo: 0, t: 0, estado: 'vagando', idade: 0, vagarT: 0 };
    expect(p.pegarPresa()).toBe('presa:pega');
    expect(p.presa).toBeNull();
  });
});
