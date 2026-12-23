import { describe, expect, it, vi } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { legendaDoMundo } from '../src/mundo_chunks';

/** B81: na mata fechada, com lago e tronco-ponte, a rota acaba: a parede que ela segue nem sempre leva à saída. */

const PX = 32, DT = 1 / 60, LADO = 40;
const metros = (x: number, y: number): Vec2 => v2(x * PX, y * PX);
const circulo = (tipo: Colisor['tipo'], x: number, y: number, raio: number, altura: number): Colisor => ({ tipo, a: metros(x, y), b: metros(x, y), raio: raio * PX, altura });

function mundoCom(arvores: Colisor[], flora: Colisor[], naAgua: (x: number, y: number) => boolean = () => false): Mundo {
  const celulas = Array.from({ length: LADO }, (_, y) => Array.from({ length: LADO }, (_, x) => (naAgua(x + 0.5, y + 0.5) ? '~' : ',')).join(''));
  // no jogo o lago se atravessa a nado, e a altura é a do relevo contínuo
  const legenda = legendaDoMundo(terrenosJson as unknown as Terrenos);
  const m = Mundo.criar({ celula_px: PX, celulas, objetos: [] } as never, { ...legenda, '~': { ...legenda['~'], altura: 1 } });
  colisoresDe(m).definir('arvores', arvores);
  colisoresDe(m).definir('flora', flora);
  return m;
}

