// Cético: geometria sorteada, sem centrar nada; cada caso roda COM o sólido e SEM ele (controle).
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { type Colisor, colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32; type Pt = { x: number; y: number };
function roda(via: Pt[], sol: Colisor[], flora: Colisor[], s: number, dt = 1 / 60) {
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] }, terrenos as unknown as Terrenos);
  colisoresDe(m).definir('arvores', sol); colisoresDe(m).definir('flora', flora);
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.pos = { x: via[0].x * P, y: via[0].y * P };
  const pts: Pt[] = [{ ...c.pos }]; for (let i = 1; i < via.length; i++) { const L = Math.hypot(via[i].x - via[i - 1].x, via[i].y - via[i - 1].y), n = Math.ceil(L / .15); for (let k = 1; k <= n; k++) pts.push({ x: (via[i - 1].x + (via[i].x - via[i - 1].x) * k / n) * P, y: (via[i - 1].y + (via[i].y - via[i - 1].y) * k / n) * P }); }
  // traço vivo como no jogo: cresce enquanto ela anda a 0,35x
  for (let q = 4; q < pts.length; q += 3) { c.tracar(pts.slice(0, q), m, q === 4, []); c.passo(dt * .35, m, []); } c.tracar(pts, m, false, []); c.finalizarRota([]);
  let t = 0; for (; t < 20 && c.emRota(); t += dt) c.passo(dt, m, []);
  const f = via[via.length - 1]; return { t, sem: c.emRota(), d: Math.hypot(c.pos.x / P - f.x, c.pos.y / P - f.y) };
}
it('chega e para', () => {
  const N = 150, soma: number[] = [];
  const cenas: Record<string, (e: (a: number, b: number) => number) => { via: Pt[]; a: Colisor[]; f: Colisor[] }> = {
    'árvore no fim': (e) => { const a = e(0, 6.283), d = e(2, 6), r = e(.2, .45); return { via: [{ x: 20 + Math.cos(a) * d, y: 20 + Math.sin(a) * d }, { x: 20 + e(-r, r), y: 20 + e(-r, r) }], a: [{ tipo: 'arvore', a: { x: 20 * P, y: 20 * P }, b: { x: 20 * P, y: 20 * P }, raio: r * P, altura: 99 }], f: [] }; },
    'vai e volta por uma árvore': (e) => { const r = e(.2, .45); return { via: [{ x: 20 - e(3, 5), y: 20 + e(-.6, .6) }, { x: 20 + e(1, 3), y: 20 + e(-.6, .6) }, { x: 20 - e(2, 5), y: 20 + e(-.6, .6) }], a: [{ tipo: 'arvore', a: { x: 20 * P, y: 20 * P }, b: { x: 20 * P, y: 20 * P }, raio: r * P, altura: 99 }], f: [] }; },
    'fim no tronco caído (0,45-0,6 m)': (e) => { const a = e(.3, 2.84), h = e(.46, .6), x = 20 + e(-1.5, 1.5); return { via: [{ x: x + Math.cos(a) * 3.5, y: 20 + Math.sin(a) * 3.5 }, { x, y: 20 }], a: [], f: [{ tipo: 'tronco', a: { x: 17.5 * P, y: 20 * P }, b: { x: 22.5 * P, y: 20 * P }, raio: h / 2 * P, altura: h }] }; },
    'volta em cima da ponte': (e) => ({ via: [{ x: 20 + e(-1.5, 1.5), y: 20 }, { x: 20 + e(-1.5, 1.5), y: 20 + e(-.45, .45) }, { x: e(0, 1) < .5 ? 15.5 : 24.5, y: 20 + e(-.3, .3) }], a: [], f: [{ tipo: 'tronco', a: { x: 17.5 * P, y: 20 * P }, b: { x: 22.5 * P, y: 20 * P }, raio: .2 * P, altura: .4, ponte: true }] }),
  };
  for (const [nome, f] of Object.entries(cenas)) { const r = { mais4s: 0, sem: 0, longe: 0, ctlMais4s: 0, ctlSem: 0, ctlLonge: 0 };
    for (let s = 1; s <= N; s++) { const g = new Rng(7000 + s), k = f((a, b) => a + g.next() * (b - a)); const x = roda(k.via, k.a, k.f, s), c = roda(k.via, [], [], s); r.sem += +x.sem; r.mais4s += +(x.t > c.t + 3); r.longe += +(!x.sem && x.d > 1.6); r.ctlSem += +c.sem; r.ctlMais4s += +(c.t > 6); r.ctlLonge += +(c.d > 1.6); }
    console.log(nome, 'n', N, 'ESPERADO 0 em tudo; OBTIDO (ctl = sem o sólido)', JSON.stringify(r)); soma.push(r.sem); }
  expect(soma).toEqual([0, 0, 0, 0]);
}, 200000);
