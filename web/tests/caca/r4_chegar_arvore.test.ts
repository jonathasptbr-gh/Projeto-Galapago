// Traço reto que TERMINA no miolo de uma árvore sozinha em campo aberto (corpo e regras do jogo).
// ESPERADO: ela encosta no tronco e para (a rota acaba) em ~1,5 s.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32;
function um(raio: number, off: number, longe: number, dist: number, s: number, log = false) {
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 30 }, () => ','.repeat(30)), objetos: [] }, terrenos as unknown as Terrenos);
  const k = { x: 15 * P, y: 15 * P };
  colisoresDe(m).definir('arvores', [{ tipo: 'arvore', a: k, b: { ...k }, raio: raio * P, altura: 99 }]);
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.pos = { x: (15 - dist) * P, y: 15 * P + off * P };
  const de = { ...c.pos }, n = 40, fx = (15 + longe) * P, pts = Array.from({ length: n }, (_, i) => ({ x: de.x + (fx - de.x) * i / (n - 1), y: de.y }));
  c.tracar(pts, m, true, []);
  let t = 0, giro = 0, ang: number | null = null;
  for (; t < 30 && c.emRota(); t += 1 / 60) { c.passo(1 / 60, m, []); const a = Math.atan2(c.pos.y - k.y, c.pos.x - k.x); if (ang !== null) giro += Math.atan2(Math.sin(a - ang), Math.cos(a - ang)); ang = a;
    if (log && Math.round(t * 60) % 6 === 0) console.log(t.toFixed(2), ((c.pos.x - k.x) / P).toFixed(2), ((c.pos.y - k.y) / P).toFixed(2), 'rotaT', (c.rotaT / P).toFixed(2), '/', (c.totalRota / P).toFixed(2), 'desvios', c._desvios); }
  return { t, voltas: Math.abs(giro) / (2 * Math.PI), sem: c.emRota() };
}
it('acaba no tronco sem arco sem fim', () => {
  const ruins: string[] = [];
  for (const raio of [0.2, 0.25, 0.3, 0.35, 0.4]) { let n = 0, sem = 0, gira = 0, tm = 0;
    for (const longe of [-0.2, -0.1, 0, 0.1]) for (const off of [-0.15, -0.05, 0, 0.05, 0.15]) for (let s = 1; s <= 10; s++) { const r = um(raio, off, longe, 4, s); n++; if (r.sem) sem++; if (r.t > 4) gira++; tm += r.t; }
    console.log(`raio ${raio} m: ${n} traços; sem fim em 30 s: ${sem}; galopando em arco na frente do tronco por mais de 4 s: ${gira} (ESPERADO 0); tempo médio ${(tm / n).toFixed(1)} s (reto são 1,3 s)`); if (gira || sem) ruins.push(String(raio)); }
  if (process.env.LOG) um(0.3, 0.05, -0.1, 4, 3, true);
  expect(ruins).toEqual([]);
});
