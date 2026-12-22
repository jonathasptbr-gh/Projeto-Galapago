// Traço que vai, vira e volta passando por UM sólido isolado (árvore ou pedra alta); nada mais em volta.
// ESPERADO: ela contorna e a rota acaba. OBTIDO: em parte deles ela roda no mesmo lugar sem fim, porque a mira da rota (_alvoVisivel, ramo do contorno) escolhe um ponto DENTRO do sólido, a 19 cm dela, e a puxa de volta.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32;
function um(tipo: 'arvore' | 'pedra', raio: number, s: number, reta = false, alem = false, mono = false) {
  const rng = new Rng(s), e = (a: number, b: number) => a + rng.next() * (b - a);
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 30 }, () => ','.repeat(34)), objetos: [] }, terrenos as unknown as Terrenos);
  const k = { x: 15 * P, y: 15 * P }, sol = [{ tipo, a: k, b: { ...k }, raio: raio * P, altura: tipo === 'pedra' ? 0.5 : 99 }];
  colisoresDe(m).definir('arvores', tipo === 'arvore' ? sol : []); colisoresDe(m).definir('flora', tipo === 'pedra' ? sol : []);
  const via = [{ x: 10, y: 15 + e(-.8, .8) }, { x: 15 + e(.7, 4), y: 15 + e(-.8, .8) }, { x: e(9.5, 13.5), y: 15 + e(-.8, .8) }], pts: { x: number; y: number }[] = []; if (reta) via.pop();
  for (let i = 1; i < via.length; i++) for (let q = i > 1 ? 1 : 0; q <= 25; q++) pts.push({ x: (via[i - 1].x + (via[i].x - via[i - 1].x) * q / 25) * P, y: (via[i - 1].y + (via[i].y - via[i - 1].y) * q / 25) * P });
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.pos = { ...pts[0] };
  // experimento: o alvo que caiu DENTRO do sólido (raio + corpo + folga) avança pela rota até sair dele
  if (alem) { const av = c._alvoVisivel, R = (raio + (tipo === 'arvore' ? 0.4 : 0.2)) * P + 1; c._alvoVisivel = function (b, mm) { const r = av.call(this, b, mm); const d = (q: number) => { const p = this._pontoEmRota(q); return Math.hypot(p.x - k.x, p.y - k.y); }; while (r.s < this.totalRota && d(r.s) < R) r.s += 2; return r; }; }
  // experimento: o avanço da rota nunca volta
  if (mono) { const pj = c._projetar; c._projetar = function (q, x) { return { s: Math.max(pj.call(this, q, x).s, this.rotaT) }; }; }
  // quantos passos miram um ponto dentro do tronco?
  let dentro = 0; { const av = c._alvoVisivel; c._alvoVisivel = function (b, mm) { const r = av.call(this, b, mm), p = this._pontoEmRota(r.s); if (r.contorno && Math.hypot(p.x - k.x, p.y - k.y) < (raio + 0.2) * P) dentro++; return r; }; }
  c.tracar(pts, m, true, []); let t = 0, and = 0; for (; t < 15 && c.emRota(); t += 1 / 60) { const q = c.pos; c.passo(1 / 60, m, []); and += Math.hypot(c.pos.x - q.x, c.pos.y - q.y) / P; }
  return { sem: c.emRota(), and, dentro };
}
it('o traço de ida e volta acaba', () => {
  let total = 0;
  for (const [tipo, raio] of [['arvore', 0.2], ['arvore', 0.3], ['arvore', 0.45], ['pedra', 0.4], ['pedra', 0.55]] as const) { const N = 100; let a = 0, b = 0, ab = 0, so = 0, and = 0, d = 0, mira = 0; for (let s = 1; s <= N; s++) { const r = um(tipo, raio, s); if (r.sem) { a++; and = r.and; mira = r.dentro; } if (um(tipo, raio, s, false, true).sem) b++; if (um(tipo, raio, s, true).sem) d++; if (um(tipo, raio, s, false, true, true).sem) ab++; if (um(tipo, raio, s, false, false, true).sem) so++; }
    console.log(`${tipo} raio ${raio} m: ${N} traços; sem fim em 15 s: ${a} (ESPERADO 0; um desses andou ${and.toFixed(0)} m e mirou ${mira} vezes um ponto DENTRO do sólido); com a mira passando para o outro lado do sólido: ${b}; com o avanço da rota (rotaT) proibido de voltar: ${so}; com os dois: ${ab}. Traço só de ida: ${d}`); total += a; }
  expect(total).toBe(0);
});
