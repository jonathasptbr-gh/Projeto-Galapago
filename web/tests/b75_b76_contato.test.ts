import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, type ColisorMundo, CONTATO_DADOS, colisoresDaFlora, colisoresDe, colisoresLocais, limitesDoPorte } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { planejarFlora } from '../src/sim/flora_plano';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';
import { floraDoJogo } from './apoio/flora';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';

const PX = 32;
const DT = 1 / 60;

function campo(flora: Colisor[], lado = 24): Mundo {
  const m = Mundo.criar(
    { celula_px: PX, celulas: Array.from({ length: lado }, () => ','.repeat(lado)), objetos: [] },
    terrenosJson as unknown as Terrenos,
  );
  colisoresDe(m).definir('arvores', []);
  colisoresDe(m).definir('flora', flora);
  return m;
}
const pedra = (x: number, y: number, raio: number): Colisor => ({
  tipo: 'pedra', a: v2(x * PX, y * PX), b: v2(x * PX, y * PX), raio: raio * PX, altura: 2,
});
const tronco = (x0: number, y0: number, x1: number, y1: number, altura: number): Colisor => ({
  tipo: 'tronco', a: v2(x0 * PX, y0 * PX), b: v2(x1 * PX, y1 * PX), raio: (altura / 2) * PX, altura,
});
const reta = (de: Vec2, ate: Vec2, n = 30): Vec2[] =>
  Array.from({ length: n }, (_, i) => v2((de.x + ((ate.x - de.x) * (i + 1)) / n) * PX, (de.y + ((ate.y - de.y) * (i + 1)) / n) * PX));

/** Vai em linha reta de 5 m antes a 5 m depois do centro do campo, no rumo `ang`. */
function atravessar(flora: Colisor[], semente: number, correndo: boolean, ang = 0, porte = 1): 'chegou' | 'parou' | 'vaivem' {
  const m = campo(flora);
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(semente);
  c.porte = porte;
  const u = v2(Math.cos(ang), Math.sin(ang));
  const de = v2(12 - 5 * u.x, 12 - 5 * u.y);
  c.pos = v2(de.x * PX, de.y * PX);
  const pontos = reta(de, v2(12 + 5 * u.x, 12 + 5 * u.y));
  c.comandar({ acao: 'mover', alvo: pontos[29], pontos }, m, []);
  if (correndo) c.comandar({ acao: 'segurar', alvo: pontos[29], pontos: [] }, m, []);
  let antes = c.pos;
  for (let t = 0; t < 20 && c.emRota(); t += DT) {
    c.energia = 1;
    antes = c.pos;
    c.passo(DT, m, []);
  }
  if (!c.emRota()) return 'chegou';
  return c.pos.x === antes.x && c.pos.y === antes.y ? 'parou' : 'vaivem';
}

