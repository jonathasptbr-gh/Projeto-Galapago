import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { antigaInteira } from '../src/sim/arvore_antiga';
import { deitarTronco, medirDeitada, recenteInteira } from '../src/sim/arvore_deitada';
import { RAIZES_CAIDO, TOPOS_RECENTE } from '../src/sim/caidas';
import { RECENTE } from '../src/sim/caidos_malha';
import {
  CONTATO_DADOS, type Colisor, type ItemColisor, alturaEm, colisoresDaFlora, colisoresDe, colisoresLocais, distanciaAoEixo, limitesDoPorte, marcarPontes, tNoEixo,
} from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { faixaYDaMalha } from '../src/sim/flora_plano';
import { type Terrenos, Mundo } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';
import { floraDoJogo } from './apoio/flora';
import { semDesvio } from './apoio/sem_desvio';

/** CB7 — as raízes da árvore caída barram, e o tronco só se pula no ponto baixo, uma vez, quando o traço o cruza. */
const PX = 32, DT = 1 / 30;
const REC = 'Troncos_caidos_recente_0', ARRANCADA = 'Troncos_caidos_2';
const ASSET = floraDoJogo();
const TRONCOS = Object.keys(ASSET.meshes).filter((n) => /^Troncos_(?!caidos)[A-Za-z]+_\d+$/.test(n) && ASSET.meshes[n.replace('Troncos_', 'Folhas_')]);

/** Pontos nas faces da malha (as compridas também). */
function pontos(v: ArrayLike<number>): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < v.length; i += 9) for (let a = 0; a <= 5; a++) for (let b = 0; a + b <= 5; b++) {
    out.push([0, 1, 2].map((q) => (v[i + q] * a + v[i + 3 + q] * b + v[i + 6 + q] * (5 - a - b)) / 5));
  }
  return out;
}

describe('a forma do contato é a desenhada', () => {
  it('as raízes: a cápsula cobre o cheio da malha na altura do corpo, sem passar dela', () => {
    const casos: [string, ArrayLike<number>][] = [
      [REC, recenteInteira({ v: [], c: [] }, { yc: 1, xc: 1, k: 1, r: 1, fuste: 1 }).v],
      ...['Troncos_Mata_0', 'Troncos_Carvalho_0'].map((t) => [ARRANCADA, antigaInteira(ARRANCADA, ASSET.meshes[t]).v] as [string, ArrayLike<number>]),
    ];
    for (const [forma, v] of casos) {
      const r = RAIZES_CAIDO[forma], ps = pontos(v).filter((p) => p[1] < 0.6 && p[0] < r.x + r.raio);
      const fora = (p: number[]): number => Math.hypot(p[0] - r.x, Math.max(0, Math.abs(p[2]) - r.meio)) - r.raio;
      // com o corpo do filhote por cima (0,15 m), ela não entra no cheio
      expect(ps.filter((p) => fora(p) < 0.15).length / ps.length, forma).toBeGreaterThan(forma === REC ? 0.8 : 0.65);
      // de cada lado e na frente há raiz desenhada até a borda da cápsula
      for (const lado of [1, -1]) expect(Math.max(...ps.map((p) => p[2] * lado)), forma).toBeGreaterThan(r.meio + r.raio - 0.05);
      expect(Math.min(...ps.map((p) => p[0])), forma).toBeLessThan(r.x - r.raio + 0.05);
      const alto = Math.max(...pontos(v).filter((p) => p[0] < r.x + r.raio).map((p) => p[1]));
      expect(Math.abs(alto - r.altura), forma).toBeLessThan(0.35);
    }
  });

  it.each(TRONCOS)('%s: o topo do tronco à vista é o do contato', (n) => {
    const f = faixaYDaMalha(ASSET.meshes[n.replace('Troncos_', 'Folhas_')])!, m = medirDeitada(ASSET.meshes[n], { y0: f[0], y1: f[1] });
    const ps = pontos(deitarTronco(ASSET.meshes[n], m).v);
    for (const x of [0.8, 1.3]) {
      const topo = Math.max(...ps.filter((p) => Math.abs(p[0] - x) < 0.15 && Math.abs(p[2]) < 0.15 && p[1] < 1).map((p) => p[1]));
      const u = (x / RECENTE.comprimento) * (TOPOS_RECENTE.length - 1), k = Math.floor(u);
      expect(Math.abs(TOPOS_RECENTE[k] + (TOPOS_RECENTE[k + 1] - TOPOS_RECENTE[k]) * (u - k) - topo)).toBeLessThan(0.2);
    }
  });

  it('o colisor: raízes atravessadas no pé, em qualquer giro e tamanho; só a recente e a arrancada as têm', () => {
    const rng = new Rng(9);
    for (let i = 0; i < 40; i++) {
      const giro = rng.range(0, 6.28), s = rng.range(0.65, 1.15);
      const [t, r, ...resto] = colisoresDaFlora([{ tipo: 'tronco_caido', malha: `${REC}@Troncos_Mata_0`, x: 3, z: 4, giro, escala: [s, s, s] }]);
      expect(resto).toHaveLength(0);
      expect(r.tipo).toBe('raizes');
      expect(r.pe).toEqual({ x: t.ax, z: t.az });
      expect((r.bx - r.ax) * (t.bx - t.ax) + (r.bz - r.az) * (t.bz - t.az)).toBeCloseTo(0);
      // o meio fica do lado de fora do pé
      expect(((r.ax + r.bx) / 2 - t.ax) * (t.bx - t.ax) + ((r.az + r.bz) / 2 - t.az) * (t.bz - t.az)).toBeLessThan(0);
      expect(r.altura).toBeGreaterThan(limitesDoPorte(CONTATO_DADOS, 1).sobe);
    }
    for (const malha of ['Troncos_caidos', 'Troncos_caidos_1', 'Troncos_caidos_3']) {
      expect(colisoresDaFlora([{ tipo: 'tronco_caido', malha, x: 0, z: 0, giro: 0, escala: [1, 1, 1] }]).map((c) => c.tipo)).toEqual(['tronco']);
    }
  });
});

