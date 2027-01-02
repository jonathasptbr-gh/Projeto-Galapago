import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type FormaCaida, ponteDeCaidas } from '../src/sim/caidas';
import {
  CONTATO_DADOS, type Colisor, type ColisorMundo, aderePonte, colisoresDe, colisoresLocais, distanciaAoEixo, marcarPontes,
} from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

// B44(b) (docs/guias/criatura.md#contato-e-pulo-automático-r7): subir na ponte.
const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;
const PX = 32; // 1 célula = 1 m

function mapa(larg = 24, alt = 9): Mundo {
  return Mundo.criar({ celula_px: PX, celulas: Array.from({ length: alt }, () => ','.repeat(larg)) }, terrenos);
}

function corpo(pos: Vec2): Corpo {
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = { ...pos };
  return c;
}

/** O tronco do teste: de (8; 4,5) a (14; 4,5) m, raio 0,15 m (a recente do B44a), sobre o rio de x 9 a 13. */
const A = { x: 8, z: 4.5 };
const B = { x: 14, z: 4.5 };
const RAIO = 0.15;
function tronco(ponte: boolean, a = A, b = B): Colisor {
  return { tipo: 'tronco', a: v2(a.x * PX, a.z * PX), b: v2(b.x * PX, b.z * PX), raio: RAIO * PX, altura: 2 * RAIO, ...(ponte ? { ponte: true } : {}) };
}
const FORMA: FormaCaida = { tipo: 'recente', x0: A.x, y0: RAIO, z0: A.z, x1: B.x, y1: RAIO, z1: B.z, raio: RAIO, altura: 2 * RAIO };
const chao = (): number => 0;
const rio = (x: number): number => (x > 9 && x < 13 ? 1 : 0);
/** A profundidade onde ela pisa, como o jogo (`jogo.chao.fundura`): 0 em cima da ponte. */
const profundidade = (p: Vec2): number => {
  const x = p.x / PX, z = p.y / PX;
  const d = rio(x);
  return d > 0 && ponteDeCaidas([FORMA], x, z, chao, rio) !== null ? 0 : d;
};

interface Volta { eventos: string[]; passou: boolean; maxProf: number; maxLateral: number; perto: number }

/** Anda o traço `pts` (m) até o fim; mede a água onde ela pisa e o desvio lateral do eixo no rio. */
function andar(m: Mundo, c: Corpo, pts: Vec2[], log: Colisor, seg = 14, corre = false): Volta {
  const rota: Vec2[] = [];
  let ant = c.pos;
  for (const p of pts) {
    const q = v2(p.x * PX, p.y * PX);
    for (let i = 1; i <= 20; i++) rota.push(v2(ant.x + ((q.x - ant.x) * i) / 20, ant.y + ((q.y - ant.y) * i) / 20));
    ant = q;
  }
  c.comandar({ acao: 'mover', pontos: rota }, m, []);
  if (corre) c.comandar({ acao: 'segurar' }, m, []);
  const eventos: string[] = [];
  let maxProf = 0, maxLateral = 0, perto = Infinity, t = 0;
  while (c.emRota() && t < seg) {
    c.passo(DT, m, []);
    eventos.push(...c.drenarEventos());
    if (!c.noAr()) {
      maxProf = Math.max(maxProf, profundidade(c.pos));
      perto = Math.min(perto, distanciaAoEixo(c.pos, log));
      if (rio(c.pos.x / PX) > 0) maxLateral = Math.max(maxLateral, Math.abs(c.pos.y / PX - A.z));
    }
    t += DT;
  }
  return { eventos, passou: !c.emRota(), maxProf, maxLateral, perto };
}

