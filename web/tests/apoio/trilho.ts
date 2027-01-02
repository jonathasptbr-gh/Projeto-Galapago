/** Ela levada pela direção do joystick, sem tela: o chão raso com obstáculos, ou a janela de verdade. */
import { expect } from 'vitest';
import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { sePega } from '../../src/sim/encostar';
import { Mundo, SUPERFICIE, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
import { type Vec2, distance, dot, v2 } from '../../src/sim/vec';
import { chaoEmVolta } from './janela_do_jogo';

export const PX = 32, DT = 1 / 60;
export const m = (x: number, y: number): Vec2 => v2(x * PX, y * PX);
export const rumo = (graus: number): Vec2 => v2(Math.cos((graus * Math.PI) / 180), Math.sin((graus * Math.PI) / 180));
export const LESTE = v2(1, 0);

export function plano(flora: Colisor[] = [], rio?: [number, number]): Mundo {
  const mundo = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 40 }, () => ','.repeat(60)) }, terrenosJson as unknown as Terrenos);
  colisoresDe(mundo).definir('arvores', []);
  colisoresDe(mundo).definir('flora', flora);
  if (rio) mundo.agua = { profNado: () => 0.5, lamina: (p: Vec2) => (p.x > rio[0] * PX && p.x < rio[1] * PX && !flora.some((t) => t.ponte && distanciaAoEixo(p, t) <= t.raio) ? 0 : null) } as never;
  return mundo;
}
export function corpo(pos: Vec2, semente = 5): Corpo {
  const c = new Corpo(structuredClone(acoesJson) as unknown as Defs);
  c.rng = new Rng(semente);
  c.pos = { ...pos };
  return c;
}
export const arvore = (x: number, y: number, raio = 0.3): Colisor => ({ tipo: 'arvore', a: m(x, y), b: m(x, y), raio: raio * PX, altura: 99 });
export const pedra = (x: number, y: number, altura: number, raio = 0.4): Colisor => ({ tipo: 'pedra', a: m(x, y), b: m(x, y), raio: raio * PX, altura });

export interface Ida { eventos: string[]; /** O maior tempo (s) sem sair de perto. */ parada: number; /** Quantas vezes o passo virou para trás. */ inverteu: number; andou: number; molhou: boolean; fim: Vec2 }
/** Anda `s` segundos com o dedo em `u` (que pode mudar com o tempo), ou até `ate`. */
export function levar(c: Corpo, mundo: Mundo, u: Vec2 | ((t: number) => Vec2), s: number, ate = (): boolean => false): Ida {
  const r: Ida = { eventos: [], parada: 0, inverteu: 0, andou: 0, molhou: false, fim: c.pos };
  let perto = { ...c.pos }, desde = 0, ant = { ...c.pos }, dir: Vec2 | null = null;
  for (let t = 0; t < s && !ate(); t += DT) {
    c.dirigir(typeof u === 'function' ? u(t) : u, 'livre');
    c.passo(DT, mundo, []);
    r.eventos.push(...c.drenarEventos());
    const d = distance(c.pos, ant);
    if (d > 0.05) {
      const nova = v2((c.pos.x - ant.x) / d, (c.pos.y - ant.y) / d);
      if (dir && dot(nova, dir) < -0.4) r.inverteu++;
      dir = nova;
    }
    r.andou += d / PX;
    ant = { ...c.pos };
    if (distance(c.pos, perto) > 0.3 * PX) { perto = { ...c.pos }; desde = t; }
    r.parada = Math.max(r.parada, t - desde);
    r.molhou ||= !c.noAr() && (mundo.agua?.lamina(c.pos) ?? null) !== null;
  }
  r.fim = { ...c.pos };
  return r;
}

const livre = (w: Mundo, p: Vec2): boolean => w.bloqueio(w.celulaDe(p), SUPERFICIE) === '' && !w.falesiaEm(p) && !colisoresDe(w).perto(p, p, 64).some((c) => distanciaAoEixo(p, c) < c.raio + 0.5 * PX);
/** 24 idas de 6 s na janela em volta de `(x, z)`, cada uma num rumo: para em até `para` delas, sem contar as que encostaram no que se pega, e quase não volta atrás. */
export function paraPouco(x: number, z: number, semente: number, para: number): void {
  const { mundo } = chaoEmVolta(x, z, semente), r = new Rng(semente);
  let parou = 0, inverteu = 0;
  for (let k = 0; k < 24; k++) {
    let p = m(40, 40);
    for (let n = 0; n < 400; n++) if (livre(mundo, (p = m(r.range(18, 62), r.range(18, 62))))) break;
    const c = corpo(p, k), ida = levar(c, mundo, rumo(k * 30 + 7), 6, () => Math.min(c.pos.x, c.pos.y) < 2 * PX || Math.max(c.pos.x, c.pos.y) > 78 * PX);
    if (ida.parada > 1 && !colisoresDe(mundo).perto(c.pos, c.pos, PX).some((k) => sePega(k) && distanciaAoEixo(c.pos, k) < k.raio + 0.3 * PX)) parou++;
    inverteu += ida.inverteu;
  }
  expect(parou / 24).toBeLessThanOrEqual(para);
  expect(inverteu / 24).toBeLessThan(1);
}