interface Volta { chegou: boolean; pulos: number; nasRaizes: number; altoDoPulo: number; s: number }

/** Ela anda de `de` a `ate`, no referencial da caída (x ao longo do tronco, do pé à ponta; em m). */
function andar(cols: Colisor[], de: Vec2, ate: Vec2, noMapa: (p: Vec2) => Vec2, porte: number, corre: boolean, sozinha: boolean): Volta {
  const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 34 }, () => ','.repeat(34)) }, terrenosJson as unknown as Terrenos);
  colisoresDe(m).definir('flora', cols);
  const c = new Corpo(acoesJson as unknown as Defs), corpo = limitesDoPorte(CONTATO_DADOS, porte).raioCorpo * PX;
  c.rng = new Rng(5);
  c.porte = porte;
  c.pos = noMapa(de);
  const pts = Array.from({ length: 41 }, (_, i) => noMapa(v2(de.x + ((ate.x - de.x) * i) / 40, de.y + ((ate.y - de.y) * i) / 40)));
  if (sozinha) c.comandar({ acao: 'mover', pontos: pts.slice(1) }, m, []);
  else c.tracar(pts, m, true, []);
  if (corre) c.comandar({ acao: 'segurar' }, m, []);
  const raizes = cols.find((k) => k.tipo === 'raizes'), tronco = cols[0];
  const r: Volta = { chegou: false, pulos: 0, nasRaizes: 0, altoDoPulo: 0, s: 0 };
  for (; r.s < 20 && c.emRota(); r.s += DT) {
    const antes = { ...c.pos };
    c.passo(DT, m, []);
    if (c.drenarEventos().includes('pulo:obstaculo:tronco')) {
      r.pulos++;
      r.altoDoPulo = Math.max(r.altoDoPulo, alturaEm(tronco, antes));
    }
    // as baixas para o porte ela pula; as altas, nem no ar
    if (raizes && (!c.noAr() || raizes.altura > limitesDoPorte(CONTATO_DADOS, porte).sobe) && distanciaAoEixo(c.pos, raizes) < raizes.raio + corpo - 0.5) r.nasRaizes++;
  }
  r.chegou = !c.emRota();
  return r;
}

const caida = (malha: string, s: number, giro: number): { cols: Colisor[]; noMapa: (p: Vec2) => Vec2 } => {
  const item: ItemColisor = { tipo: 'tronco_caido', malha, x: 17, z: 17, giro, escala: [s, s, s] };
  const dx = Math.cos(giro), dz = -Math.sin(giro);
  return {
    cols: colisoresLocais(colisoresDaFlora([item]), { x: 0, y: 0 }, PX),
    noMapa: (p) => v2((17 + dx * p.x - dz * p.y) * PX, (17 + dz * p.x + dx * p.y) * PX),
  };
};
const MODOS = [0.5, 0.75, 1].flatMap((porte) => [[porte, false, false], [porte, true, false], [porte, false, true]] as const);

