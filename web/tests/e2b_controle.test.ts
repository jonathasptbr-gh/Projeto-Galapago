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
import acoesJson from '../src/data/acoes.json';
import terrenosJson from '../src/data/terrenos.json';
import necessidadesJson from '../src/data/necessidades.json';
import perigoJson from '../src/data/perigo.json';

// E2b — toque, marca e habilidades por gesto (docs/conceito/nucleo.md#toque-marca-e-habilidades).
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

describe('E2b — tiro = fogo, só com alvo marcado', () => {
  it('sem marca o tiro é recusado (nem para o fim da rota)', () => {
    const [m, c] = setup();
    c.cargaTiroS = 0;
    expect(c.comandar({ acao: 'tiro' } as never, m, [])).toBe('recusado: sem alvo marcado');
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

  it('o rosnado faz o predador perto hesitar; longe, nada', () => {
    const p = new Perigo(perigoJson as unknown as DefsPerigo, 3);
    p.predador = { x: 4, z: 0, rumo: 0, t: 0, estado: 'perseguindo', perto: false, perseguido: 0, escondidoT: 0, mordidaT: 0 };
    expect(p.rosnado(0, 0)).toBe('predador:hesitou');
    expect(p.predador.estado).toBe('pausado');
    p.predador.estado = 'perseguindo';
    p.predador.x = 20;
    expect(p.rosnado(0, 0)).toBe('');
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
  it('segurar sem caminho pede cratera (o escavar antigo não sai)', () => {
    const [m, c] = setup();
    expect(c.comandar({ acao: 'segurar' } as never, m, [])).toBe('ok: cratera');
    expect(c.drenarEventos()).toContain('cratera:pedido');
    expect(c.escavando).toBe(false);
    expect(c.camada).toBe('superficie');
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
  it('o esbarrão empurra o predador e ele perde o rastro; a presa é pega', () => {
    const p = new Perigo(perigoJson as unknown as DefsPerigo, 3);
    p.predador = { x: 5, z: 5, rumo: 0, t: 0, estado: 'perseguindo', perto: false, perseguido: 0, escondidoT: 0, mordidaT: 0 };
    p.presa = { x: 8, z: 8, rumo: 0, t: 0, estado: 'vagando', idade: 0, vagarT: 0 };
    expect(p.esbarrao('predador', 1, 0, 1.2)).toBe('predador:esbarrado');
    expect(p.predador.estado).toBe('pausado');
    const q = { livre: () => true, queimando: () => false };
    p.passo(1 / 30, 1, { x: 0, z: 0, correndo: false, noAr: false, escondido: false }, q);
    expect(p.predador!.x).toBeCloseTo(6.2, 1);
    expect(p.esbarrao('presa', 0, 0, 0)).toBe('presa:pega');
    expect(p.presa).toBeNull();
  });
});