describe('a regra: o traço adere à ponte?', () => {
  const d = CONTATO_DADOS;
  const log = tronco(true);
  const linha = (a: Vec2, b: Vec2): Vec2[] => Array.from({ length: 31 }, (_, i) => v2((a.x + ((b.x - a.x) * i) / 30) * PX, (a.y + ((b.y - a.y) * i) / 30) * PX));

  it('os limiares estão nos dados de contato', () => {
    expect(d.ponte_dist_m).toBeCloseTo(0.5);
    expect(d.ponte_trecho_m).toBeCloseTo(1.5);
    expect(d.ponte_angulo_graus).toBeCloseTo(35);
    expect(d.ponte_olhar_m).toBeCloseTo(3);
  });

  it('ao longo, em paralelo perto, ou no sentido: adere; cruzando: não', () => {
    // ao longo do eixo
    expect(aderePonte(log, linha(v2(9, 4.5), v2(12, 4.5)), v2(1, 0), d, PX)).toBe(true);
    // em paralelo a 0,35 m do eixo
    expect(aderePonte(log, linha(v2(9, 4.85), v2(12, 4.85)), v2(1, 0), d, PX)).toBe(true);
    // no sentido do tronco (20°), chegando perto
    const r20 = (20 * Math.PI) / 180;
    expect(aderePonte(log, linha(v2(10, 4.2), v2(10 + 3 * Math.cos(r20), 4.2 + 3 * Math.sin(r20))), v2(Math.cos(r20), Math.sin(r20)), d, PX)).toBe(true);
    // cruzando: de frente e na diagonal de 60°
    expect(aderePonte(log, linha(v2(11, 3), v2(11, 6)), v2(0, 1), d, PX)).toBe(false);
    const r60 = (60 * Math.PI) / 180;
    expect(aderePonte(log, linha(v2(10, 3.2), v2(10 + 3 * Math.cos(r60), 3.2 + 3 * Math.sin(r60))), v2(Math.cos(r60), Math.sin(r60)), d, PX)).toBe(false);
    // longe: não
    expect(aderePonte(log, linha(v2(9, 6), v2(12, 6)), v2(1, 0), d, PX)).toBe(false);
    // tronco em terra (sem ponte): nunca
    expect(aderePonte(tronco(false), linha(v2(9, 4.5), v2(12, 4.5)), v2(1, 0), d, PX)).toBe(false);
  });

  it('marcarPontes: só o tronco com ponte no eixo; colisoresLocais leva a marca', () => {
    const lista: ColisorMundo[] = [
      { tipo: 'tronco', ax: A.x, az: A.z, bx: B.x, bz: B.z, raio: RAIO, altura: 0.3 },
      { tipo: 'tronco', ax: 1, az: 1, bx: 4, bz: 1, raio: RAIO, altura: 0.3 },
      { tipo: 'pedra', ax: 11, az: 4.5, bx: 11, bz: 4.5, raio: 0.3, altura: 0.3 },
    ];
    const marcadas = marcarPontes(lista, (x, z) => ponteDeCaidas([FORMA], x, z, chao, rio) !== null);
    expect(marcadas.map((c) => !!c.ponte)).toEqual([true, false, false]);
    expect(lista[0].ponte).toBeUndefined();
    expect(colisoresLocais(marcadas, { x: 0, y: 0 }, PX).map((c) => !!c.ponte)).toEqual([true, false, false]);
  });
});

describe('a ponte no corpo', () => {
  it('traço ao longo da ponte: sobe (pulinho automático), anda no topo com água 0, desce na ponta', () => {
    const m = mapa();
    const log = tronco(true);
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(5 * PX, 4.5 * PX));
    const r = andar(m, c, [v2(17, 4.5)], log);
    expect(r.passou).toBe(true);
    expect(r.eventos).toContain('ponte:sobe');
    expect(r.eventos).toContain('pulo:ponte');
    expect(r.eventos).toContain('pulo:auto');
    expect(r.eventos).not.toContain('pulo:obstaculo:tronco');
    expect(r.maxProf).toBe(0);
    expect(r.maxLateral).toBeLessThanOrEqual(RAIO);
    // desce na ponta andando (sem o pulinho de descer pelo lado)
    expect(r.eventos).toContain('ponte:desce');
    expect(r.eventos).not.toContain('pulo:ponte:desce');
    expect(c.pos.x).toBeGreaterThan(16 * PX);
    expect(c._naPonte).toBeNull();
  });

  it('traço em paralelo perto do tronco: ela prefere o topo (água 0)', () => {
    const m = mapa();
    const log = tronco(true);
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(5 * PX, 4.85 * PX));
    const r = andar(m, c, [v2(17, 4.85)], log);
    expect(r.passou).toBe(true);
    expect(r.eventos).toContain('ponte:sobe');
    expect(r.maxProf).toBe(0);
  });

  it('o traço sai do tronco no meio: ela desce pelo lado com o pulinho', () => {
    const m = mapa();
    const log = tronco(true);
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(5 * PX, 4.5 * PX));
    const r = andar(m, c, [v2(11, 4.5), v2(11, 7.5)], log);
    expect(r.passou).toBe(true);
    expect(r.eventos).toContain('ponte:sobe');
    expect(r.eventos).toContain('ponte:desce');
    expect(r.eventos).toContain('pulo:ponte:desce');
    expect(c.pos.y).toBeGreaterThan(6.5 * PX);
  });

  it('traço cruzando a ponte: correndo pula, como o obstáculo comum, sem subir', () => {
    const m = mapa();
    const log = tronco(true, { x: 10, z: -1 }, { x: 10, z: 10 });
    colisoresDe(m).definir('flora', [log]);
    const c = corpo(v2(4 * PX, 4.5 * PX));
    const r = andar(m, c, [v2(18, 4.5)], log, 14, true);
    expect(r.passou).toBe(true);
    expect(r.eventos).not.toContain('ponte:sobe');
    expect(r.eventos).toContain('pulo:obstaculo:tronco');
  });

  it('tronco em terra firme: não sobe, e o traço ao longo dele não a faz pular', () => {
    const correr = (ponte: boolean): { r: Volta; pos: Vec2 } => {
      const m = mapa();
      const log = tronco(ponte);
      colisoresDe(m).definir('flora', [log]);
      const c = corpo(v2(5 * PX, 4.5 * PX));
      return { r: andar(m, c, [v2(17, 4.5)], log), pos: c.pos };
    };
    const terra = correr(false);
    expect(terra.r.eventos.some((e) => e.startsWith('ponte:'))).toBe(false);
    expect(terra.r.eventos).not.toContain('pulo:ponte');
    expect(terra.r.eventos).not.toContain('pulo:obstaculo:tronco');
    expect(terra.r.passou).toBe(true);
  });
});
