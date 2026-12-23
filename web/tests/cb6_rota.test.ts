import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { acharSaida } from '../src/sim/saida_rota';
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
    }
  });
});

describe('acharSaida', () => {
  const livre = (): boolean => true;
  const pedras = (rng: Rng, n: number): { a: Vec2; b: Vec2; raio: number }[] => Array.from({ length: n }, () => {
    const a = v2(rng.range(-250, 250), rng.range(-250, 250));
    return { a, b: { x: a.x + rng.range(-60, 60), y: a.y + rng.range(-60, 60) }, raio: rng.range(10, 25) };
  });

  it('em 40 sementes, o caminho sai dela, chega ao alvo e não encosta em nada', () => {
    let achou = 0;
    for (let s = 1; s <= 40; s++) {
      const rng = new Rng(s), de = v2(rng.range(-9, 9), rng.range(-9, 9)), alvo = v2(rng.range(-280, 280), rng.range(-280, 280));
      const bar = pedras(rng, 40).filter((c) => distanciaAoEixo(de, c) > c.raio + 1);
      const r = acharSaida(de, [alvo], bar, livre);
      if (!r) continue;
      achou++;
      expect(distance(r[0], de)).toBeLessThan(2);
      expect(distance(r[r.length - 1], alvo)).toBeLessThan(2);
      for (let i = 1; i < r.length; i++) for (let k = 0; k <= 20; k++) {
        const p = v2(r[i - 1].x + ((r[i].x - r[i - 1].x) * k) / 20, r[i - 1].y + ((r[i].y - r[i - 1].y) * k) / 20);
        for (const c of bar) expect(distanciaAoEixo(p, c)).toBeGreaterThan(c.raio);
      }
    }
    expect(achou).toBeGreaterThan(20);
  });

  it('se o ponto livre mais perto é um bolso na quina, começa do seguinte', () => {
    const bolso = [[3, 1], [-1, 1], [1, 3], [1, -1]].map(([x, y]) => ({ a: v2(x, y), b: v2(x, y), raio: 0.5 }));
    const r = acharSaida(v2(0.9, 0.9), [v2(101, 1)], bolso, livre);
    expect(distance(r![r!.length - 1], v2(101, 1))).toBeLessThan(2);
  });

  it('dá a volta pelo lado mais curto e respeita o chão', () => {
    const muro = [{ a: v2(60, -40), b: v2(60, 200), raio: 8 }];
    const comprimento = (r: Vec2[]): number => r.slice(1).reduce((n, p, i) => n + distance(p, r[i]), 0);
    const r = acharSaida(v2(0, 0), [v2(120, 0)], muro, livre)!;
    expect(Math.min(...r.map((p) => p.y))).toBeLessThan(-47);
    expect(comprimento(r)).toBeLessThan(195);
    // com um lago por cima, só sobra o lado de baixo
    const volta = acharSaida(v2(0, 0), [v2(120, 0)], muro, (p) => p.y > -40)!;
    expect(Math.max(...volta.map((p) => p.y))).toBeGreaterThan(207);
    expect(acharSaida(v2(0, 0), [v2(120, 0)], muro, (p) => Math.abs(p.y) < 40)).toBeNull();
  });
});