describe('ela e a árvore caída', () => {
  it.each([[REC, 1], [REC, 2], [REC, 3], [ARRANCADA, 4], [ARRANCADA, 5]] as const)('%s, semente %i: dos dois lados e pelas pontas, não atravessa as raízes, e chega', (malha, semente) => {
    const rng = new Rng(semente * 7919);
    for (const [porte, corre, sozinha] of MODOS) for (let k = 0; k < 8; k++) {
      const s = rng.range(0.65, 1.15), { cols, noMapa } = caida(malha, s, rng.range(0, 6.28)), L = 5.4 * s;
      const caso = `k=${k} s=${s.toFixed(2)} porte=${porte} corre=${corre} sozinha=${sozinha}`;
      const b = rng.range(-0.45, 0.45), lado = k % 2 ? 1 : -1;
      if (k < 4) {
        // pela ponta: ao longo do tronco, nos dois sentidos
        const [x0, x1] = k < 2 ? [-3.5, L + 3] : [L + 3, -3.5];
        const r = andar(cols, v2(x0, b), v2(x1, b), noMapa, porte, corre, sozinha);
        expect({ caso, chegou: r.chegou, nasRaizes: r.nasRaizes, pulos: r.pulos }).toEqual({ caso, chegou: true, nasRaizes: 0, pulos: 0 });
        expect(r.s, caso).toBeLessThan(corre ? 5 : 8);
      } else {
        // de lado: cruza o pé, as raízes ou o tronco, em ângulo aberto
        const x = rng.range(-0.5, k < 6 ? 0.6 : L), g = rng.range(0.8, 2.3), u = v2(Math.cos(g) * 4, Math.sin(g) * 4 * lado);
        const r = andar(cols, v2(x - u.x, -u.y), v2(x + u.x, u.y), noMapa, porte, corre, sozinha);
        expect({ caso, chegou: r.chegou, nasRaizes: r.nasRaizes }).toEqual({ caso, chegou: true, nasRaizes: 0 });
        expect(r.pulos, caso).toBeLessThanOrEqual(1);
        expect(r.altoDoPulo, caso).toBeLessThanOrEqual(limitesDoPorte(CONTATO_DADOS, porte).sobe + 0.03);
      }
    }
  });

  it('correndo e cruzando no alto da recente, a adulta vai ao ponto baixo ou à ponta; no baixo, pula ali', () => semDesvio(() => {
    const { cols, noMapa } = caida(REC, 1, 0.7);
    expect(andar(cols, v2(4.8, -3), v2(4.8, 3), noMapa, 1, true, false).pulos).toBe(1);
    // a 3 m do pé o tronco é alto demais: ela segue até onde ele baixa, e pula lá
    const alto = andar(cols, v2(3, -3), v2(3, 3), noMapa, 1, true, false);
    expect({ chegou: alto.chegou, pulos: alto.pulos }).toEqual({ chegou: true, pulos: 1 });
    expect(alto.altoDoPulo).toBeGreaterThan(0.4);
    expect(alto.altoDoPulo).toBeLessThanOrEqual(0.48);
    // a 1,4 e a 2 m do pé o trecho baixo ainda fica mais perto que a volta pelas raízes, que são largas
    for (const x of [1.4, 2]) expect(andar(cols, v2(x, -3), v2(x, 3), noMapa, 1, true, false).pulos).toBe(1);
    // perto do pé, a volta pela frente das raízes é mais curta
    expect(andar(cols, v2(0.8, -3), v2(0.8, 3), noMapa, 1, true, false).pulos).toBe(0);
  }));

  it('correndo, o tronco baixo, com o traço saindo rente ao pé para o outro lado: ela pula, sem percorrê-lo', () => {
    const { cols, noMapa } = caida('Troncos_caidos_1', 1, 0.7);
    const r = andar(cols, v2(3.5, -1.5), v2(-2, 1.2), noMapa, 1, true, false);
    expect({ chegou: r.chegou, pulos: r.pulos }).toEqual({ chegou: true, pulos: 1 });
  });

  it.each(['pronto', 'com o dedo ainda desenhando'])('no canto entre o tronco e as raízes ela não treme: rodeia direto (traço %s)', (traco) => {
    const rng = new Rng(3);
    for (const malha of [REC, ARRANCADA]) for (const porte of [0.5, 0.75, 1]) for (let i = 0; i < 25; i++) {
      const { cols, noMapa } = caida(malha, rng.range(0.65, 1.15), rng.range(0, 6.28)), lado = i % 2 ? 1 : -1, x = rng.range(0, 2), a = rng.range(-2, 2);
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 34 }, () => ','.repeat(34)) }, terrenosJson as unknown as Terrenos);
      colisoresDe(m).definir('flora', cols);
      const c = new Corpo(acoesJson as unknown as Defs), por: { p: Vec2; andou: number }[] = [];
      c.rng = new Rng(5);
      c.porte = porte;
      c.pos = noMapa(v2(x + a, 4 * lado));
      const via = [
        ...Array.from({ length: 41 }, (_, k) => noMapa(v2(x + a - (a * k) / 20, (4 - k / 5) * lado))),
        ...Array.from({ length: 40 }, (_, k) => noMapa(v2(x - a + (k + 1) / 5, -4 * lado))),
      ];
      let feito = traco === 'pronto' ? via.length : 22, q = 0;
      c.tracar(via.slice(0, feito), m, true, []);
      let treme = 0, andou = 0;
      for (let t = 0; t < 15 && (c.emRota() || feito < via.length); t += 1 / 60) {
        // um ponto novo a cada 4 passos: 3 m/s de dedo
        if (feito < via.length && ++q % 4 === 0) c.tracar(via.slice(0, ++feito), m, false, []);
        const antes = { ...c.pos };
        c.passo(1 / 60, m, []);
        andou += Math.hypot(c.pos.x - antes.x, c.pos.y - antes.y) / PX;
        por.push({ p: { ...c.pos }, andou });
        // meio segundo andando, quase sem sair do lugar
        const ha = por[por.length - 31];
        if (ha && andou - ha.andou > 0.8 && Math.hypot(c.pos.x - ha.p.x, c.pos.y - ha.p.y) < 0.35 * PX) treme += 1 / 60;
      }
      expect(treme, `${malha} porte=${porte} i=${i}`).toBeLessThan(0.2);
      expect(c.emRota(), `${malha} porte=${porte} i=${i}`).toBe(false);
    }
  });

  it('atrás do alvo do outro lado, perto do pé: ela dá a volta pela frente das raízes, sem parar no canto', () => {
    const rng = new Rng(6);
    for (const malha of [REC, ARRANCADA]) for (const porte of [0.5, 0.75, 1]) for (let i = 0; i < 20; i++) {
      const { cols, noMapa } = caida(malha, rng.range(0.8, 1.15), rng.range(0, 6.28)), lado = i % 2 ? 1 : -1, x = rng.range(0.2, 1.2);
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 34 }, () => ','.repeat(34)) }, terrenosJson as unknown as Terrenos);
      colisoresDe(m).definir('flora', cols);
      const c = new Corpo(acoesJson as unknown as Defs), pe = noMapa(v2(0, 0)), eixo = noMapa(v2(1, 0));
      c.rng = new Rng(5);
      c.porte = porte;
      c.pos = noMapa(v2(x, lado));
      const alvo = { id: 'a', tipo: 'inseto', pos: noMapa(v2(x - 0.8, -2.2 * lado)), raio: 2, travavel: true, dados: { alvoVisivel: () => true, empurrar: () => undefined } } as never;
      // (mais tempo que o do jogo: a volta inteira tem de sair)
      Object.assign(c, { miraFinalId: 'a', _perseguindo: true, _perseguirT: 12 });
      let longe = 0;
      for (let t = 0; t < 12 && c._perseguindo; t += 1 / 60) {
        c.passo(1 / 60, m, [alvo]);
        longe = Math.max(longe, ((c.pos.x - pe.x) * (eixo.x - pe.x) + (c.pos.y - pe.y) * (eixo.y - pe.y)) / PX / PX);
      }
      const caso = `${malha} porte=${porte} i=${i}`;
      expect(c.drenarEventos(), caso).not.toContain('mira_final:perde');
      expect(longe, caso).toBeLessThan(x + 0.3);
    }
  });

  it('o traço que acaba encostado no canto acaba ali, sem a volta na árvore', () => {
    const { cols, noMapa } = caida(REC, 0.81, 6.2);
    expect(andar(cols, v2(2.28, -4), v2(0.02, -0.34), noMapa, 1, false, false).s).toBeLessThan(3);
  });

  it('a troca de janela no meio da volta leva junto o pé das raízes', () => {
    const { cols, noMapa } = caida(REC, 1, 0.7), c = new Corpo(acoesJson as unknown as Defs);
    c.pos = noMapa(v2(-1, 0));
    c._deslizeC = cols.find((k) => k.tipo === 'raizes')!;
    const { a, pe } = c._deslizeC;
    c.rebasear(5 * PX, -3 * PX);
    expect({ x: c._deslizeC.pe!.x - c._deslizeC.a.x, y: c._deslizeC.pe!.y - c._deslizeC.a.y }).toEqual({ x: pe!.x - a.x, y: pe!.y - a.y });
  });

  it('atrás do alvo marcado, sem traço, ela contorna pelo lado do alvo', () => {
    const rng = new Rng(4);
    for (let i = 0; i < 40; i++) {
      const giro = rng.range(0, 6.28), s = rng.range(0.8, 1.15), { cols, noMapa } = caida(REC, s, giro), L = 5.4 * s, lado = i % 2 ? 1 : -1;
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 34 }, () => ','.repeat(34)) }, terrenosJson as unknown as Terrenos);
      colisoresDe(m).definir('flora', cols);
      const c = new Corpo(acoesJson as unknown as Defs);
      c.rng = new Rng(5);
      c.porte = 0.75;
      c.pos = noMapa(v2(L - 0.9, 1 * lado));
      const alvo = { id: 'a', tipo: 'inseto', pos: noMapa(v2(L + 0.1, -2.2 * lado)), raio: 2, travavel: true, dados: { alvoVisivel: () => true, empurrar: () => undefined } } as never;
      Object.assign(c, { miraFinalId: 'a', _perseguindo: true, _perseguirT: 3 });
      let perto = 0;
      for (let t = 0; t < 3 && c._perseguindo; t += DT) {
        c.passo(DT, m, [alvo]);
        perto = Math.max(perto, Math.hypot(c.pos.x - noMapa(v2(0, 0)).x, c.pos.y - noMapa(v2(0, 0)).y) < (L - 2) * PX ? 1 : 0);
      }
      expect({ i, perto, perseguindo: c._perseguindo }).toEqual({ i, perto: 0, perseguindo: false });
    }
  });

  it('a ponte com raízes no pé: ela sobe e desce por cima delas, sem ficar presa', () => {
    const rng = new Rng(77);
    for (const malha of [REC, ARRANCADA]) for (const porte of [0.5, 0.75, 1]) for (let k = 0; k < 4; k++) {
      const s = rng.range(0.65, 1.15), { cols, noMapa } = caida(malha, s, rng.range(0, 6.28));
      const ponte = cols.map((c) => (c.tipo === 'tronco' ? { ...c, ponte: true } : c)), L = (malha === REC ? 5.4 : 4.3) * s;
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 34 }, () => ','.repeat(34)) }, terrenosJson as unknown as Terrenos);
      colisoresDe(m).definir('flora', ponte);
      const c = new Corpo(acoesJson as unknown as Defs), [x0, x1] = k % 2 ? [-3, L + 3] : [L + 3, -3];
      c.rng = new Rng(5);
      c.porte = porte;
      c.pos = noMapa(v2(x0, 0));
      c.tracar(Array.from({ length: 41 }, (_, i) => noMapa(v2(x0 + ((x1 - x0) * i) / 40, 0))), m, true, []);
      const eventos: string[] = [];
      let emCima = 0, n = 0, dentro = 0, alto = Infinity;
      for (let t = 0; t < 15 && c.emRota(); t += DT) {
        c.passo(DT, m, []);
        eventos.push(...c.drenarEventos());
        const u = tNoEixo(c.pos, ponte[0]);
        if (u > 0.2 && u < 0.95) { n++; if (distanciaAoEixo(c.pos, ponte[0]) <= ponte[0].raio) emCima++; }
        const r = ponte[1];
        if (!c.noAr() && distanciaAoEixo(c.pos, r) < r.raio) dentro++;
        if (distanciaAoEixo(c.pos, r) < 0.1 * PX) alto = Math.min(alto, c.z / PX - r.altura);
      }
      const caso = `${malha} porte=${porte} k=${k} s=${s}`;
      expect(c.emRota(), caso).toBe(false);
      expect(eventos, caso).toContain('ponte:sobe');
      expect(eventos, caso).toContain('pulo:obstaculo:raizes');
      expect(emCima / n, caso).toBeGreaterThan(0.9);
      expect(dentro, caso).toBe(0);
      // por cima delas, não através (as patas roçam a borda)
      expect(alto, caso).toBeGreaterThan(-0.3);
    }
  });

  it('as raízes não viram ponte', () => {
    const lista = colisoresDaFlora([{ tipo: 'tronco_caido', malha: REC, x: 0, z: 0, giro: 0, escala: [1, 1, 1] }]);
    expect(marcarPontes(lista, () => true).map((c) => !!c.ponte)).toEqual([true, false]);
  });
});