/** A cena densa da semente: 90 árvores e 40 pedras em 24 × 24 m, com ou sem lago e ponte, e um traço de três pernas. */
function cena(s: number, lago: boolean): { m: Mundo; via: Vec2[] } {
  const rng = new Rng(s * 7919);
  const lx = rng.range(17, 23), ly = rng.range(17, 23), rx = rng.range(2, 5), ry = rng.range(2, 5);
  const naAgua = (x: number, y: number): boolean => lago && ((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2 < 1;
  const seco = (x: number, y: number): boolean => {
    for (let a = 0; a < 6.3; a += 0.4) if (naAgua(x + Math.cos(a) * 0.7, y + Math.sin(a) * 0.7)) return false;
    return !naAgua(x, y);
  };
  const arvores: Colisor[] = [], flora: Colisor[] = [];
  for (let i = 0; i < 90; i++) {
    const x = rng.range(8, 32), y = rng.range(8, 32);
    if (seco(x, y)) arvores.push(circulo('arvore', x, y, rng.range(0.2, 0.5), 99));
  }
  for (let i = 0; i < 40; i++) {
    const x = rng.range(8, 32), y = rng.range(8, 32);
    if (seco(x, y)) flora.push(circulo('pedra', x, y, rng.range(0.2, 0.7), rng.range(0.2, 0.9)));
  }
  const a = rng.range(0, 6.28), meio = Math.max(rx, ry) + 1, raio = 0.15 + rng.next() * 0.15;
  if (lago) flora.push({ tipo: 'tronco', a: metros(lx - Math.cos(a) * meio, ly - Math.sin(a) * meio), b: metros(lx + Math.cos(a) * meio, ly + Math.sin(a) * meio), raio: raio * PX, altura: 2 * raio, ponte: true });
  const m = mundoCom(arvores, flora, naAgua);
  const via: Vec2[] = [];
  while (via.length < 4) {
    const p = metros(rng.range(9, 31), rng.range(9, 31));
    if (m.bloqueio(m.celulaDe(p), SUPERFICIE) === '' && [...arvores, ...flora].every((c) => c.tipo === 'tronco' || distance(c.a, p) > c.raio + 0.45 * PX)) via.push(p);
  }
  return { m, via };
}

function desenho(via: Vec2[]): Vec2[] {
  const pts = [{ ...via[0] }];
  for (let i = 1; i < via.length; i++) {
    const n = Math.max(1, Math.round(distance(via[i - 1], via[i]) / (0.2 * PX)));
    for (let k = 1; k <= n; k++) pts.push(v2(via[i - 1].x + ((via[i].x - via[i - 1].x) * k) / n, via[i - 1].y + ((via[i].y - via[i - 1].y) * k) / n));
  }
  return pts;
}

function criatura(s: number, em: Vec2, porte = [0.5, 0.75, 1][s % 3]): Corpo {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(s);
  c._autoEspera = 1e9;
  c.porte = porte;
  c.pos = { ...em };
  return c;
}

/** Anda até a rota acabar ou `s` segundos; `cada` roda antes de cada passo. */
function ateOFim(c: Corpo, m: Mundo, s: number, cada: () => void = () => undefined): boolean {
  for (let t = 0; t < s && c.emRota(); t += DT) {
    cada();
    c.passo(DT, m, []);
  }
  return !c.emRota();
}

describe('B81 — a rota acaba na mata fechada', () => {
  // as que ficavam presas em 300 sementes, e mais umas quaisquer
  const cenas: [string, boolean, number[]][] = [
    ['sem lago', false, [26, 83, 299, 1, 2, 3, 4, 5]],
    ['com lago e ponte', true, [26, 43, 121, 125, 133, 150]],
    ['com lago e ponte (2)', true, [199, 217, 229, 247, 255]],
    ['com lago e ponte (3)', true, [270, 286, 290, 1, 2, 3]],
  ];
  it.each(cenas)('%s', (_, lago, sementes) => {
    const semFim: number[] = [];
    for (const s of sementes) {
      const { m, via } = cena(s, lago), c = criatura(s, via[0]);
      c.tracar(desenho(via), m, true, []);
      // no desvio comprido o avanço do traço anda junto, e ela pode acabar a uns metros do fim
      if (!ateOFim(c, m, 90) || distance(c.pos, via[3]) > 4 * PX) semFim.push(s);
    }
    expect(semFim).toEqual([]);
  }, 60_000);

  it('a janela troca, ou o dedo segue desenhando, no meio da saída: ela chega do mesmo jeito', () => {
    let comSaida = 0;
    for (const [s, lago] of [[83, false], [26, true], [125, true], [150, true], [217, true], [270, true]] as const) {
      const { m, via } = cena(s, lago), c = criatura(s, via[0]), pts = desenho(via);
      let saidas = 0, antes: Vec2[] | null = null, dedo = pts.length - 30;
      c.tracar(pts.slice(0, dedo), m, true, []);
      const chegou = ateOFim(c, m, 90, () => {
        if (c._saida?.length && c._saida !== antes) {
          antes = c._saida;
          saidas++;
        }
        // a cada passo na saída, uma célula de traço a mais
        if (c._saida?.length && dedo < pts.length) c.tracar(pts.slice(0, ++dedo), m, false, []);
      });
      expect({ s, chegou }).toEqual({ s, chegou: true });
      expect(saidas).toBeLessThan(4);
      if (saidas) comSaida++;
    }
    expect(comSaida).toBeGreaterThan(2);
    const { m, via } = cena(83, false), c = criatura(83, via[0]);
    c.tracar(desenho(via), m, true, []);
    let de: Vec2 | null = null;
    for (let t = 0; t < 90 && !de; t += DT) {
      c.passo(DT, m, []);
      if (c._saida && c._saida.length > 1) de = { ...c._saida[1] };
    }
    c.rebasear(8 * PX, -4 * PX);
    expect(c._saida![1]).toEqual(v2(de!.x - 8 * PX, de!.y + 4 * PX));
  }, 60_000);

  it('o pulo no meio da saída não a deixa presa: no pouso ela procura outro caminho', () => {
    let pulos = 0;
    for (const [s, lago] of [[83, false], [26, true], [125, true], [150, true], [199, true], [217, true], [270, true]] as const) {
      const { m, via } = cena(s, lago), c = criatura(s, via[0]);
      c.tracar(desenho(via), m, true, []);
      let pulou = false;
      const chegou = ateOFim(c, m, 90, () => {
        if (pulou || !c._saida?.length) return;
        c.comandar({ acao: 'pular' } as never, m, []);
        pulou = true;
        if (c.noAr()) pulos++;
      });
      expect({ s, chegou }).toEqual({ s, chegou: true });
    }
    expect(pulos).toBeGreaterThan(2);
  }, 60_000);

  it('barrada no meio do caminho achado, ela procura outro; barrada sempre, desiste', () => {
    for (const sempre of [false, true]) {
      const { m, via } = cena(83, false), c = criatura(83, via[0]);
      c.tracar(desenho(via), m, true, []);
      let buscas = 0;
      const procurar = c._procurarSaida.bind(c), limitar = Mundo.prototype.limitarSegmento;
      c._procurarSaida = (...a) => {
        buscas++;
        const r = procurar(...a);
        // O caminho novo passa longe de onde o outro foi barrado.
        for (const b of c._saidaBarrada) for (const p of r) expect(distance(p, b)).toBeGreaterThan(6);
        if (c._saidaBarrada.length && r.length) comBarrada++;
        return r;
      };
      let barrados = 0, comBarrada = 0;
      const espiao = vi.spyOn(Mundo.prototype, 'limitarSegmento').mockImplementation(function (this: Mundo, a, b, k) {
        const barra = c._saida?.length && c._semFolga && (sempre || barrados < 2);
        if (barra) barrados++;
        return barra ? a : limitar.call(this, a, b, k);
      });
      const chegou = ateOFim(c, m, sempre ? 40 : 90);
      espiao.mockRestore();
      expect(comBarrada).toBeGreaterThan(0);
      if (sempre) expect(buscas).toBe(4);
      else expect([chegou, buscas >= 3, buscas < 6]).toEqual([true, true, true]);
    }
  }, 60_000);

  it.each([1.5, 2, 2.5, 3, 3.6, 4.5])('o traço atravessa um anel fechado de %f m: ela dá a volta por fora e chega', (r) => {
    for (const porte of [0.75, 1]) for (let s = 1; s <= 3; s++) {
      const n = Math.ceil(r * 10), anel = Array.from({ length: n }, (_, i) => circulo('pedra', 22 + r * Math.cos((i / n) * 2 * Math.PI), 20 + r * Math.sin((i / n) * 2 * Math.PI), 0.36, 2));
      const m = mundoCom([], anel), c = criatura(s, metros(12, 20), porte), fim = metros(34, 20.3);
      c.tracar(desenho([c.pos, fim]), m, true, []);
      expect({ s, porte, chegou: ateOFim(c, m, 60) }).toEqual({ s, porte, chegou: true });
      expect(distance(c.pos, fim)).toBeLessThan(2 * PX);
    }
  }, 60_000);

  it('o traço que passa do anel e volta por cima de si mesmo é andado até a ponta', () => {
    let saidas = 0;
    for (const s of [6, 35, 1, 2, 3, 4]) {
      const rng = new Rng(s), r = 1.6 + rng.next() * 1.2, dy = rng.range(-0.3, 0.3), xf = 32 + rng.range(0, 1), n = Math.ceil((2 * Math.PI * r) / 0.45);
      const anel = Array.from({ length: n }, (_, i) => circulo('pedra', 20 + r * Math.cos((i / n) * 2 * Math.PI), 20 + r * Math.sin((i / n) * 2 * Math.PI), 0.3, 2));
      const m = mundoCom([], anel), c = criatura(s, metros(12, 20 + dy), 1);
      c.tracar(desenho([c.pos, metros(xf, 20 + dy), metros(20 + r + 0.6, 20 + dy + 0.02), metros(24, 30)]), m, true, []);
      let longe = 0, em: Vec2[] | null = null;
      expect(ateOFim(c, m, 40, () => {
        longe = Math.max(longe, c.pos.x / PX);
        // Chegando ao traço, o avanço passa para onde o caminho a deixou.
        if (em && !c._saida) expect(c.rotaT).toBeGreaterThanOrEqual(c._saidaS);
        em = c._saida?.length === 1 ? c._saida : null;
        if (em) saidas++;
      })).toBe(true);
      expect({ s, ponta: longe > xf - 2 }).toEqual({ s, ponta: true });
    }
    expect(saidas).toBeGreaterThan(0);
  }, 60_000);

  it('sem saída ela para, e não procura de novo a cada quadro', () => {
    for (let s = 1; s <= 4; s++) {
      const anel = Array.from({ length: 36 }, (_, i) => circulo('pedra', 12 + 2.5 * Math.cos((i / 18) * Math.PI), 20 + 2.5 * Math.sin((i / 18) * Math.PI), 0.3, 2));
      const m = mundoCom([], anel), c = criatura(s, metros(12, 20));
      c.tracar(desenho([c.pos, metros(24, 20)]), m, true, []);
      let buscas = 0;
      const procurar = c._procurarSaida.bind(c);
      c._procurarSaida = (...a) => { buscas++; return procurar(...a); };
      expect(ateOFim(c, m, 12)).toBe(false);
      const onde = { ...c.pos };
      ateOFim(c, m, 2);
      expect(c.pos).toEqual(onde);
      expect(buscas).toBe(1);
      // o traço que cresce só faz procurar de novo a cada 2 m
      const pts = desenho([metros(12, 20), metros(24, 20), metros(24, 25)]);
      for (let k = pts.length - 24; k <= pts.length; k++) {
        c.tracar(pts.slice(0, k), m, false, []);
        ateOFim(c, m, 0.1);
      }
      ateOFim(c, m, 12);
      expect(buscas).toBeGreaterThan(1);
      expect(buscas).toBeLessThan(5);
    }
  });
});