describe('B75 — a pedra alta no caminho', () => {
  it('de frente para uma pedra, ou para duas encostadas, ela dá a volta', () => {
    const rng = new Rng(9);
    const presas: string[] = [];
    for (let k = 0; k < 90; k++) {
      const r = 0.3 + rng.next() * 0.9;
      const p = pedra(12, 12 + (rng.next() * 2 - 1) * r, r);
      const r2 = 0.3 + rng.next() * 0.7, a = rng.next() * 2 * Math.PI, d = (r + r2) * (0.5 + rng.next());
      const q = pedra(12 + Math.cos(a) * d, p.a.y / PX + Math.sin(a) * d, r2);
      const porte = [0.5, 0.75, 1][k % 3];
      for (const correndo of [true, false]) {
        const uma = atravessar([p], k + 1, correndo, 0, porte), duas = atravessar([p, q], k + 1, correndo, 0, porte);
        if (uma !== 'chegou') presas.push(`${k} uma: ${uma}`);
        if (duas !== 'chegou') presas.push(`${k} duas: ${duas}`);
      }
    }
    expect(presas).toEqual([]);
  }, 60_000);

  /** Um anel de pedras de raio 2,5 m em volta de (x, y). */
  const anel = (x: number, y: number): Colisor[] =>
    Array.from({ length: 36 }, (_, i) => pedra(x + 2.5 * Math.cos((i / 18) * Math.PI), y + 2.5 * Math.sin((i / 18) * Math.PI), 0.3));

  it('cercada por um anel de pedras ela para, com a rota guardada, em vez de ir e voltar', () => {
    for (const correndo of [true, false]) for (let s = 1; s <= 6; s++) expect(atravessar(anel(7, 12), s, correndo), `${s}`).toBe('parou');
  });

  it('num canto em U, aberto para ela, ela sai e dá a volta por fora', () => {
    const u: Colisor[] = [];
    for (let i = -4; i <= 4; i++) u.push(pedra(12, 12 + i * 0.5, 0.4));
    for (let i = 1; i <= 5; i++) u.push(pedra(12 - i * 0.5, 10, 0.4), pedra(12 - i * 0.5, 14, 0.4));
    for (const correndo of [true, false]) for (let s = 1; s <= 6; s++) expect(atravessar(u, s, correndo), `${s}`).toBe('chegou');
  });

  it('tronco caído com uma pedra na ponta: ela acha a volta', () => {
    const rng = new Rng(4);
    const presas: string[] = [];
    for (let k = 0; k < 48; k++) {
      const ang = 0.2 + rng.next() * 0.4, y = 12 + (rng.next() - 0.5) * 0.6, porte = [0.5, 0.75, 1][k % 3];
      const flora = [tronco(9.7, y, 14.3, y, [0.25, 0.5, 0.5][k % 3]), pedra(14.3 + rng.next() * 0.4, y + (rng.next() - 0.5) * 0.6, 0.43)];
      const r = atravessar(flora, k + 1, k % 2 === 0, ang, porte);
      if (r !== 'chegou') presas.push(`${k}: ${r}`);
    }
    expect(presas).toEqual([]);
  });

  it('grupos de três e quatro pedras: na cunha onde nenhum passo cabe ela não congela, acha a saída', () => {
    const grupos = [
      [pedra(12.59, 11.31, 0.33), pedra(11.42, 11.65, 0.47), pedra(12.21, 11.95, 0.47)],
      [pedra(11.23, 12.31, 0.63), pedra(11.54, 12.04, 0.34), pedra(12.6, 11.58, 0.37), pedra(12.6, 12.38, 0.53)],
      [pedra(11.8, 12.78, 0.62), pedra(11.54, 11.39, 0.39), pedra(12.6, 11.79, 0.4)],
      [{ ...pedra(11.44, 12.59, 0.57), altura: 0.35 }, pedra(12.03, 12.21, 0.39), pedra(11.23, 12.47, 0.64), pedra(12.78, 11.41, 0.56)],
      [pedra(12.51, 12.02, 0.56), pedra(11.94, 11.15, 0.64), pedra(11.9, 12.73, 0.55), pedra(12.66, 11.9, 0.46)],
    ];
    const presas: string[] = [];
    grupos.forEach((g, i) => {
      for (let s = 30; s < 80; s++) for (const correndo of [true, false]) {
        const r = atravessar(g, s, correndo);
        if (r !== 'chegou') presas.push(`${i} semente ${s} ${correndo ? 'corre' : 'anda'}: ${r}`);
      }
    });
    expect(presas).toEqual([]);
  });

  it('num U com uma pedra baixa dentro ela sai rodeando: não fica pulando de volta para dentro', () => {
    const rng = new Rng(6);
    const presas: string[] = [];
    for (let k = 0; k < 40; k++) {
      const braco = 1 + rng.next() * 2, meio = 1.2 + rng.next() * 1.2;
      const u: Colisor[] = [];
      for (let y = -meio; y <= meio; y += 0.4) u.push(pedra(12, 12 + y, 0.35));
      for (let x = 0.4; x <= braco; x += 0.4) u.push(pedra(12 - x, 12 - meio, 0.35), pedra(12 - x, 12 + meio, 0.35));
      const baixa = { ...pedra(11.5 - braco + rng.next() * 0.8, 12 + (rng.next() - 0.5) * 2 * meio, 0.42), altura: 0.35 };
      const r = atravessar([...u, baixa], k + 1, k % 2 === 0);
      if (r !== 'chegou') presas.push(`${k}: ${r}`);
    }
    expect(presas).toEqual([]);
  });

  it('num renque comprido no sentido do traço, a volta de mais de 14 m segue enquanto ela avança', () => {
    const presas: string[] = [];
    for (const meio of [1.6, 2, 2.4]) for (const correndo of [true, false]) {
      const flora: Colisor[] = [];
      for (let x = 9; x <= 28; x += 0.4) for (let y = -meio; y <= meio; y += 0.4) flora.push(pedra(x, 20 + y, 0.35));
      const m = campo(flora, 40);
      const c = new Corpo(acoesJson as unknown as Defs);
      c.rng = new Rng(3);
      c.pos = v2(5 * PX, 20 * PX);
      c.comandar({ acao: 'mover', pontos: reta(v2(5, 20), v2(33, 20), 60) }, m, []);
      if (correndo) c.comandar({ acao: 'segurar', pontos: [] }, m, []);
      for (let t = 0; t < 45 && c.emRota(); t += DT) {
        c.energia = 1;
        c.passo(DT, m, []);
      }
      if (c.emRota()) presas.push(`${meio} ${correndo ? 'corre' : 'anda'}: em ${(c.pos.x / PX).toFixed(1)}`);
    }
    expect(presas).toEqual([]);
  });

  it('tirada do lugar por um bote ou empurrão, ela contorna a pedra seguinte como se fosse a primeira', () => {
    const m = campo(anel(4, 12), 40);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(3);
    c.pos = v2(4 * PX, 12 * PX);
    c.comandar({ acao: 'mover', pontos: reta(v2(4, 12), v2(17, 12)) }, m, []);
    const andar = (s: number): void => { for (let t = 0; t < s; t += DT) c.passo(DT, m, []); };
    andar(24);
    const parada = c.pos;
    andar(0.5);
    expect(c.pos).toEqual(parada);
    // Fora do anel, ao lado do traço, com uma pedra solta entre os dois.
    c.pos = v2(7.5 * PX, 16 * PX);
    colisoresDe(m).definir('flora', [...anel(4, 12), pedra(7.5, 14, 0.5)]);
    let passou = false;
    for (let t = 0; t < 4; t += DT) { c.passo(DT, m, []); passou ||= Math.abs(c.pos.y - 12 * PX) < 0.5 * PX; }
    expect(passou).toBe(true);
  });

  it('as pedras altas e os troncos do mundo, em várias sementes, com os vizinhos: ela sempre chega', () => {
    const asset = floraDoJogo();
    const alta = limitesDoPorte(CONTATO_DADOS, 1).sobe;
    const presas: string[] = [];
    const vistas = new Set<number>();
    let voltas = 0;
    for (const [s, x, z] of JANELAS_4_SEMENTES) {
      const { mapa, veg } = janelaComVegetacao(s, x, z);
      const cols = colisoresDaFlora(planejarFlora(mapa, veg, asset).itens);
      const altas = cols.filter((c) => c.tipo === 'pedra' && c.altura > alta);
      const salto = Math.max(1, Math.floor(altas.length / 8));
      // O tronco só barra a bola de pelo: os maiores o pulam.
      const troncos = cols.filter((c) => c.tipo === 'tronco');
      const casos = [
        ...altas.filter((_, i) => i % salto === 0).map((c) => ({ c, porte: 1, rumos: [0.3, 1.9, 3.4, 5] })),
        ...troncos.map((c) => ({ c, porte: 0.5, rumos: [0.4, 2.1, -0.4, -2.8].map((r) => r + Math.atan2(c.bz - c.az, c.bx - c.ax)) })),
      ];
      casos.forEach(({ c: p, porte, rumos }, i) => {
        vistas.add(s);
        const x = (p.ax + p.bx) / 2, z = (p.az + p.bz) / 2;
        const flora = colisoresLocais(cols.filter((c) => Math.hypot(c.ax - x, c.az - z) < 11), { x: x - 12, y: z - 12 }, PX);
        for (const ang of rumos) {
          voltas++;
          const r = atravessar(flora, i + 1, porte === 1 || i % 2 === 0, ang, porte);
          if (r !== 'chegou') presas.push(`${s}: ${p.tipo} ${x},${z} rumo ${ang}: ${r}`);
        }
      });
    }
    expect(vistas.size).toBeGreaterThanOrEqual(3);
    expect(voltas).toBeGreaterThan(40);
    expect(presas).toEqual([]);
  }, 60_000);
});

describe('B76 — a janela troca com ela no tronco-ponte', () => {
  const TRONCO: ColisorMundo = { tipo: 'tronco', ax: 16, az: 12, bx: 26, bz: 12, raio: 0.15, altura: 0.3, ponte: true };
  const janela = (ox: number, flora: ColisorMundo[] = [TRONCO]): Mundo => campo(colisoresLocais(flora, { x: ox, y: 0 }, PX), 40);

  /** Anda ao longo do tronco; em x = 20 m roda `trocar`, que devolve a `Mundo` seguinte. Os eventos de ponte e pulo. */
  function andar(trocar: (c: Corpo) => Mundo[]): { eventos: string[]; trocou: boolean } {
    let m = janela(0), ox = 0;
    const fila: Mundo[] = [];
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(5);
    c.pos = v2(13 * PX, 12 * PX);
    c.comandar({ acao: 'mover', pontos: reta(v2(13, 12), v2(29, 12)) }, m, []);
    const eventos: string[] = [];
    let trocou = false;
    for (let t = 0; t < 14 && c.emRota(); t += DT) {
      if (!trocou && c.pos.x / PX + ox > 20) {
        const x0 = c.pos.x;
        fila.push(...trocar(c));
        ox = (x0 - c.pos.x) / PX;
        trocou = true;
      }
      m = fila.shift() ?? m;
      c.passo(DT, m, []);
      eventos.push(...c.drenarEventos().filter((e) => e.startsWith('ponte:') || e.startsWith('pulo:ponte')));
    }
    return { eventos, trocou };
  }
  const UMA_SUBIDA = ['ponte:sobe', 'pulo:ponte', 'ponte:desce'];

  it('a janela nova anda 8 células: sobe uma vez só', () => {
    const r = andar((c) => {
      c.rebasear(8 * PX, 0);
      return [janela(8)];
    });
    expect(r).toEqual({ eventos: UMA_SUBIDA, trocou: true });
  });

  it('o tronco só chega à janela nova uns quadros depois: ainda uma vez só', () => {
    const r = andar((c) => {
      c.rebasear(8 * PX, 0);
      const vazia = janela(8, []);
      return [vazia, vazia, vazia, janela(8)];
    });
    expect(r).toEqual({ eventos: UMA_SUBIDA, trocou: true });
  });

  it('na mesma janela, a flora de outro chunk refaz a lista: ainda uma vez só', () => {
    expect(andar(() => [janela(0)])).toEqual({ eventos: UMA_SUBIDA, trocou: true });
  });

  it('a árvore já batida continua batida, e o tronco de outro lugar não toma o dela', () => {
    const c = new Corpo(acoesJson as unknown as Defs);
    const arvore = (x: number): Colisor => ({ ...pedra(x, 12, 0.3), tipo: 'arvore', altura: 99 });
    const velha = arvore(20);
    c._esbarradas.add(velha);
    c.pos = v2(19.5 * PX, 12 * PX);
    c.rebasear(8 * PX, 0);
    const [outra, mesma] = [arvore(12.5), arvore(12)];
    const m = campo([]);
    colisoresDe(m).definir('arvores', [outra, mesma]);
    c.passo(DT, m, []);
    expect([...c._esbarradas]).toEqual([mesma]);
    expect([...c._esbarradas][0]).toBe(mesma);
    expect(velha.a.x).toBe(20 * PX);
  });
});
